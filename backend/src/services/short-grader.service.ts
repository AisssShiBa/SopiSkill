import { shortLlmOptions } from "../lib/llm-options.js";
import { z } from "zod";
import { AppError } from "../lib/errors.js";
import { signAiServiceRequest } from "../lib/ai-signature.js";

export interface ShortGradeResult {
    isCorrect: boolean;
    grader: "rule" | "system1" | "llm" | "cascade";
    calibratedScore: number;
    sensorConfidence: number;
    contradictionProb: number;
    misconceptionCode: string | null;
    escalatedToLlm: boolean;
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
    let localAvailable = false;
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
            sys1 = z.object({
                label: z.enum(["entailment", "neutral", "contradiction"]),
                calibrated_score: z.number().min(0).max(1),
                sensor_confidence: z.number().min(0).max(1),
                contradiction_prob: z.number().min(0).max(1),
                injection_detected: z.boolean(),
            }).parse(await resp.json());
            localAvailable = true;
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
    const options = shortLlmOptions(120, 10_000, 0);
    const apiKey = process.env.LLM_API_KEY?.trim();
    const baseUrl = (process.env.LLM_BASE_URL ?? "https://api.deepseek.com/v1").replace(/\/$/, "");
    if (inUncertainZone && apiKey && process.env.LLM_PROVIDER !== "mock") {
        try {
            const llmResp = await fetch(`${baseUrl}/chat/completions`, {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
                body: JSON.stringify({
                    ...options.completion,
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
                signal: AbortSignal.timeout(options.timeout),
            });
            if (llmResp.ok) {
                const json = (await llmResp.json()) as { choices?: Array<{ message?: { content?: string } }> };
                const raw = json.choices?.[0]?.message?.content ?? "";
                const clean = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
                const parsed = z.object({
                    isCorrect: z.boolean(), score: z.number().min(0).max(1),
                }).parse(JSON.parse(clean));
                const score = parsed.score;
                return {
                    isCorrect: parsed.isCorrect,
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

    if (!localAvailable) {
        throw new AppError(503, "GRADING_UNAVAILABLE", "Chưa thể chấm câu trả lời. Vui lòng thử lại.");
    }
    // The local score includes partial credit for neutral answers.
    const isCorrect = sys1.label === "entailment";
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


// Giao dịch đầu chỉ đọc và xác minh quyền. Khi cần AI, thoát giao dịch,
// chấm một lần rồi kiểm tra lại quyền, phiên bản và khóa trong giao dịch ghi.
class GradeRequired extends Error {
    constructor(readonly reference: string) { super("Short grade required"); }
}

export async function withShortGrading<T>(
    answer: string | undefined,
    run: (grade: (reference: string) => ShortGradeResult) => Promise<T>,
): Promise<T> {
    try {
        return await run(reference => { throw new GradeRequired(reference); });
    } catch (error) {
        if (!(error instanceof GradeRequired) || answer === undefined) throw error;
        const result = await gradeShortAnswerWithCascade(error.reference, answer);
        return run(reference => {
            if (reference !== error.reference) {
                throw new AppError(503, "GRADING_UNAVAILABLE", "Câu hỏi đã thay đổi. Vui lòng tải lại.");
            }
            return result;
        });
    }
}
