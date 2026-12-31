import { createHash } from "node:crypto";
import {
    correctAnswerSchema,
    optionPublicSchema,
    type SubmitAttemptResult,
} from "@sopiskill/shared";

import { AppError } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";
import { updateLearnerSkillState } from "./learner-state.service.js";
import { withShortGrading, type ShortGradeResult } from "./short-grader.service.js";
import { saveNextAction } from "./next-action.service.js";
import { getCurrentApprovedMapping } from "./skill-mapping.service.js";

type StructuredAnswer =
    | { type: "blank"; values: string[] }
    | { type: "short"; text: string }
    | { type: "match"; pairs: Array<{ leftId: string; rightId: string }> };

interface QuizSubmission {
    questionVersionId: string;
    selectedOptionId?: string;
    answer?: StructuredAnswer;
    durationMs?: number;
    hintMode?: "immediate" | "two_try";
    userId: string;
    questionId: string;
    idempotencyKey: string;
}

function encodeSubmissionKey(input: QuizSubmission): string {
    if (input.selectedOptionId !== undefined) {
        return input.selectedOptionId;
    }
    const digest = createHash("sha256")
        .update(JSON.stringify(input.answer ?? null))
        .digest("hex")
        .slice(0, 32);
    return `${input.answer?.type ?? "multi"}:${digest}`;
}

function gradeStructuredAnswer(
    questionType: string,
    answerPayloadRaw: unknown,
    answer: StructuredAnswer,
): boolean {
    if (questionType !== answer.type) {
        throw new AppError(422, "QUESTION_TYPE_MISMATCH", "Loại câu trả lời không khớp với câu hỏi");
    }
    const parsed = correctAnswerSchema.safeParse(answerPayloadRaw);
    if (!parsed.success || parsed.data.type !== answer.type) {
        throw new Error(`Invalid answerPayload for ${questionType} question`);
    }

    if (answer.type === "blank" && parsed.data.type === "blank") {
        if (answer.values.length !== parsed.data.answers.length) {
            return false;
        }
        return parsed.data.answers.every((acceptedList, idx) => {
            const userVal = answer.values[idx]?.trim().toLowerCase() ?? "";
            return acceptedList.some((acc) => acc.trim().toLowerCase() === userVal);
        });
    }

    if (answer.type === "short" && parsed.data.type === "short") {
        return (
            answer.text.trim().toLowerCase() ===
            parsed.data.text.trim().toLowerCase()
        );
    }

    if (answer.type === "match" && parsed.data.type === "match") {
        if (answer.pairs.length !== parsed.data.pairs.length) {
            return false;
        }
        const expectedMap = new Map(
            parsed.data.pairs.map((p) => [p.leftId, p.rightId]),
        );
        return new Set(answer.pairs.map(p => p.leftId)).size === expectedMap.size && answer.pairs.every(
            (p) => expectedMap.get(p.leftId) === p.rightId,
        );
    }

    return false;
}

interface QuizSubmissionResult {
    status: 200 | 201;
    result: SubmitAttemptResult;
}

const attemptSelect = {
    id: true,
    questionVersionId: true,
    selectedOptionId: true,
    isCorrect: true,
    attemptNumber: true,
    solutionRevealed: true,
    submittedAt: true,
    questionVersion: { select: { questionId: true, answerKey: true, answerPayload: true, explanation: true } },
    learningEvent: { select: { skill: { select: { id: true, skillKey: true, name: true } } } },
} as const;

const optionsSchema = optionPublicSchema.strip().array();

function findAttempt(
    { userId, idempotencyKey }: QuizSubmission,
    db: Pick<typeof prisma, "quizAttempt"> = prisma,
) {
    return db.quizAttempt.findUnique({
        where: { userId_idempotencyKey: { userId, idempotencyKey } },
        select: attemptSelect,
    });
}

type StoredAttempt = NonNullable<Awaited<ReturnType<typeof findAttempt>>>;

