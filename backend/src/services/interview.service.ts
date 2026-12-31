import { randomUUID } from "node:crypto";
import { z } from "zod";
import { interviewQuestionSchema } from "@sopiskill/shared";
import { shortLlmOptions } from "../lib/llm-options.js";

export type StructuredInterviewQuestion = z.infer<typeof interviewQuestionSchema>;
export type InterviewLanguage = "vi" | "en";

const llmInterviewResponseSchema = z.object({
    questions: z.array(z.object({
        prompt: z.string().trim().min(5).max(500),
        kind: z.enum(["single", "multi", "freeform"]).optional(),
        choices: z.array(z.string().trim().min(1).max(200)).min(2).max(6).optional(),
    })).min(3).max(5),
});

const EXPLICIT_COUNT_RE = /\b(\d{1,2})\s*(bài|chương|lesson|lessons)\b/i;

export function buildTopicFallbackInterviewQuestions(
    courseTitle: string,
    language: InterviewLanguage = "vi",
    options?: { hasChunks?: boolean },
): StructuredInterviewQuestion[] {
    const cleanTitle = courseTitle.trim().slice(0, 120) || (language === "en" ? "this topic" : "chủ đề này");
    const skipLengthQuestion = Boolean(options?.hasChunks) || EXPLICIT_COUNT_RE.test(cleanTitle);

    if (language === "en") {
        const base: StructuredInterviewQuestion[] = [
            {
                id: randomUUID(),
                prompt: `What is your current familiarity with "${cleanTitle}"?`,
                kind: "single",
                choices: [
                    `Brand new to ${cleanTitle}`,
                    "Know basic concepts, need structured fundamentals",
                    "Have hands-on experience, want deeper mastery",
                ],
            },
            {
                id: randomUUID(),
                prompt: `What is your main goal for studying "${cleanTitle}"?`,
                kind: "single",
                choices: [
                    "Build solid conceptual foundations",
                    "Prepare for exams or technical interviews",
                    "Apply it directly in a real project",
                    "Fill specific knowledge gaps",
                ],
            },
            {
                id: randomUUID(),
                prompt: `Which learning format works best for you in "${cleanTitle}"?`,
                kind: "multi",
                choices: [
                    "Step-by-step intuitive explanations",
                    "Concrete worked examples & code",
                    "Frequent practice quizzes & active recall",
                    "Concise summaries with key formulas/terms",
                ],
            },
        ];
        if (!skipLengthQuestion) {
            base.push({
                id: randomUUID(),
                prompt: `How many lessons would you like in your "${cleanTitle}" path?`,
                kind: "single",
                choices: [
                    "3 lessons · Focused quick overview",
                    "5 lessons · Balanced core curriculum",
                    "8 lessons · In-depth skill mastery",
                ],
            });
        }
        return base;
    }

    const baseVi: StructuredInterviewQuestion[] = [
        {
            id: randomUUID(),
            prompt: `Mức độ quen thuộc hiện tại của bạn với "${cleanTitle}" ở đâu?`,
            kind: "single",
            choices: [
                `Mới bắt đầu làm quen với ${cleanTitle}`,
                "Đã biết khái niệm cơ bản, cần hệ thống hóa lại",
                "Đã có nền tảng, muốn đào sâu & tối ưu",
            ],
        },
        {
            id: randomUUID(),
            prompt: `Mục tiêu cụ thể nhất bạn muốn đạt được sau khóa "${cleanTitle}" là gì?`,
            kind: "single",
            choices: [
                "Hiểu chắc bản chất & nguyên lý cốt lõi",
                "Ôn thi môn học hoặc chuẩn bị phỏng vấn",
                "Ứng dụng trực tiếp vào bài tập lớn / dự án",
                "Lấp lỗ hổng kiến thức còn yếu",
            ],
        },
        {
            id: randomUUID(),
            prompt: `Khi học "${cleanTitle}", bạn muốn bài học tập trung vào yếu tố nào?`,
            kind: "multi",
            choices: [
                "Giải thích trực quan từng bước dễ hiểu",
                "Nhiều ví dụ minh họa và tình huống thực tế",
                "Nhiều câu hỏi luyện tập & kiểm tra phản xạ",
                "Tóm tắt ngắn gọn công thức, thuật ngữ trọng tâm",
            ],
        },
    ];
    if (!skipLengthQuestion) {
        baseVi.push({
            id: randomUUID(),
            prompt: `Bạn muốn lộ trình "${cleanTitle}" gồm khoảng bao nhiêu bài học?`,
            kind: "single",
            choices: [
                "3 bài · Học nhanh trọng tâm",
                "5 bài · Lộ trình chuẩn cân bằng",
                "8 bài · Chuyên sâu từng kỹ năng",
            ],
        });
    }
    return baseVi;
}

