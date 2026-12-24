import { Router } from "express";
import {
    correctAnswerSchema,
    idempotencyKeySchema,
    knowledgeMapResponseSchema,
    reviewDueResponseSchema,
    reviewSubmitRequestSchema,
    reviewSubmitResponseSchema,
    uuidSchema,
} from "@sopiskill/shared";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { AppError, formatZodIssues } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";
import { computeRetrievability, deriveFsrsRating, scheduleFsrs6Review } from "../algorithms/fsrs6-scheduler.js";
import { runIdempotentOperation } from "../services/idempotency.service.js";

export const reviewRouter = Router();

function formatPublicQuestion(qv: {
    id: string;
    questionId: string;
    versionNumber: number;
    type: "single_choice" | "blank" | "short" | "match";
    prompt: string;
    options: unknown;
    promptPayload: unknown;
}) {
    if (qv.type === "single_choice") {
        return {
            id: qv.questionId,
            questionVersionId: qv.id,
            versionNumber: qv.versionNumber,
            type: "single_choice" as const,
            prompt: qv.prompt,
            options: Array.isArray(qv.options) ? qv.options : [],
        };
    }
    return {
        id: qv.questionId,
        questionVersionId: qv.id,
        versionNumber: qv.versionNumber,
        type: qv.type,
        prompt: qv.prompt,
        promptPayload: qv.promptPayload,
    };
}

function gradeReviewAnswer(
    qv: { type: string; answerKey: string; answerPayload: unknown },
    answer:
        | { selectedOptionId: string }
        | { type: "blank"; values: string[] }
        | { type: "short"; text: string }
        | { type: "match"; pairs: Array<{ leftId: string; rightId: string }> },
): boolean {
    if ("selectedOptionId" in answer) {
        return qv.type === "single_choice" && answer.selectedOptionId === qv.answerKey;
    }
    const parsed = correctAnswerSchema.safeParse(qv.answerPayload);
    if (!parsed.success || parsed.data.type !== answer.type) {
        return false;
    }
    if (answer.type === "blank" && parsed.data.type === "blank") {
        return (
            answer.values.length === parsed.data.answers.length &&
            parsed.data.answers.every((acc, i) =>
                acc.some((a) => a.trim().toLowerCase() === (answer.values[i]?.trim().toLowerCase() ?? "")),
            )
        );
    }
    if (answer.type === "short" && parsed.data.type === "short") {
        return answer.text.trim().toLowerCase() === parsed.data.text.trim().toLowerCase();
    }
    if (answer.type === "match" && parsed.data.type === "match") {
        const expected = new Map(parsed.data.pairs.map((p) => [p.leftId, p.rightId]));
        return (
            answer.pairs.length === parsed.data.pairs.length &&
            answer.pairs.every((p) => expected.get(p.leftId) === p.rightId)
        );
    }
    return false;
}

reviewRouter.get("/me/knowledge-map", requireAuth, async (req, res, next) => {
    try {
        const userId = req.auth!.userId;
        const courseIdParam = typeof req.query.courseId === "string" ? req.query.courseId : undefined;

        const course = courseIdParam
            ? await prisma.course.findFirst({ where: { id: courseIdParam, ownerId: userId } })
            : await prisma.course.findFirst({
                  where: { ownerId: userId, status: "ready" },
                  orderBy: { updatedAt: "desc" },
              });

        if (!course) {
            throw new AppError(404, "COURSE_NOT_FOUND", "Không tìm thấy khóa học");
        }

        const [skills, states, cards, mistakes] = await Promise.all([
            prisma.skill.findMany({ where: { courseId: course.id }, orderBy: { skillKey: "asc" } }),
            prisma.learnerSkillState.findMany({ where: { userId, skill: { courseId: course.id } } }),
            prisma.reviewCard.findMany({ where: { userId, skill: { courseId: course.id } }, orderBy: { dueAt: "asc" } }),
            prisma.learnerMistake.findMany({
                where: { userId, skill: { courseId: course.id }, status: "open" },
                orderBy: { lastWrongAt: "desc" },
            }),
        ]);

        const stateBySkill = new Map(states.map((s) => [s.skillId, s]));
        const nextDueBySkill = new Map<string, Date>();
        for (const c of cards) {
            if (!nextDueBySkill.has(c.skillId)) {
                nextDueBySkill.set(c.skillId, c.dueAt);
            }
        }

        const now = Date.now();
        const modelType = process.env.MASTERY_MODEL === "bayesian_fsrs6" ? "bayesian_fsrs6" : "rule_based";

        const payload = knowledgeMapResponseSchema.parse({
            data: {
                courseId: course.id,
                modelType,
                modelVersion: modelType === "bayesian_fsrs6" ? "bayes-fsrs6-v1" : "rule-v1",
                skills: skills.map((sk) => {
                    const st = stateBySkill.get(sk.id);
                    const pHat = st ? st.alpha / (st.alpha + st.beta) : 0.4;
                    const elapsedDays = st?.lastReviewAt
                        ? Math.max(0, (now - st.lastReviewAt.getTime()) / (24 * 60 * 60 * 1000))
                        : 0;
                    const retrievability = st?.lastReviewAt
                        ? computeRetrievability(elapsedDays, Math.max(0.5, st.stability ?? 1))
                        : 1;
                    const due = nextDueBySkill.get(sk.id) ?? null;

                    return {
                        skillId: sk.id,
                        skillKey: sk.skillKey,
                        name: sk.name,
                        courseId: course.id,
                        pHat: Number(pHat.toFixed(4)),
                        retrievability: Number(retrievability.toFixed(4)),
                        masteryStatus: st?.status ?? "insufficient_data",
                        lastReviewAt: st?.lastReviewAt ? st.lastReviewAt.toISOString() : null,
                        nextDueAt: due ? due.toISOString() : null,
                        openMistakes: mistakes
                            .filter((m) => m.skillId === sk.id)
                            .map((m) => ({
                                questionVersionId: m.questionVersionId,
                                occurrenceCount: m.occurrenceCount,
                                lastWrongAt: m.lastWrongAt.toISOString(),
                            })),
                    };
                }),
            },
        });

        res.status(200).json(payload);
    } catch (err) {
        next(err);
    }
});

