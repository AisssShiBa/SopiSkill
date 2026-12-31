import { createHash, createHmac } from "node:crypto";

export function signAiServiceRequest(method: string, path: string, rawBody: string): Record<string, string> {
    const secret = process.env.AI_SERVICE_HMAC_SECRET ?? "sopiskill-internal-dev-secret";
    const timestamp = String(Math.floor(Date.now() / 1000));
    const bodySha256 = createHash("sha256").update(rawBody).digest("hex");
    const canonical = `${timestamp}\n${method.toUpperCase()}\n${path}\n${bodySha256}`;
    const signature = createHmac("sha256", secret).update(canonical).digest("hex");
    return {
        "Content-Type": "application/json",
        "X-Internal-Timestamp": timestamp,
        "X-Internal-Signature": signature,
    };
}
