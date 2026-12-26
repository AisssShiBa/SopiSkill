import { createHash, randomUUID } from "node:crypto";
import { Router } from "express";
import {
    idempotencyKeySchema,
    sourceDetailResponseSchema,
    sourceIngestResponseSchema,
    sourceListResponseSchema,
    sourceUploadRequestSchema,
    sourceUploadResponseSchema,
    uuidSchema,
} from "@sopiskill/shared";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { AppError, formatZodIssues } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";
import { runIdempotentOperation } from "../services/idempotency.service.js";

export const sourcesRouter = Router();

function toSourceDto(s: {
    id: string;
    title: string;
    sourceType: string;
    status: string;
    byteSize: number;
    isPublic: boolean;
    briefJson: unknown;
    createdAt: Date;
}) {
    return {
        id: s.id,
        title: s.title,
        sourceType: s.sourceType,
        status: s.status,
        byteSize: s.byteSize,
        isPublic: s.isPublic,
        briefJson: (s.briefJson ?? null) as {
            summary: string;
            sections: Array<{ anchor: string; title: string; pageStart?: number | null; pageEnd?: number | null }>;
        } | null,
        createdAt: s.createdAt.toISOString(),
    };
}

sourcesRouter.post("/sources/upload", requireAuth, async (req, res, next) => {
    try {
        const parsed = sourceUploadRequestSchema.safeParse(req.body);
        if (!parsed.success) {
            throw new AppError(400, "INVALID_INPUT", "Invalid source upload payload", formatZodIssues(parsed.error.issues));
        }

        const userId = req.auth!.userId;
        const sourceId = randomUUID();
        const objectKey = `sources/${userId}/${sourceId}.${parsed.data.sourceType}`;
        const minioBase = process.env.MINIO_PUBLIC_URL?.trim().replace(/\/+$/, "");
        const origin = typeof req.headers.origin === "string" ? req.headers.origin.replace(/\/+$/, "") : "http://127.0.0.1:4000";
        const uploadUrl = minioBase
            ? `${minioBase}/sopiskill/${objectKey}`
            : `${origin}/api/v1/sources/${sourceId}/content`;

        await prisma.source.create({
            data: {
                id: sourceId,
                ownerId: userId,
                title: parsed.data.title,
                sourceType: parsed.data.sourceType,
                objectKey,
                sha256: createHash("sha256").update(objectKey).digest("hex"),
                byteSize: parsed.data.byteSize,
                status: "uploaded",
                isPublic: false,
            },
        });

        res.status(201).json(
            sourceUploadResponseSchema.parse({
                data: {
                    sourceId,
                    uploadUrl,
                    objectKey,
                },
            }),
        );
    } catch (err) {
        next(err);
    }
});

sourcesRouter.put("/sources/:sourceId/content", async (req, res, next) => {
    try {
        const sourceIdParsed = uuidSchema.safeParse(req.params.sourceId);
        if (!sourceIdParsed.success) {
            throw new AppError(400, "INVALID_INPUT", "Invalid sourceId");
        }
        res.status(200).json({ ok: true });
    } catch (err) {
        next(err);
    }
});

