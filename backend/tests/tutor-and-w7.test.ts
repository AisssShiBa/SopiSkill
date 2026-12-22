import { randomUUID } from "node:crypto";
import {
    authMeResponseSchema,
    courseDetailResponseSchema,
    courseListResponseSchema,
    createTutorSessionResponseSchema,
    lessonDetailResponseSchema,
    tutorMessageResponseSchema,
    tutorSessionDetailResponseSchema,
} from "@sopiskill/shared";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import { buildTutorContext } from "../src/services/tutor.service.js";

describe("W7-TUTOR-LLM: Tutor, Progress, DisplayName & Blocks", () => {
    const createdUserIds: string[] = [];

    afterAll(async () => {
        if (createdUserIds.length > 0) {
            await prisma.idempotencyKey.deleteMany({
                where: { userId: { in: createdUserIds } },
            });
            await prisma.tutorHintEvent.deleteMany({
                where: { userId: { in: createdUserIds } },
            });
            await prisma.tutorMessage.deleteMany({
                where: { session: { userId: { in: createdUserIds } } },
            });
            await prisma.tutorSession.deleteMany({
                where: { userId: { in: createdUserIds } },
            });
            await prisma.quizAttempt.deleteMany({
                where: { userId: { in: createdUserIds } },
            });
            await prisma.learningEvent.deleteMany({
                where: { userId: { in: createdUserIds } },
            });
            await prisma.learnerSkillState.deleteMany({
                where: { userId: { in: createdUserIds } },
            });
            await prisma.policyDecision.deleteMany({
                where: { userId: { in: createdUserIds } },
            });
            await prisma.questionSkill.deleteMany({
                where: { questionVersion: { question: { lesson: { course: { ownerId: { in: createdUserIds } } } } } },
            });
            await prisma.questionVersion.deleteMany({
                where: { question: { lesson: { course: { ownerId: { in: createdUserIds } } } } },
            });
            await prisma.question.deleteMany({
                where: { lesson: { course: { ownerId: { in: createdUserIds } } } },
            });
            await prisma.skillMappingVersion.deleteMany({
                where: { course: { ownerId: { in: createdUserIds } } },
            });
            await prisma.skill.deleteMany({
                where: { course: { ownerId: { in: createdUserIds } } },
            });
            await prisma.lesson.deleteMany({
                where: { course: { ownerId: { in: createdUserIds } } },
            });
            await prisma.course.deleteMany({
                where: { ownerId: { in: createdUserIds } },
            });
            await prisma.refreshSession.deleteMany({
                where: { userId: { in: createdUserIds } },
            });
            await prisma.user.deleteMany({
                where: { id: { in: createdUserIds } },
            });
        }
    });

    async function registerAndLogin(prefix: string): Promise<{ userId: string; token: string }> {
        const email = `${prefix}-${randomUUID()}@sopiskill.local`;
        const password = "Password123!";
        const reg = await request(app)
            .post("/api/v1/auth/register")
            .send({ email, password });
        expect(reg.status).toBe(201);
        const login = await request(app)
            .post("/api/v1/auth/login")
            .send({ email, password });
        expect(login.status).toBe(200);
        const userId = login.body.data.user.id as string;
        createdUserIds.push(userId);
        return { userId, token: login.body.data.accessToken as string };
    }

    it("AUTH/Me trả displayName mặc định từ email, COURSE-02/03 trả progress & resumeLessonId, COURSE-05 trả blocks", async () => {
        const { userId, token } = await registerAndLogin("w7-prog");

        const meRes = await request(app)
            .get("/api/v1/auth/me")
            .set("Authorization", `Bearer ${token}`);
        expect(meRes.status).toBe(200);
        expect(authMeResponseSchema.parse(meRes.body).data.displayName).toBeTruthy();

        const course = await prisma.course.create({
            data: {
                ownerId: userId,
                title: "W7 Progress Course",
                status: "ready",
            },
        });
        const lesson1 = await prisma.lesson.create({
            data: {
                courseId: course.id,
                title: "Lesson 1",
                position: 1,
                content: "Legacy content",
                blocks: {
                    sections: [{ heading: "Intro", body: "Structured body" }],
                    takeaway: "Remember Intro",
                    terms: [{ term: "Node", definition: "Basic element" }],
                },
            },
        });
        await prisma.lesson.create({
            data: {
                courseId: course.id,
                title: "Lesson 2",
                position: 2,
                content: "Second lesson",
            },
        });

        const listRes = await request(app)
            .get("/api/v1/courses")
            .set("Authorization", `Bearer ${token}`);
        expect(listRes.status).toBe(200);
        const parsedList = courseListResponseSchema.parse(listRes.body);
        expect(parsedList.data[0].progress).toEqual({ completed: 0, total: 2, percent: 0 });
        expect(parsedList.data[0].resumeLessonId).toBe(lesson1.id);

        const detailRes = await request(app)
            .get(`/api/v1/courses/${course.id}`)
            .set("Authorization", `Bearer ${token}`);
        expect(detailRes.status).toBe(200);
        const parsedDetail = courseDetailResponseSchema.parse(detailRes.body);
        expect(parsedDetail.data.progress).toEqual({ completed: 0, total: 2, percent: 0 });
        expect(parsedDetail.data.resumeLessonId).toBe(lesson1.id);

        const lessonRes = await request(app)
            .get(`/api/v1/lessons/${lesson1.id}`)
            .set("Authorization", `Bearer ${token}`);
        expect(lessonRes.status).toBe(200);
        const parsedLesson = lessonDetailResponseSchema.parse(lessonRes.body);
        expect(parsedLesson.data.blocks?.takeaway).toBe("Remember Intro");
    });

    it("TUTOR-01/02/03: ownership, hint-first safety, TutorHintEvent và idempotency", async () => {
        const userA = await registerAndLogin("w7-tutor-a");
        const userB = await registerAndLogin("w7-tutor-b");

        const courseA = await prisma.course.create({
            data: { ownerId: userA.userId, title: "Linked List", status: "ready" },
        });
        const lessonA = await prisma.lesson.create({
            data: {
                courseId: courseA.id,
                title: "Node Structure",
                position: 1,
                content: "A node stores data and next pointer.",
            },
        });
        const questionA = await prisma.question.create({
            data: { lessonId: lessonA.id, status: "active" },
        });
        const qvA = await prisma.questionVersion.create({
            data: {
                questionId: questionA.id,
                versionNumber: 1,
                prompt: "What does next point to?",
                options: [
                    { id: "opt-a", text: "The next node" },
                    { id: "opt-b", text: "The disk sector" },
                ],
                answerKey: "opt-a",
                explanation: "SENTINEL_EXPLANATION_DO_NOT_LEAK",
            },
        });

        // Unauthenticated -> 401
        const unauth = await request(app)
            .post(`/api/v1/courses/${courseA.id}/tutor-sessions`)
            .send({});
        expect(unauth.status).toBe(401);

        // User B -> 404 COURSE_NOT_FOUND
        const crossCreate = await request(app)
            .post(`/api/v1/courses/${courseA.id}/tutor-sessions`)
            .set("Authorization", `Bearer ${userB.token}`)
            .send({});
        expect(crossCreate.status).toBe(404);

        // User A creates session -> 201, then reopens -> 200 same id
        const create1 = await request(app)
            .post(`/api/v1/courses/${courseA.id}/tutor-sessions`)
            .set("Authorization", `Bearer ${userA.token}`)
            .send({ lessonId: lessonA.id });
        expect(create1.status).toBe(201);
        const session1 = createTutorSessionResponseSchema.parse(create1.body).data;

        const create2 = await request(app)
            .post(`/api/v1/courses/${courseA.id}/tutor-sessions`)
            .set("Authorization", `Bearer ${userA.token}`)
            .send({});
        expect(create2.status).toBe(200);
        expect(create2.body.data.id).toBe(session1.id);

        // User B cannot read session A
        const crossGet = await request(app)
            .get(`/api/v1/tutor-sessions/${session1.id}`)
            .set("Authorization", `Bearer ${userB.token}`);
        expect(crossGet.status).toBe(404);

        // buildTutorContext must never leak answerKey or explanation
        const safeContext = await buildTutorContext({
            courseId: courseA.id,
            lessonId: lessonA.id,
            questionVersionId: qvA.id,
        });
        expect(JSON.stringify(safeContext)).not.toContain("answerKey");
        expect(JSON.stringify(safeContext)).not.toContain("SENTINEL_EXPLANATION_DO_NOT_LEAK");

        // Missing Idempotency-Key -> 400
        const missingKey = await request(app)
            .post(`/api/v1/tutor-sessions/${session1.id}/messages`)
            .set("Authorization", `Bearer ${userA.token}`)
            .send({ content: "Xin gợi ý" });
        expect(missingKey.status).toBe(400);

        // Send valid hint message
        const idemKey = randomUUID();
        const send1 = await request(app)
            .post(`/api/v1/tutor-sessions/${session1.id}/messages`)
            .set("Authorization", `Bearer ${userA.token}`)
            .set("Idempotency-Key", idemKey)
            .send({
                content: "Xin gợi ý câu này",
                lessonId: lessonA.id,
                questionVersionId: qvA.id,
            });
        expect(send1.status).toBe(200);
        const parsedSend1 = tutorMessageResponseSchema.parse(send1.body).data;
        expect(parsedSend1.assistantMessage.kind).toBe("hint");
        expect(parsedSend1.assistantMessage.content).not.toContain("opt-a");
        expect(parsedSend1.assistantMessage.content).not.toContain("SENTINEL_EXPLANATION_DO_NOT_LEAK");

        // Replay same key & content -> same response, no duplicate rows
        const sendReplay = await request(app)
            .post(`/api/v1/tutor-sessions/${session1.id}/messages`)
            .set("Authorization", `Bearer ${userA.token}`)
            .set("Idempotency-Key", idemKey)
            .send({
                content: "Xin gợi ý câu này",
                lessonId: lessonA.id,
                questionVersionId: qvA.id,
            });
        expect(sendReplay.status).toBe(200);
        expect(sendReplay.body.data).toEqual(send1.body.data);

        const hintCount = await prisma.tutorHintEvent.count({
            where: { sessionId: session1.id },
        });
        expect(hintCount).toBe(1);

        // Same key, different content -> 409 IDEMPOTENCY_CONFLICT
        const sendConflict = await request(app)
            .post(`/api/v1/tutor-sessions/${session1.id}/messages`)
            .set("Authorization", `Bearer ${userA.token}`)
            .set("Idempotency-Key", idemKey)
            .send({
                content: "Câu hỏi khác với cùng key",
                lessonId: lessonA.id,
            });
        expect(sendConflict.status).toBe(409);

        // GET session detail returns both messages
        const detail = await request(app)
            .get(`/api/v1/tutor-sessions/${session1.id}`)
            .set("Authorization", `Bearer ${userA.token}`);
        expect(detail.status).toBe(200);
        const parsedDetail = tutorSessionDetailResponseSchema.parse(detail.body).data;
        expect(parsedDetail.messages).toHaveLength(2);
    });
});
