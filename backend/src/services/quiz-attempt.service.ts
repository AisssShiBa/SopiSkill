import { optionPublicSchema, type SubmitAttemptRequest, type SubmitAttemptResult } from "@sopiskill/shared";

import { AppError } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";
import { getCurrentApprovedMapping } from "./skill-mapping.service.js";

interface QuizSubmission extends SubmitAttemptRequest {
    userId: string;
    questionId: string;
    idempotencyKey: string;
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
    submittedAt: true,
    questionVersion: { select: { questionId: true } },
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

    return {
        attemptId: attempt.id,
        questionId: attempt.questionVersion.questionId,
        questionVersionId: attempt.questionVersionId,
        isCorrect: attempt.isCorrect,
        feedback: attempt.isCorrect
            ? "Bạn đã chọn đúng."
            : "Bạn chọn chưa đúng. Hãy ôn lại kỹ năng của câu hỏi.",
        skill: attempt.learningEvent.skill,
        // Tuần 2 thu thập bằng chứng. LEARN-01 sẽ tính mastery ở tuần 3.
        masteryStatus: "insufficient_data",
        submittedAt: attempt.submittedAt.toISOString(),
    };
}

function replayAttempt(input: QuizSubmission, attempt: StoredAttempt): QuizSubmissionResult {
    if (
        attempt.questionVersion.questionId !== input.questionId ||
        attempt.questionVersionId !== input.questionVersionId ||
        attempt.selectedOptionId !== input.selectedOptionId
    ) {
        throw new AppError(409, "IDEMPOTENCY_CONFLICT", "Mã lần nộp đã được dùng cho nội dung khác");
    }

    return { status: 200, result: toSubmissionResult(attempt) };
}

export async function submitQuizAttempt(input: QuizSubmission): Promise<QuizSubmissionResult> {
    const { userId, questionId, questionVersionId, idempotencyKey, selectedOptionId } = input;

    try {
        return await prisma.$transaction(async (tx) => {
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

            const optionIds = new Set(optionsSchema.parse(version.options).map(({ id }) => id));
            if (!optionIds.has(version.answerKey)) {
                throw new Error(`Answer key is missing from the options of question version ${questionVersionId}`);
            }
            if (!optionIds.has(selectedOptionId)) {
                throw new AppError(422, "OPTION_NOT_IN_QUESTION", "Lựa chọn không thuộc câu hỏi");
            }

            const evidence = {
                userId,
                questionVersionId,
                mappingVersionId: mapping.id,
                isCorrect: selectedOptionId === version.answerKey,
                // Tutor chưa phát hành hint cho từng lượt nộp trong giai đoạn này.
                hintsUsed: 0,
            };
            const attempt = await tx.quizAttempt.create({
                data: {
                    ...evidence,
                    idempotencyKey,
                    selectedOptionId,
                    learningEvent: { create: { ...evidence, skillId: primarySkills[0].skillId } },
                },
                select: attemptSelect,
            });

            return { status: 201, result: toSubmissionResult(attempt) };
        }, { isolationLevel: "RepeatableRead" });
    } catch (error) {
        if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
            // Giao dịch thua ở unique key phải kết thúc trước khi đọc lượt đã commit.
            const existing = await findAttempt(input);
            if (existing) {
                return replayAttempt(input, existing);
            }
        }
        throw error;
    }
}
