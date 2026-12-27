import { createHash, createHmac, randomUUID } from "node:crypto";
import express, { Router } from "express";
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
const uploadedBuffers = new Map<string, Buffer>();

async function extractViaAiService(filename: string, raw: Buffer): Promise<string | null> {
    const baseUrl = (process.env.AI_SERVICE_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");
    const secret = process.env.AI_SERVICE_HMAC_SECRET || "sopiskill-internal-dev-secret";
    const bodyStr = JSON.stringify({
        filename,
        content_base64: raw.toString("base64"),
    });
    const timestamp = String(Math.floor(Date.now() / 1000));
    const bodySha = createHash("sha256").update(bodyStr).digest("hex");
    const signature = createHmac("sha256", secret)
        .update(`${timestamp}\nPOST\n/extract\n${bodySha}`)
        .digest("hex");

    try {
        const res = await fetch(`${baseUrl}/extract`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "X-Internal-Timestamp": timestamp,
                "X-Internal-Signature": signature,
            },
            body: bodyStr,
            signal: AbortSignal.timeout(15_000),
        });
        if (!res.ok) return null;
        const data = (await res.json()) as { text?: string };
        return typeof data.text === "string" && data.text.trim().length > 0 ? data.text.trim() : null;
    } catch {
        return null;
    }
}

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
        console.error("[sources/ingest] error:", err);
        next(err);
    }
});