function toSubmissionResult(attempt: StoredAttempt): SubmitAttemptResult {
    if (!attempt.learningEvent) {
        throw new Error(`Quiz attempt ${attempt.id} is missing its learning event`);
    }

    const revealed = attempt.solutionRevealed;
    const parsedCorrectAnswer = revealed
        ? correctAnswerSchema.safeParse(attempt.questionVersion.answerPayload)
        : null;
    return {
        attemptId: attempt.id,
        questionId: attempt.questionVersion.questionId,
        questionVersionId: attempt.questionVersionId,
        isCorrect: attempt.isCorrect,
        ...(revealed
            ? {
                correctOptionId: attempt.questionVersion.answerKey,
                ...(parsedCorrectAnswer?.success ? { correctAnswer: parsedCorrectAnswer.data } : {}),
                explanation: attempt.questionVersion.explanation,
            }
            : {
                explanation: null,
            }),
        feedback: attempt.isCorrect
            ? "Bạn đã chọn đúng."
            : revealed
                ? "Bạn chọn chưa đúng. Hãy ôn lại kỹ năng của câu hỏi."
                : "Chưa chính xác. Hãy đọc kỹ gợi ý và thử lại lần 2 nhé.",
        skill: attempt.learningEvent.skill,
        // Giữ phản hồi QUIZ-02 ổn định khi gửi lại. LEARN-01 trả mức hiện tại.
        masteryStatus: "insufficient_data",
        attemptNumber: attempt.attemptNumber,
        solutionRevealed: revealed,
        submittedAt: attempt.submittedAt.toISOString(),
    };
}

function replayAttempt(input: QuizSubmission, attempt: StoredAttempt): QuizSubmissionResult {
    const submissionKey = encodeSubmissionKey(input);
    if (
        attempt.questionVersion.questionId !== input.questionId ||
        attempt.questionVersionId !== input.questionVersionId ||
        attempt.selectedOptionId !== submissionKey
    ) {
        throw new AppError(409, "IDEMPOTENCY_CONFLICT", "Mã lần nộp đã được dùng cho nội dung khác");
    }

    return { status: 200, result: toSubmissionResult(attempt) };
}

