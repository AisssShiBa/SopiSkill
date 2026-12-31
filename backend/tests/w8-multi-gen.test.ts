import { randomUUID } from "node:crypto";
import { submitAttemptResponseSchema } from "@sopiskill/shared";
import request from "supertest";
import { afterAll, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";

describe("W8-BE-MULTI-GEN: Shared idempotency_keys & multi-question grading", () => {
    const createdUserIds: string[] = [];

    afterAll(async () => {
        if (createdUserIds.length > 0) {
            await prisma.idempotencyKey.deleteMany({
                where: { userId: { in: createdUserIds } },
            });
            await prisma.learnerMistake.deleteMany({
                where: { userId: { in: createdUserIds } },
            });
            await prisma.reviewCard.deleteMany({
                where: { userId: { in: createdUserIds } },
            });
            await prisma.learningEvent.deleteMany({
                where: { userId: { in: createdUserIds } },
            });
            await prisma.shortAnswerGrade.deleteMany({
                where: { attempt: { userId: { in: createdUserIds } } },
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

    async function registerAndLogin(prefix: string): Promise<{ userId: string; token: string; email: string; password: string }> {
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
        return { userId, email, password, token: login.body.data.accessToken as string };
    }

    it("chấm blank, short, match qua QUIZ-02 và lưu idempotency_keys dùng chung", async () => {
        const { userId, token, email, password } = await registerAndLogin("w8-multi");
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

        const resultUrl = `/api/v1/lessons/${lesson.id}/results`;
        const other = await registerAndLogin("w8-other");
        expect((await request(app).get(resultUrl).set("Authorization", `Bearer ${other.token}`)).status).toBe(404);
        const initialResults = await request(app).get(resultUrl).set("Authorization", `Bearer ${token}`);
        expect(initialResults.status).toBe(200);
        expect(initialResults.body.data.questions.find((q: {questionId: string}) => q.questionId === qShort.id).latestAttempt).toBeNull();

        const shortKey = randomUUID();
        const sendShort = () => request(app)
            .post(`/api/v1/questions/${qShort.id}/attempts`)
            .set("Authorization", `Bearer ${token}`)
            .set("Idempotency-Key", shortKey)
            .send({ questionVersionId: qvShort.id, answer: { type: "short", text: "constant time" } });
        const grading = vi.spyOn(globalThis, "fetch");
        try {
            grading.mockRejectedValue(new Error("offline"));
            const unavailable = await sendShort();
            expect(unavailable.status).toBe(503);
            expect(unavailable.body.error.code).toBe("GRADING_UNAVAILABLE");
            expect(await prisma.quizAttempt.count({ where: { userId, questionVersionId: qvShort.id } })).toBe(0);
            grading.mockResolvedValueOnce(Response.json({
                label: "entailment", sensor_confidence: 0.95, calibrated_score: 1,
                contradiction_prob: 0, injection_detected: false,
            }));
            expect((await sendShort()).status).toBe(201);
        } finally {
            grading.mockRestore();
        }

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

        const latestBeforeReview = await request(app).get(resultUrl).set("Authorization", `Bearer ${token}`);
        const latestShort = latestBeforeReview.body.data.questions.find((q: {questionId: string}) => q.questionId === qShort.id);
        expect(latestShort.latestAttempt.submittedAt).toEqual(shortRes.body.data.submittedAt);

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

        const mapUrl = `/api/v1/me/knowledge-map?courseId=${course.id}`;
        await request(app).get(mapUrl).set("Authorization", `Bearer ${other.token}`).expect(404);
        const map = await request(app).get(mapUrl).set("Authorization", `Bearer ${token}`).expect(200);
        expect(map.body.data.skills[0]).toMatchObject({
            skillId: skill.id, description: null, prerequisiteSkillIds: [], masteryStatus: "proficient",
        });
        expect(map.body.data.skills[0].quizQuestions).toHaveLength(3);
        expect(map.body.data.skills[0].quizQuestions).toContainEqual({
            lessonId: lesson.id, questionVersionId: qvMatch.id,
        });
        expect(JSON.stringify(map.body)).not.toMatch(/answerKey|answerPayload|selectedOptionId/);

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
        expect(idemCount).toBe(4);

        let auth = `Bearer ${token}`;
        const due = () => request(app).get("/api/v1/reviews/due?limit=1").set("Authorization", auth);
        const first = await due();
        expect(first.body.meta).toEqual({ page: 1, limit: 1, total: 1, totalPages: 1 });
        const cardId = first.body.data[0].cardId;
        expect(first.body.data[0].question.questionVersionId).toBe(qvMatch.id);
        expect(first.body.data[0].question).not.toHaveProperty("answerPayload");

        const repeatKey = randomUUID();
        const repeat = () => request(app).post(`/api/v1/questions/${qMatch.id}/attempts`)
            .set("Authorization", auth).set("Idempotency-Key", repeatKey)
            .send({ questionVersionId: qvMatch.id, answer: { type: "match",
                pairs: Array(2).fill({ leftId: "l1", rightId: "r1" }) } });
        expect((await repeat()).body.data.isCorrect).toBe(false);
        expect((await repeat()).status).toBe(200);
        expect((await due()).body.data[0].cardId).toBe(cardId);
        expect(await prisma.reviewCard.count({ where: { userId } })).toBe(1);
        expect(await prisma.learnerMistake.findFirst({ where: { userId } }))
            .toMatchObject({ occurrenceCount: 2, status: "open" });

        const decisionsBeforeReview = await prisma.policyDecision.count({ where: { userId } });
        const latestDecision = () => prisma.policyDecision.findFirstOrThrow({
            where: { userId }, orderBy: { createdAt: "desc" },
        });
        expect(await latestDecision()).toMatchObject({ reasonCode: "OPEN_MISTAKE_DUE", policyVersion: "adaptive-memory-v1" });
        const reviewKey = randomUUID();
        const review = () => request(app).post(`/api/v1/reviews/${cardId}/submit`)
            .set("Authorization", auth).set("Idempotency-Key", reviewKey)
            .send({ answer: qvMatch.answerPayload, durationMs: 6000 });
        const [one, two] = await Promise.all([review(), review()]);
        expect(one.status).toBe(200);
        expect(two.body).toEqual(one.body);
        expect(one.body.data).toMatchObject({ correct: true, mistakeResolved: true });
        expect(await prisma.reviewCard.findUnique({ where: { id: cardId } })).toMatchObject({ reps: 1 });
        expect((await due()).body.meta.total).toBe(0);
        // No Quiz is submitted between the two clock readings.
        const decision = () => request(app).get(`/api/v1/courses/${course.id}/next-action`)
            .set("Authorization", auth).expect(200);
        const before = await decision();
        const total = await prisma.policyDecision.count({ where: { userId } });
        expect(total).toBe(decisionsBeforeReview + 1);
        expect(before.body.data).toMatchObject({ reasonCode: "RECENT_ERRORS", policyVersion: "adaptive-memory-v1" });
        const deadline = Date.parse(one.body.data.nextDueAt);
        vi.useFakeTimers({ toFake: ["Date"] });
        try {
            vi.setSystemTime(deadline - 1);
            const login = await request(app).post("/api/v1/auth/login").send({ email, password }).expect(200);
            auth = `Bearer ${login.body.data.accessToken}`;
            expect((await due()).body.meta.total).toBe(0);
            vi.setSystemTime(deadline);
            expect((await due()).body.data[0].cardId).toBe(cardId);
            expect((await decision()).body).toEqual(before.body);
            expect(await prisma.policyDecision.count({ where: { userId } })).toBe(total);
            const after = await request(app).get(mapUrl).set("Authorization", auth).expect(200);
            expect(after.body.data.skills[0].masteryStatus).toBe("needs_review");
            await request(app).post(`/api/v1/questions/${qShort.id}/attempts`)
                .set("Authorization", auth).set("Idempotency-Key", randomUUID())
                .send({ questionVersionId: qvShort.id, answer: { type: "short", text: "O(1)" } }).expect(201);
            expect((await decision()).body.data).toMatchObject({
                targetSkillId: skill.id, reasonCode: "REVIEW_DUE", policyVersion: "adaptive-memory-v1",
            });
        } finally {
            vi.useRealTimers();
            auth = `Bearer ${token}`;
        }
        const results = await request(app).get(resultUrl).set("Authorization", auth);
        expect(results.body.data.questions).toHaveLength(3);
        const latest = results.body.data.questions.find((q: {questionId: string}) => q.questionId === qMatch.id);
        expect(latest.latestAttempt.isCorrect).toBe(false);
        expect(JSON.stringify(results.body)).not.toMatch(/answerKey|answerPayload|correctOptionId|selectedOptionId/);
    });
});

