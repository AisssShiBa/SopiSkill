import type { Request, Response } from "express";
import {
    idempotencyKeySchema,
    submitAttemptRequestSchema,
    submitAttemptResponseSchema,
    uuidSchema,
} from "@sopiskill/shared";

import { AppError, formatZodIssues } from "../lib/errors.js";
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

    if (!("selectedOptionId" in body.data)) {
        throw new AppError(
            422,
            "MULTI_TYPE_QUIZ_NOT_IMPLEMENTED",
            "Chấm câu hỏi blank, short và match thuộc task W8-BE-MULTI-GEN",
        );
    }

    const { status, result } = await submitQuizAttempt({
        questionVersionId: body.data.questionVersionId.toLowerCase(),
        selectedOptionId: body.data.selectedOptionId,
        userId: req.auth.userId,
        questionId: questionId.data.toLowerCase(),
        idempotencyKey: idempotencyKey.data.toLowerCase(),
    });
    res.status(status).json(submitAttemptResponseSchema.parse({ data: result }));
}