sourcesRouter.post("/sources/:sourceId/ingest", requireAuth, async (req, res, next) => {
    try {
        const sourceIdParsed = uuidSchema.safeParse(req.params.sourceId);
        if (!sourceIdParsed.success) {
            throw new AppError(400, "INVALID_INPUT", "Invalid sourceId");
        }
        const idemParsed = idempotencyKeySchema.safeParse(req.header("Idempotency-Key"));
        if (!idemParsed.success) {
            throw new AppError(400, "INVALID_INPUT", "Invalid Idempotency-Key header");
        }

        const userId = req.auth!.userId;
        const sourceId = sourceIdParsed.data.toLowerCase();

        const { statusCode, body } = await runIdempotentOperation({
            userId,
            scope: "SOURCE_INGEST",
            key: idemParsed.data.toLowerCase(),
            payload: { sourceId },
            execute: async () => {
                const source = await prisma.source.findFirst({
                    where: { id: sourceId, ownerId: userId },
                });
                if (!source) {
                    throw new AppError(404, "SOURCE_NOT_FOUND", "Không tìm thấy tài liệu");
                }

                const briefJson = source.briefJson ?? {
                    summary: `Tóm tắt tài liệu "${source.title}".`,
                    sections: [
                        { anchor: "sec-1", title: "Phần 1: Tổng quan", pageStart: 1, pageEnd: 3 },
                    ],
                };

                await prisma.source.update({
                    where: { id: source.id },
                    data: {
                        status: "ready",
                        briefJson,
                    },
                });

                return {
                    statusCode: 202,
                    body: sourceIngestResponseSchema.parse({
                        data: {
                            sourceId: source.id,
                            status: "ready",
                        },
                    }),
                };
            },
        });

        res.status(statusCode).json(body);
    } catch (err) {
        next(err);
    }
});

sourcesRouter.get("/sources/discover", requireAuth, async (_req, res, next) => {
    try {
        const items = await prisma.source.findMany({
            where: { isPublic: true },
            orderBy: { createdAt: "desc" },
            take: 20,
        });
        res.status(200).json(
            sourceListResponseSchema.parse({
                data: items.map(toSourceDto),
                meta: { page: 1, limit: 20, total: items.length, totalPages: items.length > 0 ? 1 : 0 },
            }),
        );
    } catch (err) {
        next(err);
    }
});

sourcesRouter.get("/sources", requireAuth, async (req, res, next) => {
    try {
        const userId = req.auth!.userId;
        const items = await prisma.source.findMany({
            where: { ownerId: userId },
            orderBy: { createdAt: "desc" },
            take: 20,
        });
        res.status(200).json(
            sourceListResponseSchema.parse({
                data: items.map(toSourceDto),
                meta: { page: 1, limit: 20, total: items.length, totalPages: items.length > 0 ? 1 : 0 },
            }),
        );
    } catch (err) {
        next(err);
    }
});

sourcesRouter.get("/sources/:sourceId", requireAuth, async (req, res, next) => {
    try {
        const sourceIdParsed = uuidSchema.safeParse(req.params.sourceId);
        if (!sourceIdParsed.success) {
            throw new AppError(400, "INVALID_INPUT", "Invalid sourceId");
        }
        const userId = req.auth!.userId;
        const source = await prisma.source.findFirst({
            where: {
                id: sourceIdParsed.data,
                OR: [{ ownerId: userId }, { isPublic: true }],
            },
        });
        if (!source) {
            throw new AppError(404, "SOURCE_NOT_FOUND", "Không tìm thấy tài liệu");
        }
        res.status(200).json(sourceDetailResponseSchema.parse({ data: toSourceDto(source) }));
    } catch (err) {
        next(err);
    }
});

sourcesRouter.get("/library/figures/:sourceId/:figureId", requireAuth, async (req, res, next) => {
    try {
        const sourceIdParsed = uuidSchema.safeParse(req.params.sourceId);
        if (!sourceIdParsed.success) {
            throw new AppError(400, "INVALID_INPUT", "Invalid sourceId");
        }
        const userId = req.auth!.userId;
        const figure = await prisma.sourceFigure.findFirst({
            where: {
                sourceId: sourceIdParsed.data,
                figureKey: String(req.params.figureId),
                source: { OR: [{ ownerId: userId }, { isPublic: true }] },
            },
        });
        if (!figure) {
            throw new AppError(404, "SOURCE_NOT_FOUND", "Không tìm thấy hình minh họa");
        }
        // 1x1 transparent WebP placeholder when MinIO is offline in 0đ mode
        const tinyWebp = Buffer.from(
            "UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA=",
            "base64",
        );
        res.setHeader("Content-Type", "image/webp");
        res.status(200).send(tinyWebp);
    } catch (err) {
        next(err);
    }
});
