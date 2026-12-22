import { Router } from "express";
import {
    createTutorSessionRequestSchema,
    sendTutorMessageRequestSchema,
    uuidSchema,
} from "@sopiskill/shared";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { AppError } from "../lib/errors.js";
import {
    createOrGetTutorSession,
    getTutorSessionDetail,
    sendTutorMessage,
} from "../services/tutor.service.js";
import { runIdempotentOperation } from "../services/idempotency.service.js";

export const tutorRouter = Router();

tutorRouter.post(
    "/courses/:courseId/tutor-sessions",
    requireAuth,
    async (req, res, next) => {
        try {
            const courseIdParsed = uuidSchema.safeParse(req.params.courseId);
            if (!courseIdParsed.success) {
                throw new AppError(400, "INVALID_INPUT", "Invalid courseId");
            }

            const bodyParsed = createTutorSessionRequestSchema.safeParse(req.body ?? {});
            if (!bodyParsed.success) {
                throw new AppError(400, "INVALID_INPUT", "Invalid request body");
            }

            const { session, created } = await createOrGetTutorSession({
                userId: req.auth!.userId,
                courseId: courseIdParsed.data,
                lessonId: bodyParsed.data.lessonId,
            });

            res.status(created ? 201 : 200).json({ data: session });
        } catch (err) {
            next(err);
        }
    },
);

tutorRouter.get(
    "/tutor-sessions/:sessionId",
    requireAuth,
    async (req, res, next) => {
        try {
            const sessionIdParsed = uuidSchema.safeParse(req.params.sessionId);
            if (!sessionIdParsed.success) {
                throw new AppError(400, "INVALID_INPUT", "Invalid sessionId");
            }

            const detail = await getTutorSessionDetail({
                userId: req.auth!.userId,
                sessionId: sessionIdParsed.data,
            });

            res.status(200).json({ data: detail });
        } catch (err) {
            next(err);
        }
    },
);

tutorRouter.post(
    "/tutor-sessions/:sessionId/messages",
    requireAuth,
    async (req, res, next) => {
        try {
            const sessionIdParsed = uuidSchema.safeParse(req.params.sessionId);
            if (!sessionIdParsed.success) {
                throw new AppError(400, "INVALID_INPUT", "Invalid sessionId");
            }

            const idempotencyKeyParsed = uuidSchema.safeParse(
                req.header("Idempotency-Key"),
            );
            if (!idempotencyKeyParsed.success) {
                throw new AppError(400, "INVALID_INPUT", "Invalid Idempotency-Key header");
            }

            const bodyParsed = sendTutorMessageRequestSchema.safeParse(req.body);
            if (!bodyParsed.success) {
                throw new AppError(400, "INVALID_INPUT", "Invalid message payload");
            }

            const { statusCode, body } = await runIdempotentOperation({
                userId: req.auth!.userId,
                scope: "TUTOR_MESSAGE",
                key: idempotencyKeyParsed.data,
                payload: {
                    sessionId: sessionIdParsed.data,
                    content: bodyParsed.data.content,
                    lessonId: bodyParsed.data.lessonId ?? null,
                    questionVersionId: bodyParsed.data.questionVersionId ?? null,
                },
                execute: async () => {
                    const result = await sendTutorMessage({
                        userId: req.auth!.userId,
                        sessionId: sessionIdParsed.data,
                        idempotencyKey: idempotencyKeyParsed.data,
                        content: bodyParsed.data.content,
                        lessonId: bodyParsed.data.lessonId,
                        questionVersionId: bodyParsed.data.questionVersionId,
                    });
                    return { statusCode: 200, body: { data: result } };
                },
            });

            res.status(statusCode).json(body);
        } catch (err) {
            next(err);
        }
    },
);
