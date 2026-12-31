import { Client } from "minio";
import { AppError } from "../lib/errors.js";

const bucket = "sopiskill";

function storageClient(): Client | null {
    const endpoint = process.env.MINIO_PUBLIC_URL?.trim();
    if (!endpoint) return null;
    const url = new URL(endpoint);
    const accessKey = process.env.MINIO_ACCESS_KEY;
    const secretKey = process.env.MINIO_SECRET_KEY;
    if (!accessKey || !secretKey || !["http:", "https:"].includes(url.protocol) ||
        url.pathname !== "/" || url.username || url.password || url.search || url.hash) {
        throw new Error("Invalid MinIO storage configuration");
    }
    return new Client({
        endPoint: url.hostname,
        port: Number(url.port || (url.protocol === "https:" ? 443 : 80)),
        useSSL: url.protocol === "https:",
        region: process.env.MINIO_REGION || "us-east-1",
        accessKey, secretKey,
    });
}

export async function sourceUploadUrl(objectKey: string): Promise<string | null> {
    return storageClient()?.presignedPutObject(bucket, objectKey, 900) ?? null;
}

// Only called with the database key after checking ownership, never a URL supplied by the client.
export async function readSourceObject(objectKey: string, byteSize: number): Promise<Buffer | null> {
    const client = storageClient();
    if (!client) return null;
    const url = await client.presignedGetObject(bucket, objectKey, 60);
    const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(15000) });
    if (!response.ok || !response.body || Number(response.headers.get("content-length")) !== byteSize) {
        await response.body?.cancel();
        throw new AppError(400, "INVALID_INPUT", "Không đọc được tệp đã khai báo. Hãy kiểm tra và tải lại.");
    }
    const chunks: Uint8Array[] = [];
    let size = 0;
    const reader = response.body.getReader();
    while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > byteSize) {
            await reader.cancel();
            throw new AppError(400, "INVALID_INPUT", "Kích thước tệp không khớp");
        }
        chunks.push(value);
    }
    if (size !== byteSize) throw new AppError(400, "INVALID_INPUT", "Kích thước tệp không khớp");
    return Buffer.concat(chunks);
}
