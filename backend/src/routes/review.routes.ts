import { Router } from "express";
import {
    correctAnswerSchema,
    idempotencyKeySchema,
    knowledgeMapResponseSchema,
    paginationQuerySchema,
    reviewDueResponseSchema,
    reviewSubmitRequestSchema,
    reviewSubmitResponseSchema,
    uuidSchema,
} from "@sopiskill/shared";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { AppError, formatZodIssues } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";
import { computeRetrievability, deriveFsrsRating, scheduleFsrs6Review } from "../algorithms/fsrs6-scheduler.js";
import { masteryModelType, masteryModelVersion } from "../algorithms/rule-mastery.js";
import { withShortGrading, type ShortGradeResult } from "../services/short-grader.service.js";
import { saveNextAction } from "../services/next-action.service.js";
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
    grade: (reference: string) => ShortGradeResult,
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
        return grade(parsed.data.text).isCorrect;
    }
    if (answer.type === "match" && parsed.data.type === "match") {
        const expected = new Map(parsed.data.pairs.map((p) => [p.leftId, p.rightId]));
        return (
            answer.pairs.length === parsed.data.pairs.length &&
            new Set(answer.pairs.map(p => p.leftId)).size === expected.size &&
            answer.pairs.every((p) => expected.get(p.leftId) === p.rightId)
        );
    }
    return false;
}

