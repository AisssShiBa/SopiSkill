import { afterEach, expect, it, vi } from "vitest";
import { rankExcerpts } from "../src/services/semantic-ranking.js";

const candidates = [{ anchor: "sec-1", content: "FIFO" }, { anchor: "sec-2", content: "LIFO" }];
const x = [1, ...Array(383).fill(0)];
const y = [...Array(383).fill(0), 1];

afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
});

it("does not send excerpts by default or for empty search results", async () => {
    vi.stubEnv("RAG_RERANKER", "");
    const send = vi.fn();
    vi.stubGlobal("fetch", send);
    expect(await rankExcerpts("stack", candidates)).toEqual(candidates);
    vi.stubEnv("RAG_RERANKER", "e5");
    expect(await rankExcerpts("stack", [])).toEqual([]);
    expect(send).not.toHaveBeenCalled();
});

it("compares normalized E5 query and passages from the same signed request", async () => {
    vi.stubEnv("RAG_RERANKER", "e5");
    const send = vi.fn().mockResolvedValue(Response.json({ provider: "e5", dim: 384, embeddings: [x, y, x] }));
    vi.stubGlobal("fetch", send);
    expect(await rankExcerpts("stack", candidates)).toEqual([...candidates].reverse());
    const init = send.mock.calls[0]![1];
    expect(init.headers["X-Internal-Signature"]).toBeTruthy();
    expect(JSON.parse(init.body).texts).toEqual(["query: stack", "passage: FIFO", "passage: LIFO"]);
});

it("keeps SQL order on timeout, unavailable, wrong model, shape or norm", async () => {
    vi.stubEnv("RAG_RERANKER", "e5");
    const send = vi.fn().mockRejectedValueOnce(new Error("Timeout"))
        .mockResolvedValueOnce(new Response(null, { status: 503 }));
    vi.stubGlobal("fetch", send);
    for (const [provider, embeddings] of [
        ["hashing", [x, y, x]], ["e5", [x, y]], ["e5", [x, [0], x]], ["e5", [x, Array(384).fill(0), x]],
    ]) send.mockResolvedValueOnce(Response.json({ provider, dim: 384, embeddings }));
    for (let i = 0; i < 6; i++) expect(await rankExcerpts("stack", candidates)).toEqual(candidates);
});
