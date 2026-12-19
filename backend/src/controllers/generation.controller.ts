import type { NextFunction, Request, Response } from "express";
import {
    courseApprovalResponseSchema,
    generationAcceptedResponseSchema,
    generationJobResponseSchema,
    generationRequestSchema,
    idempotencyKeySchema,
    uuidSchema,
} from "@sopiskill/shared";

import { AppError, formatZodIssues } from "../lib/errors.js";
import {
    approveGeneratedCourse,
    getGenerationJobStatus,
    startCourseGeneration,
} from "../services/generation.service.js";

function requireUserId(req: Request): string {
    const userId = req.auth?.userId;
    if (!userId) {
        throw new AppError(401, "UNAUTHORIZED", "Chưa xác thực người dùng");
    }
    return userId;
}

export async function startGenerationHandler(
    req: Request,
    res: Response,
    next: NextFunction,
): Promise<void> {
    try {
        const userId = requireUserId(req);

        const courseId = uuidSchema.safeParse(req.params.courseId);
        if (!courseId.success) {
            throw new AppError(
                400,
                "INVALID_INPUT",
                "Mã khóa học phải là UUID v4 hợp lệ",
                formatZodIssues(courseId.error.issues),
            );
        }

        const idempotencyKey = idempotencyKeySchema.safeParse(req.header("Idempotency-Key"));
        if (!idempotencyKey.success) {
            throw new AppError(
                400,
                "INVALID_INPUT",
                "Idempotency-Key phải là UUID v4 hợp lệ",
                formatZodIssues(idempotencyKey.error.issues),
            );
        }

        const body = generationRequestSchema.safeParse(req.body);
        if (!body.success) {
            throw new AppError(
                400,
                "INVALID_INPUT",
                "Dữ liệu yêu cầu tạo khóa học không hợp lệ",
                formatZodIssues(body.error.issues),
            );
        }

        const accepted = await startCourseGeneration({
            userId,
            courseId: courseId.data.toLowerCase(),
            idempotencyKey: idempotencyKey.data.toLowerCase(),
            ...body.data,
        });

        res.status(202).json(generationAcceptedResponseSchema.parse({ data: accepted }));
    } catch (error) {
        next(error);
    }
}

export async function getGenerationJobHandler(
    req: Request,
    res: Response,
    next: NextFunction,
): Promise<void> {
    try {
        const userId = requireUserId(req);

        const jobId = uuidSchema.safeParse(req.params.jobId);
        if (!jobId.success) {
            throw new AppError(
                400,
                "INVALID_INPUT",
                "Mã tác vụ phải là UUID v4 hợp lệ",
                formatZodIssues(jobId.error.issues),
            );
        }

        const job = await getGenerationJobStatus(userId, jobId.data.toLowerCase());
        res.status(200).json(generationJobResponseSchema.parse({ data: job }));
    } catch (error) {
        next(error);
    }
}

export async function approveCourseHandler(
    req: Request,
    res: Response,
    next: NextFunction,
): Promise<void> {
    try {
        const userId = requireUserId(req);

        const courseId = uuidSchema.safeParse(req.params.courseId);
        if (!courseId.success) {
            throw new AppError(
                400,
                "INVALID_INPUT",
                "Mã khóa học phải là UUID v4 hợp lệ",
                formatZodIssues(courseId.error.issues),
            );
        }

        const result = await approveGeneratedCourse(userId, courseId.data.toLowerCase());
        res.status(200).json(courseApprovalResponseSchema.parse({ data: result }));
    } catch (error) {
        next(error);
    }
}

