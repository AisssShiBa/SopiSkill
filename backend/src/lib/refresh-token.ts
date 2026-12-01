import { createHash, randomBytes, timingSafeEqual as nodeTimingSafeEqual } from "node:crypto";

export function generateToken(): string {
    return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
    return createHash("sha256").update(token, "utf8").digest("hex");
}

export function constantTimeEqual(left: string, right: string): boolean {
    const leftBuffer = Buffer.from(left, "utf8");
    const rightBuffer = Buffer.from(right, "utf8");
    return (
        leftBuffer.length === rightBuffer.length &&
        nodeTimingSafeEqual(leftBuffer, rightBuffer)
    );
}
