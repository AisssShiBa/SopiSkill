import { afterEach, describe, expect, it, vi } from "vitest";
import { gradeShortAnswerWithCascade } from "../src/services/short-grader.service.js";

function localResult(confidence: number) {
    return Response.json({
        label: "neutral", sensor_confidence: confidence, calibrated_score: 0.5,
        contradiction_prob: 0.2, injection_detected: false,
    });
}

describe("Short answer grading shared by Quiz and Review", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.unstubAllEnvs();
    });

    it("accepts an exact match without sending the answer anywhere", async () => {
        const send = vi.fn();
        vi.stubGlobal("fetch", send);
        expect(await gradeShortAnswerWithCascade("Node", " node ")).toMatchObject({ grader: "rule", isCorrect: true });
        expect(send).not.toHaveBeenCalled();
    });

    it.each([0.45, 0.79])("requests the configured second opinion at confidence %s", async confidence => {
        vi.stubEnv("LLM_API_KEY", "test-only");
        vi.stubEnv("LLM_PROVIDER", "deepseek");
        vi.stubEnv("LLM_BASE_URL", "https://grading.invalid");
        vi.stubEnv("LLM_MODEL", "deepseek-reasoner");
        const send = vi.fn().mockResolvedValueOnce(localResult(confidence)).mockResolvedValueOnce(
            Response.json({ choices: [{ message: { content: JSON.stringify({ isCorrect: true, score: 0.9 }) } }] }),
        );
        vi.stubGlobal("fetch", send);
        expect(await gradeShortAnswerWithCascade("O(1)", "constant time")).toMatchObject({
            grader: "cascade", isCorrect: true, escalatedToLlm: true,
        });
        expect(send.mock.calls[1]?.[0]).toBe("https://grading.invalid/chat/completions");
        expect(JSON.parse(send.mock.calls[1]![1].body)).toMatchObject({ model: "deepseek-reasoner", max_tokens: 4096 });
    });

    it("keeps a local decision when the external provider is disabled", async () => {
        vi.stubEnv("LLM_PROVIDER", "mock");
        vi.stubEnv("LLM_API_KEY", "test-only");
        const send = vi.fn().mockResolvedValueOnce(localResult(0.6));
        vi.stubGlobal("fetch", send);
        expect(await gradeShortAnswerWithCascade("A", "B")).toMatchObject({ grader: "system1", isCorrect: false });
        expect(send).toHaveBeenCalledTimes(1);
    });

    it("does not give full credit to a neutral answer with a high partial score", async () => {
        const result = await localResult(0.9).json();
        vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({ ...result, calibrated_score: 0.67 })));
        expect(await gradeShortAnswerWithCascade("A", "B")).toMatchObject({
            grader: "system1", isCorrect: false, calibratedScore: 0.67,
        });
    });

    it("allows retry when neither provider returns a valid grade", async () => {
        vi.stubEnv("LLM_PROVIDER", "deepseek");
        vi.stubEnv("LLM_API_KEY", "test-only");
        const send = vi.fn().mockResolvedValueOnce(Response.json({})).mockResolvedValueOnce(
            Response.json({ choices: [{ message: { content: '{"isCorrect":"false","score":2}' } }] }),
        );
        vi.stubGlobal("fetch", send);
        await expect(gradeShortAnswerWithCascade("A", "B")).rejects.toMatchObject({ code: "GRADING_UNAVAILABLE" });
        expect(send).toHaveBeenCalledTimes(2);
    });
});
