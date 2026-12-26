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
const stoppedSessions = new Set<string>();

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

tutorRouter.post(
    "/tutor-sessions/:sessionId/messages/stream",
    requireAuth,
    async (req, res, next) => {
        try {
            const sessionIdParsed = uuidSchema.safeParse(req.params.sessionId);
            if (!sessionIdParsed.success) {
                throw new AppError(400, "INVALID_INPUT", "Invalid sessionId");
            }
            const idempotencyKeyParsed = uuidSchema.safeParse(req.header("Idempotency-Key"));
            if (!idempotencyKeyParsed.success) {
                throw new AppError(400, "INVALID_INPUT", "Invalid Idempotency-Key header");
            }
            const bodyParsed = sendTutorMessageRequestSchema.safeParse(req.body);
            if (!bodyParsed.success) {
                throw new AppError(400, "INVALID_INPUT", "Invalid message payload");
            }

            const sessionId = sessionIdParsed.data;
            stoppedSessions.delete(sessionId);

            const { body } = await runIdempotentOperation({
                userId: req.auth!.userId,
                scope: "TUTOR_MESSAGE_STREAM",
                key: idempotencyKeyParsed.data,
                payload: {
                    sessionId,
                    content: bodyParsed.data.content,
                    lessonId: bodyParsed.data.lessonId ?? null,
                    questionVersionId: bodyParsed.data.questionVersionId ?? null,
                },
                execute: async () => {
                    const result = await sendTutorMessage({
                        userId: req.auth!.userId,
                        sessionId,
                        idempotencyKey: idempotencyKeyParsed.data,
                        content: bodyParsed.data.content,
                        lessonId: bodyParsed.data.lessonId,
                        questionVersionId: bodyParsed.data.questionVersionId,
                    });
                    return { statusCode: 200, body: { data: result } };
                },
            });

            const assistantMessage = body.data.assistantMessage;
            res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
            res.setHeader("Cache-Control", "no-cache, no-transform");
            res.setHeader("Connection", "keep-alive");

            let eventId = 1;
            const writeEvent = (payload: Record<string, unknown>) => {
                res.write(`id: ${eventId}\ndata: ${JSON.stringify({ id: eventId, ...payload })}\n\n`);
                eventId += 1;
            };

            writeEvent({ type: "meta", kind: assistantMessage.kind });
            if (!stoppedSessions.has(sessionId)) {
                const words = assistantMessage.content.split(/(\s+)/);
                for (const chunk of words) {
                    if (stoppedSessions.has(sessionId)) break;
                    if (chunk.length > 0) {
                        writeEvent({ type: "delta", delta: chunk });
                    }
                }
            }
            writeEvent({ type: "done", message: assistantMessage });
            res.end();
        } catch (err) {
            next(err);
        }
    },
);

tutorRouter.post(
    "/tutor-sessions/:sessionId/stop",
    requireAuth,
    async (req, res, next) => {
        try {
            const sessionIdParsed = uuidSchema.safeParse(req.params.sessionId);
            if (!sessionIdParsed.success) {
                throw new AppError(400, "INVALID_INPUT", "Invalid sessionId");
            }
            stoppedSessions.add(sessionIdParsed.data);
            res.status(204).send();
        } catch (err) {
            next(err);
        }
    },
);
