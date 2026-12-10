import type { Request, Response } from "express";
import { learnerStateResponseSchema, nextActionResponseSchema, uuidSchema } from "@sopiskill/shared";

import { AppError, formatZodIssues } from "../lib/errors.js";
import { getCourseLearnerState } from "../services/learner-state.service.js";
import { getNextAction } from "../services/next-action.service.js";

function getLearnerCourseParams(req: Request) {
    if (!req.auth) {
        throw new AppError(401, "UNAUTHORIZED", "Chưa xác thực người dùng");
    }

    const courseId = uuidSchema.safeParse(req.params.courseId);
    if (!courseId.success) {
        throw new AppError(
            400,
            "INVALID_INPUT",
            "Mã khóa học phải là UUID v4 hợp lệ",
            formatZodIssues(courseId.error.issues),
        );
    }

    return { userId: req.auth.userId, courseId: courseId.data };
}

export async function getCourseLearnerStateHandler(req: Request, res: Response): Promise<void> {
    const { userId, courseId } = getLearnerCourseParams(req);
    const data = await getCourseLearnerState(userId, courseId);
    res.status(200).json(learnerStateResponseSchema.parse({ data }));
}

export async function getNextActionHandler(req: Request, res: Response): Promise<void> {
    const { userId, courseId } = getLearnerCourseParams(req);
    const data = await getNextAction(userId, courseId);
    res.status(200).json(nextActionResponseSchema.parse({ data }));
}
