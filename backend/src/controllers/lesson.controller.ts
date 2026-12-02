import type { NextFunction, Request, Response } from "express";
import {
    lessonDetailResponseSchema,
    lessonListResponseSchema,
    uuidSchema,
} from "@sopiskill/shared";

import { AppError, formatZodIssues } from "../lib/errors.js";
import {
    getLessonDetailByOwner,
    listLessonsByCourseOwner,
} from "../services/lesson.service.js";

function requireUserId(req: Request): string {
    const userId = req.auth?.userId;
    if (!userId) {
        throw new AppError(401, "UNAUTHORIZED", "Chưa xác thực người dùng");
    }
    return userId;
}

export async function listCourseLessonsHandler(
    req: Request,
    res: Response,
    next: NextFunction,
): Promise<void> {
    try {
        const ownerId = requireUserId(req);
        const parsedCourseId = uuidSchema.safeParse(req.params.courseId);
        if (!parsedCourseId.success) {
            throw new AppError(
                400,
                "INVALID_INPUT",
                "Mã khóa học phải là UUID v4 hợp lệ",
                formatZodIssues(parsedCourseId.error.issues),
            );
        }

        const lessons = await listLessonsByCourseOwner(ownerId, parsedCourseId.data);
        const response = lessonListResponseSchema.parse({ data: lessons });
        res.status(200).json(response);
    } catch (error) {
        next(error);
    }
}

export async function getLessonDetailHandler(
    req: Request,
    res: Response,
    next: NextFunction,
): Promise<void> {
    try {
        const ownerId = requireUserId(req);
        const parsedLessonId = uuidSchema.safeParse(req.params.lessonId);
        if (!parsedLessonId.success) {
            throw new AppError(
                400,
                "INVALID_INPUT",
                "Mã bài học phải là UUID v4 hợp lệ",
                formatZodIssues(parsedLessonId.error.issues),
            );
        }

        const lesson = await getLessonDetailByOwner(ownerId, parsedLessonId.data);
        const response = lessonDetailResponseSchema.parse({ data: lesson });
        res.status(200).json(response);
    } catch (error) {
        next(error);
    }
}
