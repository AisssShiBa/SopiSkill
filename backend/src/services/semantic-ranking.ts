import { z } from "zod";
import { signAiServiceRequest } from "../lib/ai-signature.js";
import type { SourceExcerpt } from "./source-retrieval.service.js";

const unitVector = z.array(z.number()).length(384)
    .refine(values => Math.abs(Math.hypot(...values) - 1) < 0.001);
const responseSchema = z.strictObject({
    provider: z.literal("e5"),
    dim: z.literal(384),
    embeddings: z.array(unitVector),
});

// The SQL ranking already enforces ownership, chapter selection and Tutor's keyword guard.
// Compute both sides in one request so stored hashing vectors never enter E5 comparisons.
export async function rankExcerpts(query: string, candidates: SourceExcerpt[]): Promise<SourceExcerpt[]> {
    if (process.env.RAG_RERANKER !== "e5" || candidates.length < 2 || !query.trim()) return candidates;
    const body = JSON.stringify({
        provider: "e5", dim: 384,
        texts: [`query: ${query.slice(0, 4000)}`, ...candidates.map(c => `passage: ${c.content}`)],
    });
    try {
        const base = (process.env.AI_SERVICE_URL ?? "http://127.0.0.1:8000").replace(/\/$/, "");
        const res = await fetch(`${base}/embed`, {
            method: "POST", body, redirect: "error", signal: AbortSignal.timeout(5000),
            headers: signAiServiceRequest("POST", "/embed", body),
        });
        if (!res.ok) {
            await res.body?.cancel();
            return candidates;
        }
        const { embeddings } = responseSchema.parse(await res.json());
        if (embeddings.length !== candidates.length + 1) return candidates;
        const [question, ...passages] = embeddings;
        return candidates.map((item, i) => ({
            item, score: passages[i]!.reduce((sum, v, j) => sum + v * question![j]!, 0),
        })).sort((a, b) => b.score - a.score).map(row => row.item);
    } catch {
        // Cold start, timeout or invalid model response. Preserve the original RRF order.
        return candidates;
    }
}
