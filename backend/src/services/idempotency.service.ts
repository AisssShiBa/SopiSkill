import { createHash, randomUUID } from "node:crypto";
import { prisma } from "../lib/prisma.js";
import { AppError } from "../lib/errors.js";

export function hashIdempotencyPayload(payload: unknown): string {
    return createHash("sha256")
        .update(JSON.stringify(payload ?? null))
        .digest("hex");
}

export async function runIdempotentOperation<T>(params: {
    userId: string;
    scope: string;
    key: string;
    payload: unknown;
    db?: Pick<typeof prisma, "idempotencyKey">;
    ttlMs?: number;
    replayStatusCode?: number;
    execute: () => Promise<{ statusCode: number; body: T }>;
}): Promise<{ statusCode: number; body: T; replayed: boolean }> {
    const db = params.db ?? prisma;
    const requestHash = hashIdempotencyPayload(params.payload);
    const now = new Date();

    const existing = await db.idempotencyKey.findUnique({
        where: {
            userId_scope_key: {
                userId: params.userId,
                scope: params.scope,
                key: params.key,
            },
        },
    });

    if (existing && existing.expiresAt > now) {
        if (existing.requestHash !== requestHash) {
            throw new AppError(
                409,
                "IDEMPOTENCY_CONFLICT",
                "Idempotency-Key đã được dùng cho nội dung khác",
            );
        }
        if (existing.statusCode !== null && existing.responseBody !== null) {
            return {
                statusCode: params.replayStatusCode ?? existing.statusCode,
                body: existing.responseBody as T,
                replayed: true,
            };
        }
    }

    const result = await params.execute();
    const expiresAt = new Date(now.getTime() + (params.ttlMs ?? 24 * 60 * 60 * 1000));

    const serializedBody = JSON.parse(JSON.stringify(result.body ?? null));

    await db.idempotencyKey.upsert({
        where: {
            userId_scope_key: {
                userId: params.userId,
                scope: params.scope,
                key: params.key,
            },
        },
        create: {
            id: randomUUID(),
            userId: params.userId,
            scope: params.scope,
            key: params.key,
            requestHash,
            statusCode: result.statusCode,
            responseBody: serializedBody,
            expiresAt,
        },
        update: {
            requestHash,
            statusCode: result.statusCode,
            responseBody: serializedBody,
            expiresAt,
        },
    });

    return {
        statusCode: result.statusCode,
        body: result.body,
        replayed: false,
    };
}