function extractJsonObject(raw: string): string {
    const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) {
        return cleaned.slice(start, end + 1);
    }
    return cleaned;
}

export async function generateCourseInterviewQuestions(params: {
    courseTitle: string;
    description?: string | null;
    language?: InterviewLanguage;
    chunks?: Array<{ content: string }>;
}): Promise<StructuredInterviewQuestion[]> {
    const language: InterviewLanguage = params.language ?? "vi";
    const hasChunks = Boolean(params.chunks && params.chunks.length > 0);
    const fallback = buildTopicFallbackInterviewQuestions(params.courseTitle, language, { hasChunks });

    const apiKey = process.env.LLM_API_KEY?.trim();
    if (!apiKey || process.env.LLM_PROVIDER === "mock") {
        return fallback;
    }

    const baseUrl = (process.env.LLM_BASE_URL ?? "https://api.deepseek.com/v1").replace(/\/$/, "");
    const options = shortLlmOptions(900, 20_000, 0.3);
    const langInstruction = language === "en" ? "English" : "Vietnamese";

    const systemPrompt = [
        `Return ONLY a valid JSON object matching: {"questions":[{"prompt":"...","kind":"single"|"multi","choices":["...","...","..."]}]}.`,
        `Generate 3 to 4 concise diagnostic interview questions in ${langInstruction} tailored SPECIFICALLY to the course topic (and document excerpts if provided).`,
        "Adaptive count rule: generate 3 questions if document excerpts are provided OR if the topic already specifies clear constraints (such as level, exam goal, or lesson count) — NEVER re-ask information the learner already stated. Otherwise generate 4 questions for broad/open topics.",
        "Do NOT ask generic boilerplate questions that ignore the topic.",
        "Cover only what is still unknown among: (1) prior familiarity with concrete prerequisite concepts of this exact topic (kind: single), (2) specific sub-topics or techniques inside this topic to focus on (kind: multi, 4 domain-specific choices), (3) concrete application/study goal (kind: single), and (4) preferred depth & pace mentioning 3, 5, or 8 lessons (kind: single).",
        "Each question must have 3 to 4 distinct, concise choices (<= 120 chars each). No markdown fences, no commentary.",
    ].join(" ");

    const userParts = [`Course topic: ${params.courseTitle.trim()}`];
    if (params.description?.trim()) {
        userParts.push(`Additional context: ${params.description.trim().slice(0, 400)}`);
    }
    if (hasChunks && params.chunks) {
        const snippet = params.chunks.map((c) => c.content.slice(0, 400)).join("\n---\n");
        userParts.push(`Document excerpts:\n${snippet}`);
    }

    try {
        const resp = await fetch(`${baseUrl}/chat/completions`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify({
                ...options.completion,
                messages: [
                    { role: "system", content: systemPrompt },
                    { role: "user", content: userParts.join("\n\n") },
                ],
            }),
            signal: AbortSignal.timeout(options.timeout),
        });
        if (!resp.ok) return fallback;

        const json = (await resp.json()) as {
            choices?: Array<{ message?: { content?: string } }>;
        };
        const raw = json.choices?.[0]?.message?.content ?? "";
        const parsed = llmInterviewResponseSchema.safeParse(JSON.parse(extractJsonObject(raw)));
        if (!parsed.success) return fallback;

        const sanitized: StructuredInterviewQuestion[] = parsed.data.questions.slice(0, 5).map((q) => {
            const uniqueChoices = q.choices
                ? Array.from(new Set(q.choices.map((c) => c.trim().slice(0, 200)).filter(Boolean))).slice(0, 6)
                : undefined;
            const hasValidChoices = Boolean(uniqueChoices && uniqueChoices.length >= 2);
            return {
                id: randomUUID(),
                prompt: q.prompt.trim().slice(0, 500),
                kind: hasValidChoices ? (q.kind === "multi" ? "multi" : "single") : "freeform",
                ...(hasValidChoices ? { choices: uniqueChoices } : {}),
            };
        });

        return sanitized.length >= 3 ? sanitized : fallback;
    } catch {
        return fallback;
    }
}
