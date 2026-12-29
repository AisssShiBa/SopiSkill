import { createHash, createHmac } from "node:crypto";

export interface ShortGradeResult {
    isCorrect: boolean;
    grader: "rule" | "system1" | "llm" | "cascade";
    calibratedScore: number;
    sensorConfidence: number;
    contradictionProb: number;
    misconceptionCode: string | null;
    escalatedToLlm: boolean;
}

function signAiServiceRequest(method: string, path: string, rawBody: string): Record<string, string> {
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

export async function gradeShortAnswerWithCascade(
    referenceAnswer: string,
    studentAnswer: string,
): Promise<ShortGradeResult> {
    const exactMatch =
        referenceAnswer.trim().toLowerCase() === studentAnswer.trim().toLowerCase();
    if (exactMatch) {
        return {
            isCorrect: true,
            grader: "rule",
            calibratedScore: 1,
            sensorConfidence: 1,
            contradictionProb: 0,
            misconceptionCode: null,
            escalatedToLlm: false,
        };
    }

    const aiBaseUrl = (process.env.AI_SERVICE_URL ?? "http://127.0.0.1:8000").replace(/\/$/, "");
    let sys1 = {
        calibrated_score: 0,
        sensor_confidence: 0.5,
        contradiction_prob: 0,
        injection_detected: false,
        label: "neutral",
    };

    try {
        const body = JSON.stringify({
            reference_answer: referenceAnswer.slice(0, 1000),
            student_answer: studentAnswer.slice(0, 1000),
        });
        const resp = await fetch(`${aiBaseUrl}/grade-short`, {
            method: "POST",
            headers: signAiServiceRequest("POST", "/grade-short", body),
            body,
            signal: AbortSignal.timeout(3_000),
        });
        if (resp.ok) {
            sys1 = (await resp.json()) as typeof sys1;
        }
    } catch {
        // ai-service offline -> fall back to uncertain zone so Tier 2 or rule handles it
    }

    if (sys1.injection_detected) {
        return {
            isCorrect: false,
            grader: "system1",
            calibratedScore: 0,
            sensorConfidence: 1,
            contradictionProb: 1,
            misconceptionCode: "PROMPT_INJECTION",
            escalatedToLlm: false,
        };
    }

    // Confidence-Gated Cascade: escalate to System-2 LLM only in uncertain zone [0.45, 0.80)
    const inUncertainZone = sys1.sensor_confidence >= 0.45 && sys1.sensor_confidence < 0.8;
    const apiKey = process.env.LLM_API_KEY?.trim();
    const baseUrl = (process.env.LLM_BASE_URL ?? "https://api.deepseek.com/v1").replace(/\/$/, "");
    if (inUncertainZone && apiKey && process.env.LLM_PROVIDER !== "mock") {
        try {
            const llmResp = await fetch(`${baseUrl}/chat/completions`, {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
                body: JSON.stringify({
                    model: "deepseek-chat",
                    temperature: 0,
                    max_tokens: 120,
                    messages: [
                        {
                            role: "system",
                            content: 'Return ONLY JSON: {"isCorrect":true|false,"score":0.0..1.0}. Grade whether student_answer conveys the core meaning of reference_answer without contradiction.',
                        },
                        {
                            role: "user",
                            content: `reference_answer: ${referenceAnswer}\nstudent_answer: ${studentAnswer}`,
                        },
                    ],
                }),
                signal: AbortSignal.timeout(10_000),
            });
            if (llmResp.ok) {
                const json = (await llmResp.json()) as { choices?: Array<{ message?: { content?: string } }> };
                const raw = json.choices?.[0]?.message?.content ?? "";
                const clean = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
                const parsed = JSON.parse(clean) as { isCorrect?: boolean; score?: number };
                const score = typeof parsed.score === "number" ? Math.max(0, Math.min(1, parsed.score)) : (parsed.isCorrect ? 1 : 0);
                return {
                    isCorrect: Boolean(parsed.isCorrect ?? score >= 0.65),
                    grader: "cascade",
                    calibratedScore: score,
                    sensorConfidence: sys1.sensor_confidence,
                    contradictionProb: sys1.contradiction_prob,
                    misconceptionCode: sys1.contradiction_prob >= 0.7 ? "NEGATION_TRAP" : null,
                    escalatedToLlm: true,
                };
            }
        } catch {
            // Fallback to System-1 decision
        }
    }

    const isCorrect = sys1.label === "entailment" || sys1.calibrated_score >= 0.65;
    return {
        isCorrect,
        grader: "system1",
        calibratedScore: sys1.calibrated_score,
        sensorConfidence: sys1.sensor_confidence,
        contradictionProb: sys1.contradiction_prob,
        misconceptionCode: sys1.contradiction_prob >= 0.7 ? "NEGATION_TRAP" : null,
        escalatedToLlm: false,
    };
}

