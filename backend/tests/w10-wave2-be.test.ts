import { randomUUID } from "node:crypto";
import {
    knowledgeMapResponseSchema,
    reviewDueResponseSchema,
    reviewSubmitResponseSchema,
} from "@sopiskill/shared";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import { updateBayesianMastery } from "../src/algorithms/bayesian-mastery.js";
import { computeRetrievability, scheduleFsrs6Review } from "../src/algorithms/fsrs6-scheduler.js";

describe("W10-WAVE2-BE: Bayesian Mastery, FSRS-6, Knowledge Map & Active Recall", () => {
    const createdUserIds: string[] = [];

    afterAll(async () => {
        if (createdUserIds.length > 0) {
            await prisma.idempotencyKey.deleteMany({ where: { userId: { in: createdUserIds } } });
            await prisma.reviewCard.deleteMany({ where: { userId: { in: createdUserIds } } });
            await prisma.learnerMistake.deleteMany({ where: { userId: { in: createdUserIds } } });
            await prisma.learnerSkillState.deleteMany({ where: { userId: { in: createdUserIds } } });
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

    it("bayesian-mastery lọc đoán mò (<2000ms) và fsrs6-scheduler cập nhật stability/dueAt", () => {
        const normal = updateBayesianMastery(
            { alpha: 1, beta: 1.5, effectiveEvidence: 0 },
            { isCorrect: true, durationMs: 5000, hintsUsed: 0 },
        );
        const guess = updateBayesianMastery(
            { alpha: 1, beta: 1.5, effectiveEvidence: 0 },
            { isCorrect: true, durationMs: 800, hintsUsed: 0 },
        );
        expect(normal.weight).toBe(1);
        expect(guess.weight).toBe(0.25);
        expect(normal.pHat).toBeGreaterThan(guess.pHat);

        const r0 = computeRetrievability(0, 5);
        const r10 = computeRetrievability(10, 5);
        expect(r0).toBeCloseTo(1, 4);
        expect(r10).toBeLessThan(r0);

        const good = scheduleFsrs6Review({ stability: 2, difficulty: 5, reps: 1, lapses: 0 }, "good");
        const again = scheduleFsrs6Review({ stability: 2, difficulty: 5, reps: 1, lapses: 0 }, "again");
        expect(good.stability).toBeGreaterThan(2);
        expect(good.scheduledDays).toBeGreaterThanOrEqual(1);
        expect(again.lapses).toBe(1);
        expect(again.scheduledDays).toBe(0);
    });

    it("GET /me/knowledge-map, GET /reviews/due và POST /reviews/:cardId/submit (idempotent & resolve mistake)", async () => {
        const userA = await registerAndLogin("w10-a");
        const userB = await registerAndLogin("w10-b");

        const course = await prisma.course.create({
            data: { ownerId: userA.userId, title: "W10 FSRS Course", status: "ready" },
        });
        const lesson = await prisma.lesson.create({
            data: { courseId: course.id, title: "Lesson 1", position: 1, content: "Content" },
        });
        const skill = await prisma.skill.create({
            data: { courseId: course.id, skillKey: "SK-W10", name: "FSRS Skill" },
        });
        const question = await prisma.question.create({
            data: { lessonId: lesson.id, status: "active" },
        });
        const qv = await prisma.questionVersion.create({
            data: {
                questionId: question.id,
                versionNumber: 1,
                type: "single_choice",
                prompt: "2 + 2 = ?",
                options: [{ id: "a", text: "3" }, { id: "b", text: "4" }],
                answerKey: "b",
                explanation: "2 + 2 = 4",
            },
        });
        await prisma.learnerSkillState.create({
            data: {
                userId: userA.userId,
                skillId: skill.id,
                status: "learning",
                alpha: 2.0,
                beta: 1.5,
                stability: 3.0,
                lastReviewAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
            },
        });
        await prisma.learnerMistake.create({
            data: {
                userId: userA.userId,
                skillId: skill.id,
                questionVersionId: qv.id,
                occurrenceCount: 1,
                lastWrongAt: new Date(),
                status: "open",
            },
        });
        const card = await prisma.reviewCard.create({
            data: {
                userId: userA.userId,
                skillId: skill.id,
                questionVersionId: qv.id,
                state: "learning",
                dueAt: new Date(Date.now() - 60_000),
                stability: 2.0,
                difficulty: 5.0,
            },
        });

        const kmRes = await request(app)
            .get(`/api/v1/me/knowledge-map?courseId=${course.id}`)
            .set("Authorization", `Bearer ${userA.token}`);
        expect(kmRes.status).toBe(200);
        const km = knowledgeMapResponseSchema.parse(kmRes.body).data;
        expect(km.skills[0].openMistakes).toHaveLength(1);

        const dueRes = await request(app)
            .get("/api/v1/reviews/due")
            .set("Authorization", `Bearer ${userA.token}`);
        expect(dueRes.status).toBe(200);
        const due = reviewDueResponseSchema.parse(dueRes.body);
        expect(due.data.some((c) => c.cardId === card.id)).toBe(true);

        // User B cannot submit User A's card
        const crossSubmit = await request(app)
            .post(`/api/v1/reviews/${card.id}/submit`)
            .set("Authorization", `Bearer ${userB.token}`)
            .set("Idempotency-Key", randomUUID())
            .send({ answer: { selectedOptionId: "b" } });
        expect(crossSubmit.status).toBe(404);

        const idemKey = randomUUID();
        const sub1 = await request(app)
            .post(`/api/v1/reviews/${card.id}/submit`)
            .set("Authorization", `Bearer ${userA.token}`)
            .set("Idempotency-Key", idemKey)
            .send({ answer: { selectedOptionId: "b" }, durationMs: 4000 });
        expect(sub1.status).toBe(200);
        const parsedSub = reviewSubmitResponseSchema.parse(sub1.body).data;
        expect(parsedSub.correct).toBe(true);
        expect(parsedSub.mistakeResolved).toBe(true);

        const subReplay = await request(app)
            .post(`/api/v1/reviews/${card.id}/submit`)
            .set("Authorization", `Bearer ${userA.token}`)
            .set("Idempotency-Key", idemKey)
            .send({ answer: { selectedOptionId: "b" }, durationMs: 4000 });
        expect(subReplay.status).toBe(200);
        expect(subReplay.body).toEqual(sub1.body);
    });
});

