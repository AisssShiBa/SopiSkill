import { randomUUID } from "node:crypto";
import { submitAttemptResponseSchema } from "@sopiskill/shared";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";

describe("W8-BE-MULTI-GEN: Shared idempotency_keys & multi-question grading", () => {
    const createdUserIds: string[] = [];

    afterAll(async () => {
        if (createdUserIds.length > 0) {
            await prisma.idempotencyKey.deleteMany({
                where: { userId: { in: createdUserIds } },
            });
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

    it("chấm blank, short, match qua QUIZ-02 và lưu idempotency_keys dùng chung", async () => {
        const { userId, token } = await registerAndLogin("w8-multi");
        const course = await prisma.course.create({
            data: { ownerId: userId, title: "W8 Multi Question", status: "ready" },
        });
        const lesson = await prisma.lesson.create({
            data: { courseId: course.id, title: "Lesson 1", position: 1, content: "Multi types" },
        });
        const skill = await prisma.skill.create({
            data: { courseId: course.id, skillKey: "SK-1", name: "Skill 1" },
        });
        const mapping = await prisma.skillMappingVersion.create({
            data: { courseId: course.id, versionNumber: 1, status: "approved", approvedAt: new Date() },
        });

        // 1. Blank question
        const qBlank = await prisma.question.create({ data: { lessonId: lesson.id, status: "active" } });
        const qvBlank = await prisma.questionVersion.create({
            data: {
                questionId: qBlank.id,
                versionNumber: 1,
                type: "blank",
                prompt: "Con trỏ cuối là ___",
                options: [],
                answerKey: "blank",
                promptPayload: { template: "Con trỏ cuối là ___", blankCount: 1 },
                answerPayload: { type: "blank", answers: [["nullptr", "NULL"]] },
                explanation: "Node cuối trỏ tới nullptr.",
            },
        });
        await prisma.questionSkill.create({
            data: { questionVersionId: qvBlank.id, mappingVersionId: mapping.id, skillId: skill.id, isPrimary: true },
        });

        const blankKey = randomUUID();
        const blankRes = await request(app)
            .post(`/api/v1/questions/${qBlank.id}/attempts`)
            .set("Authorization", `Bearer ${token}`)
            .set("Idempotency-Key", blankKey)
            .send({
                questionVersionId: qvBlank.id,
                answer: { type: "blank", values: ["  NULLPTR  "] },
            });
        expect(blankRes.status).toBe(201);
        expect(submitAttemptResponseSchema.parse(blankRes.body).data.isCorrect).toBe(true);

        // Replay same key & payload -> 200/201 identical from idempotency_keys
        const blankReplay = await request(app)
            .post(`/api/v1/questions/${qBlank.id}/attempts`)
            .set("Authorization", `Bearer ${token}`)
            .set("Idempotency-Key", blankKey)
            .send({
                questionVersionId: qvBlank.id,
                answer: { type: "blank", values: ["  NULLPTR  "] },
            });
        expect(blankReplay.body).toEqual(blankRes.body);

        // Same key, different answer -> 409 IDEMPOTENCY_CONFLICT
        const blankConflict = await request(app)
            .post(`/api/v1/questions/${qBlank.id}/attempts`)
            .set("Authorization", `Bearer ${token}`)
            .set("Idempotency-Key", blankKey)
            .send({
                questionVersionId: qvBlank.id,
                answer: { type: "blank", values: ["head"] },
            });
        expect(blankConflict.status).toBe(409);

        // 2. Short question
        const qShort = await prisma.question.create({ data: { lessonId: lesson.id, status: "active" } });
        const qvShort = await prisma.questionVersion.create({
            data: {
                questionId: qShort.id,
                versionNumber: 1,
                type: "short",
                prompt: "Độ phức tạp truy cập phần tử đầu?",
                options: [],
                answerKey: "short",
                promptPayload: { maxLength: 50 },
                answerPayload: { type: "short", text: "O(1)" },
            },
        });
        await prisma.questionSkill.create({
            data: { questionVersionId: qvShort.id, mappingVersionId: mapping.id, skillId: skill.id, isPrimary: true },
        });

        const shortRes = await request(app)
            .post(`/api/v1/questions/${qShort.id}/attempts`)
            .set("Authorization", `Bearer ${token}`)
            .set("Idempotency-Key", randomUUID())
            .send({
                questionVersionId: qvShort.id,
                answer: { type: "short", text: "o(1)" },
            });
        expect(shortRes.status).toBe(201);
        expect(shortRes.body.data.isCorrect).toBe(true);

        // 3. Match question
        const qMatch = await prisma.question.create({ data: { lessonId: lesson.id, status: "active" } });
        const qvMatch = await prisma.questionVersion.create({
            data: {
                questionId: qMatch.id,
                versionNumber: 1,
                type: "match",
                prompt: "Ghép khái niệm",
                options: [],
                answerKey: "match",
                promptPayload: {
                    left: [{ id: "l1", text: "head" }, { id: "l2", text: "next" }],
                    right: [{ id: "r1", text: "Node đầu" }, { id: "r2", text: "Con trỏ kế" }],
                },
                answerPayload: {
                    type: "match",
                    pairs: [{ leftId: "l1", rightId: "r1" }, { leftId: "l2", rightId: "r2" }],
                },
            },
        });
        await prisma.questionSkill.create({
            data: { questionVersionId: qvMatch.id, mappingVersionId: mapping.id, skillId: skill.id, isPrimary: true },
        });

        const matchWrong = await request(app)
            .post(`/api/v1/questions/${qMatch.id}/attempts`)
            .set("Authorization", `Bearer ${token}`)
            .set("Idempotency-Key", randomUUID())
            .send({
                questionVersionId: qvMatch.id,
                answer: {
                    type: "match",
                    pairs: [{ leftId: "l1", rightId: "r2" }, { leftId: "l2", rightId: "r1" }],
                },
            });
        expect(matchWrong.status).toBe(201);
        expect(matchWrong.body.data.isCorrect).toBe(false);

        const idemCount = await prisma.idempotencyKey.count({
            where: { userId, scope: "QUIZ_ATTEMPT" },
        });
        expect(idemCount).toBe(3);
    });
});