reviewRouter.get("/reviews/due", requireAuth, async (req, res, next) => {
    try {
        const userId = req.auth!.userId;
        const now = new Date();
        const cards = await prisma.reviewCard.findMany({
            where: { userId, dueAt: { lte: now } },
            orderBy: { dueAt: "asc" },
            take: 20,
            include: {
                skill: { select: { id: true, name: true } },
                questionVersion: {
                    select: {
                        id: true,
                        questionId: true,
                        versionNumber: true,
                        type: true,
                        prompt: true,
                        options: true,
                        promptPayload: true,
                    },
                },
            },
        });

        const data = cards
            .filter((c) => c.questionVersion !== null)
            .map((c) => ({
                cardId: c.id,
                skillId: c.skillId,
                skillName: c.skill.name,
                state: c.state,
                dueAt: c.dueAt.toISOString(),
                stability: c.stability,
                difficulty: c.difficulty,
                question: formatPublicQuestion(c.questionVersion!),
            }));

        res.status(200).json(
            reviewDueResponseSchema.parse({
                data,
                meta: {
                    page: 1,
                    limit: 20,
                    total: data.length,
                    totalPages: data.length > 0 ? 1 : 0,
                },
            }),
        );
    } catch (err) {
        next(err);
    }
});

reviewRouter.post("/reviews/:cardId/submit", requireAuth, async (req, res, next) => {
    try {
        const cardIdParsed = uuidSchema.safeParse(req.params.cardId);
        if (!cardIdParsed.success) {
            throw new AppError(400, "INVALID_INPUT", "Invalid cardId");
        }
        const idemParsed = idempotencyKeySchema.safeParse(req.header("Idempotency-Key"));
        if (!idemParsed.success) {
            throw new AppError(400, "INVALID_INPUT", "Invalid Idempotency-Key header");
        }
        const bodyParsed = reviewSubmitRequestSchema.safeParse(req.body);
        if (!bodyParsed.success) {
            throw new AppError(400, "INVALID_INPUT", "Invalid review submit payload", formatZodIssues(bodyParsed.error.issues));
        }

        const userId = req.auth!.userId;
        const cardId = cardIdParsed.data.toLowerCase();

        const { statusCode, body } = await runIdempotentOperation({
            userId,
            scope: "REVIEW_SUBMIT",
            key: idemParsed.data.toLowerCase(),
            payload: { cardId, ...bodyParsed.data },
            execute: async () => {
                const card = await prisma.reviewCard.findFirst({
                    where: { id: cardId, userId },
                    include: {
                        questionVersion: {
                            select: { id: true, type: true, answerKey: true, answerPayload: true },
                        },
                    },
                });
                if (!card || !card.questionVersion) {
                    throw new AppError(404, "REVIEW_CARD_NOT_FOUND", "Không tìm thấy thẻ ôn tập");
                }

                const correct = gradeReviewAnswer(card.questionVersion, bodyParsed.data.answer);
                const rating = deriveFsrsRating(correct, bodyParsed.data.durationMs);
                const now = new Date();
                const schedule = scheduleFsrs6Review(
                    {
                        stability: card.stability,
                        difficulty: card.difficulty,
                        reps: card.reps,
                        lapses: card.lapses,
                    },
                    rating,
                    now,
                );

                let mistakeResolved = false;
                await prisma.$transaction(async (tx) => {
                    await tx.reviewCard.update({
                        where: { id: card.id },
                        data: {
                            stability: schedule.stability,
                            difficulty: schedule.difficulty,
                            reps: schedule.reps,
                            lapses: schedule.lapses,
                            scheduledDays: schedule.scheduledDays,
                            dueAt: schedule.nextDueAt,
                            lastReviewAt: now,
                            state: correct ? "review" : "relearning",
                        },
                    });

                    if (correct) {
                        const updated = await tx.learnerMistake.updateMany({
                            where: {
                                userId,
                                questionVersionId: card.questionVersion!.id,
                                status: "open",
                            },
                            data: {
                                status: "resolved",
                                resolvedAt: now,
                            },
                        });
                        mistakeResolved = updated.count > 0;
                    }
                });

                return {
                    statusCode: 200,
                    body: reviewSubmitResponseSchema.parse({
                        data: {
                            correct,
                            rating,
                            nextDueAt: schedule.nextDueAt.toISOString(),
                            stability: schedule.stability,
                            difficulty: schedule.difficulty,
                            scheduledDays: schedule.scheduledDays,
                            mistakeResolved,
                        },
                    }),
                };
            },
        });

        res.status(statusCode).json(body);
    } catch (err) {
        next(err);
    }
});