reviewRouter.get("/me/knowledge-map", requireAuth, async (req, res, next) => {
    try {
        const userId = req.auth!.userId;
        const query = uuidSchema.optional().safeParse(req.query.courseId);
        if (!query.success) throw new AppError(400, "INVALID_INPUT", "Mã khóa học không hợp lệ");
        const courseIdParam = query.data;

        const course = courseIdParam
            ? await prisma.course.findFirst({ where: { id: courseIdParam, ownerId: userId } })
            : await prisma.course.findFirst({
                  where: { ownerId: userId, status: "ready" },
                  orderBy: { updatedAt: "desc" },
              });

        if (!course) {
            throw new AppError(404, "COURSE_NOT_FOUND", "Không tìm thấy khóa học");
        }

        const [skills, states, cards, mistakes, mapping] = await Promise.all([
            prisma.skill.findMany({ where: { courseId: course.id }, orderBy: { skillKey: "asc" } }),
            prisma.learnerSkillState.findMany({ where: { userId, skill: { courseId: course.id } } }),
            prisma.reviewCard.findMany({ where: { userId, skill: { courseId: course.id } }, orderBy: { dueAt: "asc" } }),
            prisma.learnerMistake.findMany({
                where: { userId, skill: { courseId: course.id }, status: "open" },
                orderBy: { lastWrongAt: "desc" },
            }),
            prisma.skillMappingVersion.findFirst({
                where: { courseId: course.id, status: "approved" },
                orderBy: { versionNumber: "desc" },
                select: {
                    prerequisites: {
                        where: { skill: { courseId: course.id }, prerequisiteSkill: { courseId: course.id } },
                        select: { skillId: true, prerequisiteSkillId: true },
                    },
                    questionSkills: {
                        where: {
                            isPrimary: true, skill: { courseId: course.id },
                            questionVersion: { question: { status: "active", lesson: { courseId: course.id } } },
                        },
                        orderBy: { questionVersionId: "asc" },
                        select: {
                            skillId: true, questionVersionId: true,
                            questionVersion: { select: { question: { select: { lessonId: true } } } },
                        },
                    },
                },
            }),
        ]);

        const quizBySkill = new Map<string, { lessonId: string; questionVersionId: string }[]>();
        if (course.status === "ready" && mapping) {
            for (const row of mapping.questionSkills) {
                const questions = quizBySkill.get(row.skillId) ?? [];
                questions.push({ lessonId: row.questionVersion.question.lessonId, questionVersionId: row.questionVersionId });
                quizBySkill.set(row.skillId, questions);
            }
        }
        const stateBySkill = new Map(states.map((s) => [s.skillId, s]));
        const lastCardBySkill = new Map<string, typeof cards[number]>();
        const nextDueBySkill = new Map<string, Date>();
        for (const c of cards) {
            if (!c.questionVersionId) continue;
            const last = lastCardBySkill.get(c.skillId)?.lastReviewAt;
            if (c.lastReviewAt && (!last || last < c.lastReviewAt)) lastCardBySkill.set(c.skillId, c);
            if (!nextDueBySkill.has(c.skillId)) {
                nextDueBySkill.set(c.skillId, c.dueAt);
            }
        }

        const now = Date.now();

        const payload = knowledgeMapResponseSchema.parse({
            data: {
                courseId: course.id,
                modelType: masteryModelType,
                modelVersion: masteryModelVersion,
                skills: skills.map((sk) => {
                    const st = stateBySkill.get(sk.id);
                    const pHat = st ? st.alpha / (st.alpha + st.beta) : 0.4;
                    const memory = lastCardBySkill.get(sk.id) ?? st;
                    const elapsedDays = memory?.lastReviewAt
                        ? Math.max(0, (now - memory.lastReviewAt.getTime()) / (24 * 60 * 60 * 1000))
                        : 0;
                    const retrievability = memory?.lastReviewAt
                        ? computeRetrievability(elapsedDays, Math.max(0.1, memory.stability ?? 1))
                        : 1;
                    const due = nextDueBySkill.get(sk.id) ?? null;

                    return {
                        skillId: sk.id,
                        skillKey: sk.skillKey,
                        name: sk.name,
                        description: sk.description,
                        prerequisiteSkillIds: mapping?.prerequisites
                            .filter(edge => edge.skillId === sk.id).map(edge => edge.prerequisiteSkillId) ?? [],
                        quizQuestions: quizBySkill.get(sk.id) ?? [],
                        courseId: course.id,
                        pHat: Number(pHat.toFixed(4)),
                        retrievability: Number(retrievability.toFixed(4)),
                        masteryStatus: st?.status ?? "insufficient_data",
                        lastReviewAt: memory?.lastReviewAt ? memory.lastReviewAt.toISOString() : null,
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
        const query = paginationQuerySchema.safeParse(req.query);
        if (!query.success) throw new AppError(400, "INVALID_INPUT", "Phân trang không hợp lệ");
        const { page, limit } = query.data;
        const where = { userId, dueAt: { lte: new Date() }, questionVersionId: { not: null } };
        const [total, cards] = await prisma.$transaction([
            prisma.reviewCard.count({ where }),
            prisma.reviewCard.findMany({
                where,
                orderBy: [{ dueAt: "asc" }, { id: "asc" }],
                skip: (page - 1) * limit,
                take: limit,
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
            }),
        ], { isolationLevel: "RepeatableRead" });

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
                meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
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

        const answer = bodyParsed.data.answer;
        const text = "type" in answer && answer.type === "short" ? answer.text : undefined;
        const { statusCode, body } = await withShortGrading(text, grade => prisma.$transaction(async (tx) => {
            // Tuần tự hóa việc kiểm tra khóa và cập nhật lịch của cùng người học.
            await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
            return runIdempotentOperation({
                db: tx,
                userId,
                scope: "REVIEW_SUBMIT",
                key: idemParsed.data.toLowerCase(),
                payload: { cardId, ...bodyParsed.data },
                execute: async () => {
                    const card = await tx.reviewCard.findFirst({
                        where: { id: cardId, userId, skill: { course: { ownerId: userId } } },
                        include: {
                            skill: { select: { courseId: true } },
                            questionVersion: {
                                select: { id: true, type: true, answerKey: true, answerPayload: true },
                            },
                        },
                    });
                    if (!card || !card.questionVersion) {
                        throw new AppError(404, "REVIEW_CARD_NOT_FOUND", "Không tìm thấy thẻ ôn tập");
                    }

                    const correct = gradeReviewAnswer(grade, card.questionVersion, answer);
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
                        card.lastReviewAt ? (now.getTime() - card.lastReviewAt.getTime()) / 86_400_000 : 0,
                    );

                    let mistakeResolved = false;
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
                    const courseId = card.skill.courseId;
                    const mapping = await tx.skillMappingVersion.findFirst({
                        where: { courseId, status: "approved" },
                        orderBy: { versionNumber: "desc" }, select: { id: true },
                    });
                    // Thẻ cũ có thể tồn tại trước khi khóa có mapping được duyệt.
                    if (mapping) await saveNextAction(tx, userId, courseId, mapping.id);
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
        }));

        res.status(statusCode).json(body);
    } catch (err) {
        next(err);
    }
});