function submitInTransaction(input: QuizSubmission, grade: (reference: string) => ShortGradeResult): Promise<QuizSubmissionResult> {
    const submissionKey = encodeSubmissionKey(input);
    const { userId, questionId, questionVersionId, idempotencyKey } = input;

    return prisma.$transaction(async (tx) => {
        // Dùng cùng thứ tự khóa với Review để hai luồng ghi quyết định nhất quán.
        await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
        // Retry đọc lượt nộp cũ kể cả khi mapping hiện hành đã đổi.
        const existing = await findAttempt(input, tx);
        if (existing) {
            return replayAttempt(input, existing);
        }

        const version = await tx.questionVersion.findFirst({
            where: {
                id: questionVersionId,
                question: {
                    id: questionId,
                    status: "active",
                    lesson: { course: { ownerId: userId } },
                },
            },
            select: {
                type: true,
                answerPayload: true,
                options: true,
                answerKey: true,
                question: { select: { lesson: { select: { course: { select: { id: true, status: true } } } } } },
            },
        });

        if (!version) {
            throw new AppError(404, "QUESTION_NOT_FOUND", "Không tìm thấy câu hỏi");
        }

        const { course } = version.question.lesson;
        if (course.status !== "ready") {
            throw new AppError(409, "COURSE_NOT_READY", "Khóa học chưa sẵn sàng");
        }

        const mapping = await getCurrentApprovedMapping(course.id, tx);
        const links = await tx.questionSkill.findMany({
            where: { questionVersionId, mappingVersionId: mapping.id },
            select: { isPrimary: true, skillId: true, skill: { select: { courseId: true } } },
        });
        if (links.length === 0) {
            throw new AppError(409, "QUESTION_VERSION_OUTDATED", "Phiên bản câu hỏi đã đổi. Hãy tải lại câu hỏi");
        }

        const primarySkills = links.filter(({ isPrimary }) => isPrimary);
        if (primarySkills.length !== 1 || links.some(({ skill }) => skill.courseId !== course.id)) {
            throw new Error(`Invalid skill links for question version ${questionVersionId} in mapping ${mapping.id}`);
        }

        let isCorrect: boolean;
        let shortGrade: ShortGradeResult | null = null;
        if (input.selectedOptionId !== undefined) {
            if (version.type !== "single_choice") {
                throw new AppError(422, "QUESTION_TYPE_MISMATCH", "Loại câu trả lời không khớp với câu hỏi");
            }
            const optionIds = new Set(optionsSchema.parse(version.options).map(({ id }) => id));
            if (!optionIds.has(version.answerKey)) {
                throw new Error(`Answer key is missing from the options of question version ${questionVersionId}`);
            }
            if (!optionIds.has(input.selectedOptionId)) {
                throw new AppError(422, "OPTION_NOT_IN_QUESTION", "Lựa chọn không thuộc câu hỏi");
            }
            isCorrect = input.selectedOptionId === version.answerKey;
        } else if (input.answer !== undefined) {
            if (version.type === "short" && input.answer.type === "short") {
                const parsedPayload = correctAnswerSchema.safeParse(version.answerPayload);
                const refText = parsedPayload.success && parsedPayload.data.type === "short"
                    ? parsedPayload.data.text
                    : version.answerKey;
                shortGrade = grade(refText);
                isCorrect = shortGrade.isCorrect;
            } else {
                isCorrect = gradeStructuredAnswer(version.type, version.answerPayload, input.answer);
            }
        } else {
            throw new AppError(400, "INVALID_INPUT", "Thiếu đáp án nộp bài");
        }

        const priorCount = await tx.quizAttempt.count({
            where: { userId, questionVersionId },
        });
        const attemptNumber = priorCount + 1;
        const solutionRevealed =
            input.hintMode === "two_try" ? isCorrect || attemptNumber >= 2 : true;

        const evidence = {
            userId,
            questionVersionId,
            mappingVersionId: mapping.id,
            isCorrect,
            // Tutor chưa phát hành hint cho từng lượt nộp trong giai đoạn này.
            hintsUsed: 0,
        };
        const skillId = primarySkills[0].skillId;
        const attempt = await tx.quizAttempt.create({
            data: {
                ...evidence,
                idempotencyKey,
                selectedOptionId: submissionKey,
                durationMs: input.durationMs ?? null,
                attemptNumber,
                solutionRevealed,
                misconceptionCode: shortGrade?.misconceptionCode ?? null,
                learningEvent: { create: { ...evidence, skillId } },
            },
            select: attemptSelect,
        });

        if (shortGrade) {
            await tx.shortAnswerGrade.create({
                data: {
                    attemptId: attempt.id,
                    grader: shortGrade.grader,
                    calibratedScore: shortGrade.calibratedScore,
                    sensorConfidence: shortGrade.sensorConfidence,
                    contradictionProb: shortGrade.contradictionProb,
                    misconceptionCode: shortGrade.misconceptionCode,
                    escalatedToLlm: shortGrade.escalatedToLlm,
                },
            });
        }

        if (!isCorrect) {
            // Một lỗi mở cho mỗi phiên bản câu hỏi, kể cả khi mapping đổi KC chính.
            const lastWrongAt = attempt.submittedAt;
            const mistake = await tx.learnerMistake.findUnique({
                where: { userId_questionVersionId: { userId, questionVersionId } },
                select: { skillId: true },
            });
            if (mistake && mistake.skillId !== skillId) {
                await tx.reviewCard.updateMany({
                    where: { userId, questionVersionId, skillId: mistake.skillId },
                    data: { skillId },
                });
            }
            await tx.learnerMistake.upsert({
                where: { userId_questionVersionId: { userId, questionVersionId } },
                create: { userId, skillId, questionVersionId, firstAttemptId: attempt.id, lastWrongAt },
                update: {
                    skillId, lastWrongAt, occurrenceCount: { increment: 1 },
                    consecutiveCorrect: 0, status: "open", resolvedAt: null,
                },
            });
            await tx.reviewCard.upsert({
                where: { userId_skillId_questionVersionId: { userId, skillId, questionVersionId } },
                create: { userId, skillId, questionVersionId, dueAt: lastWrongAt },
                update: { dueAt: lastWrongAt, scheduledDays: 0, state: "relearning" },
            });
        }

        await updateLearnerSkillState(tx, userId, skillId);
        await saveNextAction(tx, userId, course.id, mapping.id);
        return { status: 201, result: toSubmissionResult(attempt) };
    }, { isolationLevel: "Serializable" });
}

export async function submitQuizAttempt(input: QuizSubmission): Promise<QuizSubmissionResult> {
    const text = input.answer?.type === "short" ? input.answer.text : undefined;
    return withShortGrading(text, grade => submitWithRetry(input, grade));
}

async function submitWithRetry(input: QuizSubmission, grade: (reference: string) => ShortGradeResult) {
    const maxRetries = 4;
    for (let retries = 0; ; retries++) {
        try {
            return await submitInTransaction(input, grade);
        } catch (error) {
            const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
            if (code === "P2002") {
                // Đọc lượt thắng sau khi giao dịch thua đã rollback.
                const existing = await findAttempt(input);
                if (existing) {
                    return replayAttempt(input, existing);
                }
            } else if (code !== "P2034") {
                throw error;
            }

            // Hai lượt mới cùng ghi trạng thái kỹ năng có thể buộc PostgreSQL hủy một giao dịch.
            if (retries === maxRetries) {
                throw error;
            }
        }
    }
}
