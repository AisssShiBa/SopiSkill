import type { Request, Response } from "express";
import { lessonResultsResponseSchema, questionListResponseSchema, uuidSchema } from "@sopiskill/shared";

import { AppError, formatZodIssues } from "../lib/errors.js";
import { getLessonResults, listLessonQuestions } from "../services/lesson-question.service.js";

function readLessonRequest(req: Request) {
    if (!req.auth) {
        throw new AppError(401, "UNAUTHORIZED", "Chưa xác thực người dùng");
    }

    const lessonId = uuidSchema.safeParse(req.params.lessonId);
    if (!lessonId.success) {
        throw new AppError(
            400,
            "INVALID_INPUT",
            "Mã bài học phải là UUID v4 hợp lệ",
            formatZodIssues(lessonId.error.issues),
        );
    }

    return { ownerId: req.auth.userId, lessonId: lessonId.data };
}

export async function lessonResultsHandler(req: Request, res: Response): Promise<void> {
    const { ownerId, lessonId } = readLessonRequest(req);
    const data = await getLessonResults(ownerId, lessonId);
    res.json(lessonResultsResponseSchema.parse({ data }));
}

export async function listLessonQuestionsHandler(req: Request, res: Response): Promise<void> {
    const { ownerId, lessonId } = readLessonRequest(req);
    const questions = await listLessonQuestions(ownerId, lessonId);
    res.status(200).json(questionListResponseSchema.parse({ data: questions }));
}