sourcesRouter.put(
    "/sources/:sourceId/content",
    express.raw({ type: "*/*", limit: "26mb" }),
    async (req, res, next) => {
    try {
        const sourceIdParsed = uuidSchema.safeParse(req.params.sourceId);
        if (!sourceIdParsed.success) {
            throw new AppError(400, "INVALID_INPUT", "Invalid sourceId");
        }
        if (Buffer.isBuffer(req.body)) {
            uploadedBuffers.set(sourceIdParsed.data.toLowerCase(), req.body);
        }
        res.status(200).json({ ok: true });
    } catch (err) {
        console.error("[sources/ingest] error:", err);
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

                const rawBuf = uploadedBuffers.get(source.id);
                const extractedText = rawBuf
                    ? await extractViaAiService(`${source.title}.${source.sourceType}`, rawBuf)
                    : null;

                let briefJson = source.briefJson;
                if (extractedText) {
                    // 1. Ưu tiên tách theo tiêu đề Chương / Chapter / Phần / Bài hoặc Markdown/số mục
                    let chunks = extractedText
                        .split(/(?=(?:^|\n)\s*(?:Chương|Chapter|Phần|Bài|CHƯƠNG|CHAPTER)\s+\d+[^\n]*)/)
                        .map((s) => s.trim())
                        .filter((s) => s.length > 0);

                    if (chunks.length <= 1) {
                        chunks = extractedText
                            .split(/(?=(?:^|\n)\s*(?:#{1,3}\s+\S|[IVXLCDM]+\.\s+\S|\d+\.\d*\s+[A-ZÀ-Ỹ]))/)
                            .map((s) => s.trim())
                            .filter((s) => s.length > 0);
                    }

                    // 2. Semantic fallback: gộp theo ranh giới đoạn văn (\n\n) tối đa ~1500 ký tự, chỉ cắt theo câu nếu 1 đoạn quá dài
                    if (chunks.length <= 1 && extractedText.length > 1500) {
                        const paragraphs = extractedText.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
                        chunks = [];
                        let current = "";
                        for (const para of paragraphs) {
                            if (current && current.length + para.length + 2 > 1500) {
                                chunks.push(current);
                                current = "";
                            }
                            if (para.length > 1500) {
                                if (current) {
                                    chunks.push(current);
                                    current = "";
                                }
                                let cursor = 0;
                                while (cursor < para.length) {
                                    let end = Math.min(cursor + 1500, para.length);
                                    if (end < para.length) {
                                        const dot = para.lastIndexOf(". ", end);
                                        if (dot > cursor + 600) end = dot + 1;
                                    }
                                    chunks.push(para.slice(cursor, end).trim());
                                    cursor = end;
                                }
                            } else {
                                current = current ? `${current}\n\n${para}` : para;
                            }
                        }
                        if (current) chunks.push(current);
                    }

                    await prisma.sourceChunk.deleteMany({ where: { sourceId: source.id } });
                    for (let idx = 0; idx < chunks.length; idx++) {
                        await prisma.$executeRaw`
                            INSERT INTO "source_chunks" ("id", "source_id", "chunk_index", "section_anchor", "content")
                            VALUES (${randomUUID()}::uuid, ${source.id}::uuid, ${idx}, ${`sec-${idx + 1}`}, ${chunks[idx].replace(/\u0000/g, "")})
                        `;
                    }
                    briefJson = {
                        summary: extractedText.replace(/\u0000/g, "").slice(0, 300),
                        sections: chunks.slice(0, 20).map((c, idx) => {
                            const cleanChunk = c.replace(/\u0000/g, "");
                            const firstLine = cleanChunk.split(/\r?\n/)[0]?.trim() || cleanChunk.slice(0, 70);
                            return {
                                anchor: `sec-${idx + 1}`,
                                title: firstLine.slice(0, 100),
                                pageStart: idx + 1,
                                pageEnd: idx + 1,
                            };
                        }),
                    };
                } else if (!briefJson) {
                    briefJson = {
                        summary: `Tóm tắt tài liệu "${source.title}".`,
                        sections: [
                            { anchor: "sec-1", title: "Phần 1: Tổng quan", pageStart: 1, pageEnd: 3 },
                        ],
                    };
                }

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
        console.error("[sources/ingest] error:", err);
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
        console.error("[sources/ingest] error:", err);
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
        console.error("[sources/ingest] error:", err);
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
        console.error("[sources/ingest] error:", err);
        next(err);
    }
});

sourcesRouter.delete("/sources/:sourceId", requireAuth, async (req, res, next) => {
    try {
        const sourceIdParsed = uuidSchema.safeParse(req.params.sourceId);
        if (!sourceIdParsed.success) {
            throw new AppError(400, "INVALID_INPUT", "Invalid sourceId");
        }
        const userId = req.auth!.userId;
        const source = await prisma.source.findFirst({
            where: { id: sourceIdParsed.data, ownerId: userId },
            select: { id: true },
        });
        if (!source) {
            throw new AppError(404, "SOURCE_NOT_FOUND", "Không tìm thấy tài liệu");
        }
        await prisma.$transaction(async (tx) => {
            await tx.lessonCitation.deleteMany({ where: { sourceId: source.id } });
            await tx.courseSource.deleteMany({ where: { sourceId: source.id } });
            await tx.sourceFigure.deleteMany({ where: { sourceId: source.id } });
            await tx.sourceChunk.deleteMany({ where: { sourceId: source.id } });
            await tx.source.delete({ where: { id: source.id } });
        });
        res.status(204).send();
    } catch (err) {
        console.error("[sources/ingest] error:", err);
        next(err);
    }
});

sourcesRouter.post("/sources/:sourceId/interview-questions", requireAuth, async (req, res, next) => {
    try {
        const sourceIdParsed = uuidSchema.safeParse(req.params.sourceId);
        if (!sourceIdParsed.success) {
            throw new AppError(400, "INVALID_INPUT", "Invalid sourceId");
        }
        const userId = req.auth!.userId;
        const source = await prisma.source.findFirst({
            where: { id: sourceIdParsed.data, OR: [{ ownerId: userId }, { isPublic: true }] },
            select: { id: true, title: true },
        });
        if (!source) {
            throw new AppError(404, "SOURCE_NOT_FOUND", "Không tìm thấy tài liệu");
        }
        const anchors = Array.isArray((req.body as { sectionAnchors?: unknown })?.sectionAnchors)
            ? ((req.body as { sectionAnchors: unknown[] }).sectionAnchors.filter((a): a is string => typeof a === "string"))
            : [];
        const chunks = anchors.length > 0
            ? await prisma.$queryRaw<Array<{ content: string }>>`
                SELECT "content" FROM "source_chunks"
                WHERE "source_id" = ${source.id}::uuid AND "section_anchor" = ANY(${anchors}::text[])
                ORDER BY "chunk_index" ASC LIMIT 5
              `
            : await prisma.$queryRaw<Array<{ content: string }>>`
                SELECT "content" FROM "source_chunks"
                WHERE "source_id" = ${source.id}::uuid
                ORDER BY "chunk_index" ASC LIMIT 5
              `;

        let questions: Array<{ id: string; prompt: string; choices: string[] }> = [
            {
                id: randomUUID(),
                prompt: `Bạn muốn tập trung vào phần kiến thức nào nhất trong tài liệu "${source.title}"?`,
                choices: ["Nắm vững khái niệm cốt lõi", "Tập trung giải bài tập & công thức", "Ôn tập tổng hợp toàn bộ tài liệu"],
            },
            {
                id: randomUUID(),
                prompt: "Mức độ hiểu biết hiện tại của bạn về nội dung này?",
                choices: ["Mới bắt đầu từ đầu", "Đã biết cơ bản, cần hệ thống lại", "Muốn đào sâu các phần nâng cao"],
            },
            {
                id: randomUUID(),
                prompt: "Bạn muốn cách trình bày bài học như thế nào?",
                choices: ["Ngắn gọn, đi thẳng vào ví dụ", "Giải thích chi tiết từng bước", "Nhiều câu hỏi thực hành kiểm tra"],
            },
        ];
        const apiKey = process.env.LLM_API_KEY?.trim();
        const baseUrl = (process.env.LLM_BASE_URL ?? "https://api.deepseek.com/v1").replace(/\/$/, "");
        if (chunks.length > 0 && apiKey && process.env.LLM_PROVIDER !== "mock") {
            try {
                const snippet = chunks.map((c) => c.content.slice(0, 500)).join("\n---\n");
                const resp = await fetch(`${baseUrl}/chat/completions`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
                    body: JSON.stringify({
                        model: "deepseek-chat",
                        temperature: 0.3,
                        max_tokens: 700,
                        messages: [
                            {
                                role: "system",
                                content: 'Return ONLY a JSON object: {"questions":[{"prompt":"...","choices":["A","B","C"]}]} with 3 short Vietnamese multiple-choice diagnostic questions (each with 3 concise choices) tailored specifically to the provided document excerpts, helping understand what the learner already knows and wants to focus on.',
                            },
                            { role: "user", content: `Document: ${source.title}\nExcerpts:\n${snippet}` },
                        ],
                    }),
                    signal: AbortSignal.timeout(15_000),
                });
                if (resp.ok) {
                    const json = (await resp.json()) as { choices?: Array<{ message?: { content?: string } }> };
                    const raw = json.choices?.[0]?.message?.content ?? "";
                    const clean = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
                    const parsedJson = JSON.parse(clean) as { questions?: unknown };
                    if (Array.isArray(parsedJson.questions) && parsedJson.questions.length >= 3) {
                        questions = parsedJson.questions.slice(0, 3).map((q) => {
                            if (typeof q === "string") {
                                return { id: randomUUID(), prompt: q.slice(0, 500), choices: ["Mới tìm hiểu", "Đã biết cơ bản", "Muốn luyện sâu"] };
                            }
                            const obj = q as { prompt?: unknown; choices?: unknown };
                            const ch = Array.isArray(obj.choices)
                                ? obj.choices.slice(0, 4).map((c) => String(c).slice(0, 200)).filter(Boolean)
                                : [];
                            return {
                                id: randomUUID(),
                                prompt: String(obj.prompt ?? "").slice(0, 500),
                                choices: ch.length >= 2 ? ch : ["Mới tìm hiểu", "Đã biết cơ bản", "Muốn luyện sâu"],
                            };
                        });
                    }
                }
            } catch {
                // Fallback to default questions
            }
        }
        res.json({ data: { questions } });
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
        console.error("[sources/ingest] error:", err);
        next(err);
    }
});
