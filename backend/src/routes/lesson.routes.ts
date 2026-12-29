import { Router } from "express";
import { generateReelRequestSchema, reelAudioParamsSchema, uuidSchema } from "@sopiskill/shared";

import { getLessonDetailHandler } from "../controllers/lesson.controller.js";
import { AppError } from "../lib/errors.js";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { runIdempotentOperation } from "../services/idempotency.service.js";
import { generateLessonReel, getLessonReel, getLessonReelAudio } from "../services/reel.service.js";

export const lessonRouter = Router();

// COURSE-05: GET /api/v1/lessons/:lessonId
lessonRouter.get("/:lessonId", requireAuth, getLessonDetailHandler);

lessonRouter.post("/:lessonId/reel", requireAuth, async (req, res, next) => {
    try {
        const parsedId = uuidSchema.safeParse(req.params.lessonId);
        if (!parsedId.success) {
            throw new AppError(400, "INVALID_INPUT", "Invalid lessonId");
        }
        const keyParsed = uuidSchema.safeParse(req.header("Idempotency-Key"));
        if (!keyParsed.success) {
            throw new AppError(400, "INVALID_INPUT", "Idempotency-Key header must be a valid UUID v4");
        }
        const body = generateReelRequestSchema.safeParse(req.body ?? {});
        if (!body.success) {
            throw new AppError(400, "INVALID_INPUT", "Invalid reel generation request");
        }
        const userId = req.auth!.userId;
        const result = await runIdempotentOperation({
            userId,
            scope: `lesson.reel:${parsedId.data}`,
            key: keyParsed.data,
            payload: body.data,
            execute: async () => ({
                statusCode: 202,
                body: await generateLessonReel(userId, parsedId.data, body.data.language ?? "vi"),
            }),
        });
        res.status(result.statusCode).json(result.body);
    } catch (err) {
        next(err);
    }
});

lessonRouter.get("/:lessonId/reel", requireAuth, async (req, res, next) => {
    try {
        const parsedId = uuidSchema.safeParse(req.params.lessonId);
        if (!parsedId.success) {
            throw new AppError(400, "INVALID_INPUT", "Invalid lessonId");
        }
        res.json(await getLessonReel(req.auth!.userId, parsedId.data));
    } catch (err) {
        next(err);
    }
});

lessonRouter.get("/:lessonId/reel/audio/:clipId", requireAuth, async (req, res, next) => {
    try {
        const parsed = reelAudioParamsSchema.safeParse(req.params);
        if (!parsed.success) {
            throw new AppError(400, "INVALID_INPUT", "Invalid reel audio params");
        }
        const { contentType, buffer } = await getLessonReelAudio(
            req.auth!.userId,
            parsed.data.lessonId,
            parsed.data.clipId,
        );
        const total = buffer.length;
        const rangeHeader = req.headers.range;
        res.setHeader("Accept-Ranges", "bytes");
        res.setHeader("Content-Type", contentType);

        if (!rangeHeader) {
            res.setHeader("Content-Length", String(total));
            res.status(200).send(buffer);
            return;
        }
        const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
        if (!match) {
            res.setHeader("Content-Range", `bytes */${total}`);
            res.status(416).end();
            return;
        }
        const start = match[1] ? Number(match[1]) : 0;
        const end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
        if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= total) {
            res.setHeader("Content-Range", `bytes */${total}`);
            res.status(416).end();
            return;
        }
        const chunk = buffer.subarray(start, end + 1);
        res.setHeader("Content-Range", `bytes ${start}-${end}/${total}`);
        res.setHeader("Content-Length", String(chunk.length));
        res.status(206).send(chunk);
    } catch (err) {
        next(err);
    }
});
