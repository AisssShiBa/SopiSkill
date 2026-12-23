import type { Request, Response } from "express";
import {
    idempotencyKeySchema,
    submitAttemptRequestSchema,
    submitAttemptResponseSchema,
    uuidSchema,
} from "@sopiskill/shared";

import { AppError, formatZodIssues } from "../lib/errors.js";
import { runIdempotentOperation } from "../services/idempotency.service.js";
import { submitQuizAttempt } from "../services/quiz-attempt.service.js";

export async function submitQuizAttemptHandler(req: Request, res: Response): Promise<void> {
    if (!req.auth) {
        throw new AppError(401, "UNAUTHORIZED", "Chưa xác thực người dùng");
    }

    const questionId = uuidSchema.safeParse(req.params.questionId);
    if (!questionId.success) {
        throw new AppError(400, "INVALID_INPUT", "Mã câu hỏi phải là UUID v4 hợp lệ");
    }

    const idempotencyKey = idempotencyKeySchema.safeParse(req.header("Idempotency-Key"));
    if (!idempotencyKey.success) {
        throw new AppError(400, "INVALID_INPUT", "Idempotency-Key phải là UUID v4 hợp lệ");
    }

    const body = submitAttemptRequestSchema.safeParse(req.body);
    if (!body.success) {
        throw new AppError(
            400,
            "INVALID_INPUT",
            "Dữ liệu nộp bài không hợp lệ",
            formatZodIssues(body.error.issues),
        );
    }

    const { statusCode, body: responseBody } = await runIdempotentOperation({
        userId: req.auth.userId,
        scope: "QUIZ_ATTEMPT",
        key: idempotencyKey.data.toLowerCase(),
        replayStatusCode: 200,
        payload: {
            questionId: questionId.data.toLowerCase(),
            questionVersionId: body.data.questionVersionId.toLowerCase(),
            ...("selectedOptionId" in body.data
                ? { selectedOptionId: body.data.selectedOptionId }
                : { answer: body.data.answer }),
        },
        execute: async () => {
            const { status, result } = await submitQuizAttempt({
                questionVersionId: body.data.questionVersionId.toLowerCase(),
                ...("selectedOptionId" in body.data
                    ? { selectedOptionId: body.data.selectedOptionId }
                    : { answer: body.data.answer }),
                durationMs: body.data.durationMs,
                hintMode: body.data.hintMode,
                userId: req.auth!.userId,
                questionId: questionId.data.toLowerCase(),
                idempotencyKey: idempotencyKey.data.toLowerCase(),
            });
            return {
                statusCode: status,
                body: submitAttemptResponseSchema.parse({ data: result }),
            };
        },
    });
    res.status(statusCode).json(responseBody);
}
