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
import { deriveFsrsRating, computeRetrievability, scheduleFsrs6Review } from "../src/algorithms/fsrs6-scheduler.js";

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

    it("handles first exposure and fractional or long review intervals", () => {
        const card = { stability: 2, difficulty: 5, reps: 2, lapses: 0 };
        const now = new Date(0);
        const initial = scheduleFsrs6Review({ ...card, reps: 0 }, "again", now, 0);
        expect(initial.nextDueAt.getTime()).toBe(4 * 3600_000);
        const short = scheduleFsrs6Review(card, "good", now, 10 / 1440);
        const later = scheduleFsrs6Review(card, "good", now, 30);
        expect(short.retrievability).toBeGreaterThan(later.retrievability);
        expect(short.nextDueAt.getTime()).toBeLessThan(later.nextDueAt.getTime());
        expect(computeRetrievability(2, 2)).toBeCloseTo(0.9);
        expect(computeRetrievability(-1, 2)).toBe(1);
    });

    it.each([[0, 8], [1000, 118], [6000, 258], [10000, 118], [30000, 64]])(
        "lịch tham chiếu cho %i ms (0 = sai) hẹn sau %i giờ",
        (ms, hours) => {
            const result = scheduleFsrs6Review(
                { stability: 2, difficulty: 5, reps: 2, lapses: 0 },
                deriveFsrsRating(ms !== 0, ms), new Date(0), 1,
            );
            expect(result.nextDueAt.getTime()).toBe(hours * 3_600_000);
        },
    );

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
        const mapAfter = await request(app)
            .get(`/api/v1/me/knowledge-map?courseId=${course.id}`)
            .set("Authorization", `Bearer ${userA.token}`);
        expect(mapAfter.body.data.skills[0]).toMatchObject({
            nextDueAt: parsedSub.nextDueAt, openMistakes: [],
        });

        // Thẻ cấp kỹ năng chưa có câu hỏi không chiếm chỗ trong trang.
        const now = new Date();
        const versions = Array.from({ length: 21 }, (_, i) => ({
            id: randomUUID(), questionId: question.id, versionNumber: i + 2,
            prompt: "2 + 2 = ?", options: [{ id: "a", text: "3" }, { id: "b", text: "4" }],
            answerKey: "b",
        }));
        await prisma.questionVersion.createMany({ data: versions });
        await prisma.reviewCard.createMany({ data: [null, ...versions.map(v => v.id)].map(questionVersionId => ({
            userId: userA.userId, skillId: skill.id, dueAt: now, questionVersionId,
        })) });
        const load = (page: number) => request(app).get(`/api/v1/reviews/due?page=${page}&limit=20`)
            .set("Authorization", `Bearer ${userA.token}`);
        const first = reviewDueResponseSchema.parse((await load(1)).body);
        const second = reviewDueResponseSchema.parse((await load(2)).body);
        expect(first.meta).toEqual({ total: 21, totalPages: 2, page: 1, limit: 20 });
        expect(second.data).toHaveLength(1);
        expect(new Set([...first.data, ...second.data].map(c => c.cardId)).size).toBe(21);
        expect((await load(0)).status).toBe(400);
        expect((await load(3)).body.data).toEqual([]);
    });
});


// Reference values from Fsrs6Scheduler.java, fsrs-6-dsr-v1.
it.each([
    [0, 0, [4, 28, 76, 192]],
    [2, 10 / 1440, [11, 48, 65, 108]],
    [2, 1, [8, 64, 118, 258]],
    [2, 30, [24, 254, 938, 2709]],
] as const)("matches all four Java ratings at reps=%d elapsedDays=%f", (reps, days, expected) => {
    const now = new Date("2026-01-01T23:50:00.000Z");
    const actual = (["again", "hard", "good", "easy"] as const).map(rating => {
        const result = scheduleFsrs6Review({ stability: 2, difficulty: 5, reps, lapses: 0 }, rating, now, days);
        return (result.nextDueAt.getTime() - now.getTime()) / 3_600_000;
    });
    expect(actual).toEqual(expected);
});
