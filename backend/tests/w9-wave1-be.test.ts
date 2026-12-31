import { randomUUID } from "node:crypto";
import { authMeResponseSchema } from "@sopiskill/shared";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";

describe("W9-WAVE1-BE: PATCH /auth/me, GET /me/stats & Notifications", () => {
    const createdUserIds: string[] = [];

    afterAll(async () => {
        if (createdUserIds.length > 0) {
            await prisma.idempotencyKey.deleteMany({
                where: { userId: { in: createdUserIds } },
            });
            await prisma.learnerMistake.deleteMany({ where: { userId: { in: createdUserIds } } });
            await prisma.reviewCard.deleteMany({ where: { userId: { in: createdUserIds } } });
            await prisma.learningEvent.deleteMany({
                where: { userId: { in: createdUserIds } },
            });
            await prisma.quizAttempt.deleteMany({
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

    it("PATCH /api/v1/auth/me cập nhật displayName và GET /api/v1/me/stats trả thống kê thật", async () => {
        const { token } = await registerAndLogin("w9-me");

        const patchRes = await request(app)
            .patch("/api/v1/auth/me")
            .set("Authorization", `Bearer ${token}`)
            .send({ displayName: "Hoang Dat" });
        expect(patchRes.status).toBe(200);
        expect(authMeResponseSchema.parse(patchRes.body).data.displayName).toBe("Hoang Dat");

        const statsRes = await request(app)
            .get("/api/v1/me/stats")
            .set("Authorization", `Bearer ${token}`);
        expect(statsRes.status).toBe(200);
        expect(statsRes.body.data.totalXp).toBe(0);
        expect(statsRes.body.data.weekActivity).toHaveLength(7);
    });

    it("GET /api/v1/notifications & POST /api/v1/notifications/read-all hoạt động đúng", async () => {
        const { userId, token } = await registerAndLogin("w9-notif");
        await prisma.course.create({
            data: { ownerId: userId, title: "W9 Ready Course", status: "ready" },
        });

        const list1 = await request(app)
            .get("/api/v1/notifications")
            .set("Authorization", `Bearer ${token}`);
        expect(list1.status).toBe(200);
        expect(list1.body.data.length).toBeGreaterThanOrEqual(1);
        expect(list1.body.data[0].read).toBe(false);

        const readAll = await request(app)
            .post("/api/v1/notifications/read-all")
            .set("Authorization", `Bearer ${token}`);
        expect(readAll.status).toBe(204);

        const list2 = await request(app)
            .get("/api/v1/notifications")
            .set("Authorization", `Bearer ${token}`);
        expect(list2.status).toBe(200);
        expect(list2.body.data[0].read).toBe(true);
    });

    it("QUIZ-02 với hintMode=two_try: lần 1 sai ẩn đáp án, lần 2 sai mở đáp án", async () => {
        const { userId, token } = await registerAndLogin("w9-twotry");
        const course = await prisma.course.create({
            data: { ownerId: userId, title: "W9 Two-Try", status: "ready" },
        });
        const lesson = await prisma.lesson.create({
            data: { courseId: course.id, title: "Lesson 1", position: 1, content: "Content" },
        });
        const skill = await prisma.skill.create({
            data: { courseId: course.id, skillKey: "SK-W9", name: "Skill W9" },
        });
        const mapping = await prisma.skillMappingVersion.create({
            data: { courseId: course.id, versionNumber: 1, status: "approved", approvedAt: new Date() },
        });
        const question = await prisma.question.create({
            data: { lessonId: lesson.id, status: "active" },
        });
        const qv = await prisma.questionVersion.create({
            data: {
                questionId: question.id,
                versionNumber: 1,
                type: "single_choice",
                prompt: "1 + 1 = ?",
                options: [
                    { id: "opt-a", text: "1" },
                    { id: "opt-b", text: "2" },
                ],
                answerKey: "opt-b",
                explanation: "1 + 1 bằng 2",
            },
        });
        await prisma.questionSkill.create({
            data: { questionVersionId: qv.id, mappingVersionId: mapping.id, skillId: skill.id, isPrimary: true },
        });

        const try1 = await request(app)
            .post(`/api/v1/questions/${question.id}/attempts`)
            .set("Authorization", `Bearer ${token}`)
            .set("Idempotency-Key", randomUUID())
            .send({
                questionVersionId: qv.id,
                selectedOptionId: "opt-a",
                durationMs: 2500,
                hintMode: "two_try",
            });
        expect(try1.status).toBe(201);
        expect(try1.body.data.isCorrect).toBe(false);
        expect(try1.body.data.attemptNumber).toBe(1);
        expect(try1.body.data.solutionRevealed).toBe(false);
        expect(try1.body.data.correctOptionId).toBeUndefined();
        expect(try1.body.data.explanation).toBeNull();

        const try2 = await request(app)
            .post(`/api/v1/questions/${question.id}/attempts`)
            .set("Authorization", `Bearer ${token}`)
            .set("Idempotency-Key", randomUUID())
            .send({
                questionVersionId: qv.id,
                selectedOptionId: "opt-a",
                durationMs: 3000,
                hintMode: "two_try",
            });
        expect(try2.status).toBe(201);
        expect(try2.body.data.isCorrect).toBe(false);
        expect(try2.body.data.attemptNumber).toBe(2);
        expect(try2.body.data.solutionRevealed).toBe(true);
        expect(try2.body.data.correctOptionId).toBe("opt-b");
        expect(try2.body.data.explanation).toBe("1 + 1 bằng 2");
    });
});

