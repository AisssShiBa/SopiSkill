import { randomUUID } from "node:crypto";
import {
    learnerMemoryNoteSchema,
    sourceDetailResponseSchema,
    sourceIngestResponseSchema,
    sourceListResponseSchema,
    sourceUploadResponseSchema,
} from "@sopiskill/shared";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";

describe("W11-WAVE3-BE: Tutor SSE/stop, Learner Memory, Sources & Figures", () => {
    const createdUserIds: string[] = [];

    afterAll(async () => {
        if (createdUserIds.length > 0) {
            await prisma.idempotencyKey.deleteMany({ where: { userId: { in: createdUserIds } } });
            await prisma.learnerMemoryNote.deleteMany({ where: { userId: { in: createdUserIds } } });
            await prisma.sourceFigure.deleteMany({
                where: { source: { ownerId: { in: createdUserIds } } },
            });
            await prisma.sourceChunk.deleteMany({ where: { source: { ownerId: { in: createdUserIds } } } });
            await prisma.source.deleteMany({ where: { ownerId: { in: createdUserIds } } });
            await prisma.tutorHintEvent.deleteMany({ where: { userId: { in: createdUserIds } } });
            await prisma.tutorMessage.deleteMany({
                where: { session: { userId: { in: createdUserIds } } },
            });
            await prisma.tutorSession.deleteMany({ where: { userId: { in: createdUserIds } } });
            await prisma.course.deleteMany({ where: { ownerId: { in: createdUserIds } } });
            await prisma.refreshSession.deleteMany({ where: { userId: { in: createdUserIds } } });
            await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
        }
    });

    async function registerAndLogin(prefix: string): Promise<{ userId: string; token: string }> {
        const email = `${prefix}-${randomUUID()}@sopiskill.local`;
        const password = "Password123!";
        const reg = await request(app).post("/api/v1/auth/register").send({ email, password });
        expect(reg.status).toBe(201);
        const login = await request(app).post("/api/v1/auth/login").send({ email, password });
        expect(login.status).toBe(200);
        const userId = login.body.data.user.id as string;
        createdUserIds.push(userId);
        return { userId, token: login.body.data.accessToken as string };
    }

    it("Tutor SSE /messages/stream & /stop hoạt động đúng", async () => {
        const { userId, token } = await registerAndLogin("w11-sse");
        const course = await prisma.course.create({
            data: { ownerId: userId, title: "W11 SSE Course", status: "ready" },
        });
        const sessionRes = await request(app)
            .post(`/api/v1/courses/${course.id}/tutor-sessions`)
            .set("Authorization", `Bearer ${token}`)
            .send({});
        expect(sessionRes.status).toBe(201);
        const sessionId = sessionRes.body.data.id as string;

        const streamRes = await request(app)
            .post(`/api/v1/tutor-sessions/${sessionId}/messages/stream`)
            .set("Authorization", `Bearer ${token}`)
            .set("Idempotency-Key", randomUUID())
            .send({ content: "Giải thích khái niệm Node" });
        expect(streamRes.status).toBe(200);
        expect(streamRes.headers["content-type"]).toContain("text/event-stream");
        expect(streamRes.text).toContain('"type":"meta"');
        expect(streamRes.text).toContain('"type":"done"');

        const stopRes = await request(app)
            .post(`/api/v1/tutor-sessions/${sessionId}/stop`)
            .set("Authorization", `Bearer ${token}`);
        expect(stopRes.status).toBe(204);
    });

    it("GET/PATCH/DELETE /me/memories cô lập User A/B", async () => {
        const userA = await registerAndLogin("w11-mem-a");
        const userB = await registerAndLogin("w11-mem-b");

        const note = await prisma.learnerMemoryNote.create({
            data: {
                userId: userA.userId,
                layer: "profile",
                origin: "system_inferred",
                content: "Thích ví dụ C++ ngắn gọn",
            },
        });

        const listA = await request(app)
            .get("/api/v1/me/memories")
            .set("Authorization", `Bearer ${userA.token}`);
        expect(listA.status).toBe(200);
        expect(learnerMemoryNoteSchema.parse(listA.body.data[0]).id).toBe(note.id);

        const crossPatch = await request(app)
            .patch(`/api/v1/me/memories/${note.id}`)
            .set("Authorization", `Bearer ${userB.token}`)
            .send({ enabled: false });
        expect(crossPatch.status).toBe(404);

        const patchA = await request(app)
            .patch(`/api/v1/me/memories/${note.id}`)
            .set("Authorization", `Bearer ${userA.token}`)
            .send({ userLocked: true });
        expect(patchA.status).toBe(200);
        expect(patchA.body.data.userLocked).toBe(true);

        const delA = await request(app)
            .delete(`/api/v1/me/memories/${note.id}`)
            .set("Authorization", `Bearer ${userA.token}`);
        expect(delA.status).toBe(204);
    });

    it("Sources upload, ingest, list/detail, discover & figures cô lập User A/B", async () => {
        const userA = await registerAndLogin("w11-src-a");
        const userB = await registerAndLogin("w11-src-b");

        const upRes = await request(app)
            .post("/api/v1/sources/upload")
            .set("Authorization", `Bearer ${userA.token}`)
            .send({ title: "DSA Notes", sourceType: "md", byteSize: 1024 });
        expect(upRes.status).toBe(201);
        const sourceId = sourceUploadResponseSchema.parse(upRes.body).data.sourceId;

        const upload = (token: string, size: number) => request(app)
            .put(`/api/v1/sources/${sourceId}/content`)
            .set("Authorization", `Bearer ${token}`)
            .set("Content-Type", "application/octet-stream")
            .send(Buffer.alloc(size, token === userA.token ? "a" : "b"));
        expect((await upload(userB.token, 1024)).status).toBe(404);
        expect((await upload(userA.token, 10)).status).toBe(400);
        expect((await upload(userA.token, 1024)).status).toBe(200);
        expect((await upload(userB.token, 1024)).status).toBe(404);

        const ingRes = await request(app)
            .post(`/api/v1/sources/${sourceId}/ingest`)
            .set("Authorization", `Bearer ${userA.token}`)
            .set("Idempotency-Key", randomUUID());
        expect(ingRes.status).toBe(202);
        expect(sourceIngestResponseSchema.parse(ingRes.body).data.status).toBe("ready");
        const chunks = await prisma.sourceChunk.findMany({ where: { sourceId }, orderBy: { chunkIndex: "asc" } });
        expect(chunks.map(chunk => chunk.content).join("")).toBe("a".repeat(1024));

        const listA = await request(app)
            .get("/api/v1/sources")
            .set("Authorization", `Bearer ${userA.token}`);
        expect(listA.status).toBe(200);
        expect(sourceListResponseSchema.parse(listA.body).data.some((s) => s.id === sourceId)).toBe(true);

        const detailA = await request(app)
            .get(`/api/v1/sources/${sourceId}`)
            .set("Authorization", `Bearer ${userA.token}`);
        expect(detailA.status).toBe(200);
        expect(sourceDetailResponseSchema.parse(detailA.body).data.briefJson?.sections.length).toBeGreaterThanOrEqual(1);

        const crossDetail = await request(app)
            .get(`/api/v1/sources/${sourceId}`)
            .set("Authorization", `Bearer ${userB.token}`);
        expect(crossDetail.status).toBe(404);

        const fig = await prisma.sourceFigure.create({
            data: {
                sourceId,
                figureKey: "fig-1",
                caption: "Linked list diagram",
                objectKey: `figures/${sourceId}/fig-1.webp`,
                width: 100,
                height: 100,
            },
        });
        const figRes = await request(app)
            .get(`/api/v1/library/figures/${sourceId}/${fig.figureKey}`)
            .set("Authorization", `Bearer ${userA.token}`);
        expect(figRes.status).toBe(200);
        expect(figRes.headers["content-type"]).toContain("image/webp");

        const crossFig = await request(app)
            .get(`/api/v1/library/figures/${sourceId}/${fig.figureKey}`)
            .set("Authorization", `Bearer ${userB.token}`);
        expect(crossFig.status).toBe(404);
    });
});

