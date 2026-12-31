import {
    lessonBlocksSchema,
    optionPublicSchema,
    questionTypeSchema,
    type GenerationRequest,
    type TargetLevel,
} from "@sopiskill/shared";
import * as z from "zod";

import { validateSkillDag } from "../algorithms/skill-dag.js";

const generatedSkillSchema = z.strictObject({
    skillKey: z.string().trim().min(1).max(100),
    name: z.string().trim().min(1).max(200),
    description: z.string().trim().max(2000).nullable().optional(),
});

const generatedPrerequisiteSchema = z.strictObject({
    skillKey: z.string().trim().min(1).max(100),
    prerequisiteSkillKey: z.string().trim().min(1).max(100),
});

const generatedQuestionSchema = z.strictObject({
    type: questionTypeSchema.default("single_choice"),
    prompt: z.string().trim().min(1),
    options: z.array(optionPublicSchema).refine(
        (options) => new Set(options.map((option) => option.id)).size === options.length,
        { message: "Option IDs must be unique within a generated question" },
    ).optional().default([]),
    answerKey: z.string().min(1).max(500),
    pairs: z.array(z.any()).optional(),
    blanks: z.array(z.any()).optional(),
    acceptedAnswers: z.array(z.string()).optional(),
    explanation: z.string().trim().min(1).nullable().optional(),
    primarySkillKey: z.string().trim().min(1).max(100).optional().default("SK-01"),
    secondarySkillKeys: z.array(z.string().trim().min(1).max(100)).optional(),
}).refine(
    (question) => question.type !== "single_choice" || (question.options.length >= 2 && question.options.some((option) => option.id === question.answerKey)),
    { message: "answerKey must match one of the generated option IDs", path: ["answerKey"] },
);

const generatedLessonSchema = z.strictObject({
    position: z.number().int().min(1),
    title: z.string().trim().min(1).max(200),
    content: z.string().trim().min(1),
    blocks: lessonBlocksSchema.nullable().optional(),
    questions: z.array(generatedQuestionSchema).min(1),
});

export const generatedCourseOutputSchema = z.strictObject({
    skills: z.array(generatedSkillSchema).min(1).refine(
        (skills) => new Set(skills.map((skill) => skill.skillKey)).size === skills.length,
        { message: "Skill keys must be unique within a generated course" },
    ),
    prerequisites: z.array(generatedPrerequisiteSchema),
    lessons: z.array(generatedLessonSchema).min(1),
});

export type GeneratedCourseOutput = z.infer<typeof generatedCourseOutputSchema>;

export class GenerationValidationError extends Error {
    public readonly code: string;

    constructor(code: string, message: string) {
        super(message);
        this.name = "GenerationValidationError";
        this.code = code;
    }
}

export interface CourseGenerationAdapter {
    readonly provider: string;
    readonly modelName: string;
    generate(input: GenerationRequest): Promise<unknown>;
}

/**
 * Validates raw adapter output against both the structural Zod contract
 * and semantic invariants (sequential lesson positions, skill references, DAG acyclicity).
 */
function normalizeRawCourseOutput(rawOutput: unknown): unknown {
    if (!rawOutput || typeof rawOutput !== "object") return rawOutput;
    const data = rawOutput as Record<string, unknown>;
    const skills = Array.isArray(data.skills) ? data.skills : [];
    const fallbackSkillKey =
        (skills[0] && typeof skills[0] === "object" && typeof (skills[0] as Record<string, unknown>).skillKey === "string"
            ? String((skills[0] as Record<string, unknown>).skillKey)
            : "SK-01");

    const lessons = Array.isArray(data.lessons)
        ? data.lessons.map((lesson, idx) => {
            if (!lesson || typeof lesson !== "object") return lesson;
            const l = lesson as Record<string, unknown>;
            const questions = Array.isArray(l.questions)
                ? l.questions.map((q) => {
                    if (!q || typeof q !== "object") return q;
                    const item = { ...(q as Record<string, unknown>) };
                    const qType = typeof item.type === "string" ? item.type : "single_choice";
                    item.type = qType;
                    if (!Array.isArray(item.options) || qType !== "single_choice") item.options = [];
                    if (typeof item.primarySkillKey !== "string" || !item.primarySkillKey.trim()) {
                        item.primarySkillKey = fallbackSkillKey;
                    }
                    if (typeof item.answerKey !== "string" || !item.answerKey.trim()) {
                        if (qType === "match") {
                            item.answerKey = "match";
                        } else if (Array.isArray(item.acceptedAnswers) && item.acceptedAnswers.length > 0) {
                            item.answerKey = String(item.acceptedAnswers[0]);
                        } else {
                            item.answerKey = "answer";
                        }
                    }
                    if (qType === "single_choice" && Array.isArray(item.options) && item.options.length > 0) {
                        const opts = item.options as Array<{ id?: string; text?: string }>;
                        if (!opts.some((o) => o?.id === item.answerKey)) {
                            const byText = opts.find((o) => o?.text === item.answerKey);
                            if (byText?.id) item.answerKey = byText.id;
                        }
                    }
                    return item;
                })
                : [];
            return {
                ...l,
                position: typeof l.position === "number" ? l.position : idx + 1,
                questions,
            };
        })
        : data.lessons;

    return {
        ...data,
        lessons,
    };
}

export function validateGeneratedCourseOutput(
    rawOutput: unknown,
    expectedLessonCount?: number,
): GeneratedCourseOutput {
    const parsed = generatedCourseOutputSchema.safeParse(normalizeRawCourseOutput(rawOutput));
    if (!parsed.success) {
        console.warn("[generation-adapter] Zod validation failed:", JSON.stringify(parsed.error.issues.slice(0, 3)));
        throw new GenerationValidationError(
            "INVALID_GENERATION_OUTPUT",
            `Generated course payload failed schema validation: ${parsed.error.issues[0]?.message ?? "invalid structure"}`,
        );
    }

    const output = parsed.data;
    if (expectedLessonCount !== undefined && output.lessons.length !== expectedLessonCount) {
        console.warn(`[generation-adapter] Lesson count mismatch: expected ${expectedLessonCount}, received ${output.lessons.length}`);
        throw new GenerationValidationError(
            "INVALID_GENERATION_OUTPUT",
            `Expected ${expectedLessonCount} generated lessons, received ${output.lessons.length}`,
        );
    }

    const sortedLessons = [...output.lessons].sort((a, b) => a.position - b.position);
    for (let index = 0; index < sortedLessons.length; index++) {
        if (sortedLessons[index].position !== index + 1) {
            console.warn(`[generation-adapter] Non-sequential lesson position at index ${index}: ${sortedLessons[index].position}`);
            throw new GenerationValidationError(
                "INVALID_GENERATION_OUTPUT",
                "Generated lessons must have sequential positions starting at 1",
            );
        }
    }

    const skillKeys = output.skills.map((skill) => skill.skillKey);
    const skillKeySet = new Set(skillKeys);

    const dagResult = validateSkillDag(
        skillKeys,
        output.prerequisites.map((edge) => ({
            skillId: edge.skillKey,
            prerequisiteSkillId: edge.prerequisiteSkillKey,
        })),
    );
    if (!dagResult.valid) {
        throw new GenerationValidationError(
            "INVALID_SKILL_GRAPH",
            `Generated skill prerequisite graph is invalid (${dagResult.reason})`,
        );
    }

    for (const lesson of sortedLessons) {
        for (const question of lesson.questions) {
            if (!skillKeySet.has(question.primarySkillKey)) {
                throw new GenerationValidationError(
                    "INCOMPLETE_QUESTION_MAPPING",
                    `Question primarySkillKey "${question.primarySkillKey}" is not defined in skills`,
                );
            }
            for (const secondaryKey of question.secondarySkillKeys ?? []) {
                if (secondaryKey === question.primarySkillKey || !skillKeySet.has(secondaryKey)) {
                    throw new GenerationValidationError(
                        "INCOMPLETE_QUESTION_MAPPING",
                        `Invalid secondarySkillKey "${secondaryKey}"`,
                    );
                }
            }
        }
    }

    return {
        ...output,
        lessons: sortedLessons,
    };
}

const levelLabels: Record<TargetLevel, string> = {
    beginner: "Nền tảng",
    intermediate: "Vận dụng",
    advanced: "Chuyên sâu",
};

/**
 * Deterministic structured fixture adapter used offline/in tests when no LLM key is configured.
 * Produces valid lessons, KCs, prerequisite DAG chain, and single-choice questions with explanations.
 */
export class MockCourseGenerationAdapter implements CourseGenerationAdapter {
    public readonly provider = "mock";
    public readonly modelName = "sopiskill-structured-fixture-v1";

    public async generate(input: GenerationRequest): Promise<GeneratedCourseOutput> {
        const goal = input.learningGoal.trim();
        const levelLabel = levelLabels[input.targetLevel];

        const skills = Array.from({ length: input.lessonCount }, (_, index) => {
            const num = index + 1;
            const skillKey = `KC-GEN-${String(num).padStart(2, "0")}`;
            return {
                skillKey,
                name: num === 1
                    ? `Khái niệm cốt lõi: ${goal.slice(0, 80)}`
                    : `Kỹ năng bước ${num} (${levelLabel}): ${goal.slice(0, 60)}`,
                description: `Kỹ năng trọng tâm của bài ${num} ở mức ${levelLabel} cho mục tiêu "${goal.slice(0, 120)}".`,
            };
        });

        const prerequisites = skills.slice(1).map((skill, index) => ({
            skillKey: skill.skillKey,
            prerequisiteSkillKey: skills[index].skillKey,
        }));

        const lessons = skills.map((skill, index) => {
            const position = index + 1;
            const prevNote = index > 0
                ? `Trước khi thực hành phần này, hãy chắc chắn bạn đã nắm vững ${skills[index - 1].skillKey} (${skills[index - 1].name}).`
                : "Đây là bài học nền tảng mở đầu lộ trình, không yêu cầu kỹ năng tiên quyết.";

            return {
                position,
                title: `Bài ${position}: ${skill.name}`.slice(0, 200),
                content: [
                    `Mục tiêu (${levelLabel}): ${goal}`,
                    "",
                    `Trọng tâm kỹ năng ${skill.skillKey}: ${skill.name}.`,
                    prevNote,
                    "",
                    `Tóm tắt thực hành: Nắm rõ khái niệm, nhận diện lỗi sai phổ biến ở mức ${levelLabel} và hoàn thành câu hỏi kiểm tra để hệ thống cập nhật mức độ thành thạo.`,
                ].join("\n"),
                blocks: {
                    sections: [
                        {
                            heading: `Trọng tâm ${skill.skillKey}`,
                            body: `${skill.name}. ${prevNote}`,
                        },
                        {
                            heading: "Thực hành & kiểm tra",
                            body: `Áp dụng kiến thức ở mức ${levelLabel} cho mục tiêu "${goal.slice(0, 120)}" và hoàn thành câu hỏi kiểm tra.`,
                        },
                    ],
                    takeaway: `Nắm vững ${skill.name} (${skill.skillKey}) trước khi chuyển sang bước tiếp theo.`,
                    terms: [
                        {
                            term: skill.skillKey,
                            definition: skill.name,
                        },
                    ],
                },
                questions: [
                    {
                        type: "single_choice" as const,
                        prompt: `Ở Bài ${position} (${skill.skillKey}), cách tiếp cận đúng nhất đối với "${goal.slice(0, 90)}" là gì?`,
                        options: [
                            {
                                id: "option-a",
                                text: `Áp dụng đúng quy trình của ${skill.skillKey} và kiểm tra điều kiện tiên quyết trước khi chuyển bước.`,
                            },
                            {
                                id: "option-b",
                                text: "Bỏ qua kiến thức nền và học nhảy cóc sang bước cuối.",
                            },
                            {
                                id: "option-c",
                                text: "Ghi nhớ máy móc kết quả mà không cần kiểm chứng lý do.",
                            },
                        ],
                        answerKey: "option-a",
                        explanation: `Đáp án đúng là lựa chọn A vì mỗi bước trong lộ trình cần kiểm chứng năng lực của ${skill.skillKey} trước khi tiến lên.`,
                        primarySkillKey: skill.skillKey,
                    },
                    {
                        type: "single_choice" as const,
                        prompt: `Nếu chưa đạt yêu cầu ở kỹ năng ${skill.skillKey}, hệ thống học thích ứng nên làm gì?`,
                        options: [
                            {
                                id: "option-a",
                                text: "Cộng điểm hoàn thành ngay và chuyển sang chủ đề khác.",
                            },
                            {
                                id: "option-b",
                                text: `Gợi ý ôn tập hoặc luyện thêm câu hỏi củng cố cho ${skill.skillKey} kèm lý do rõ ràng.`,
                            },
                            {
                                id: "option-c",
                                text: "Ẩn toàn bộ lịch sử làm bài của người học.",
                            },
                        ],
                        answerKey: "option-b",
                        explanation: `Khi chưa đủ dữ liệu hoặc còn lỗi ở ${skill.skillKey}, hệ thống cần giữ nguyên lộ trình nền và đề xuất ôn lại đúng kỹ năng đó.`,
                        primarySkillKey: skill.skillKey,
                    },
                ],
            };
        });

        return { skills, prerequisites, lessons };
    }
}

export class OpenAICompatibleGenerationAdapter implements CourseGenerationAdapter {
    public readonly provider: string;
    public readonly modelName: string;
    private readonly apiKey: string;
    private readonly baseUrl: string;

    constructor(config: {
        provider?: string;
        modelName: string;
        apiKey: string;
        baseUrl: string;
    }) {
        this.provider = config.provider ?? "openai-compatible";
        this.modelName = config.modelName;
        this.apiKey = config.apiKey;
        this.baseUrl = config.baseUrl.replace(/\/+$/, "");
    }

    public async generate(input: GenerationRequest): Promise<unknown> {
        const prompt = [
            "Generate a structured adaptive course JSON matching this EXACT schema (no extra keys):",
            "{",
            '  "skills": [{ "skillKey": "SK-01", "name": "Skill name", "description": "Optional" }],',
            '  "prerequisites": [{ "skillKey": "SK-02", "prerequisiteSkillKey": "SK-01" }],',
            '  "lessons": [{',
            '    "position": 1,',
            '    "title": "Lesson title",',
            '    "content": "Detailed lesson content in Vietnamese",',
            '    "blocks": { "sections": [{ "heading": "H1", "body": "Body" }], "takeaway": "Key point", "terms": [{ "term": "T1", "definition": "Def" }] },',
            '    "questions": [{',
            '      "type": "single_choice",',
            '      "prompt": "Question text",',
            '      "options": [{ "id": "option-a", "text": "A" }, { "id": "option-b", "text": "B" }],',
            '      "answerKey": "option-a",',
            '      "explanation": "Why A is correct",',
            '      "primarySkillKey": "SK-01"',
            "    }]",
            "  }]",
            "}",
            `Goal: ${input.learningGoal}`,
            `Level: ${input.targetLevel}`,
            `Lesson count: ${input.lessonCount}`,
            "Constraints: generate 3-4 questions per lesson; mix question types (single_choice, blank, short, match); sequential position 1..N; acyclic prerequisites DAG; for single_choice, answerKey must equal one option.id; for match, include \"pairs\": [{\"left\":\"Khái niệm A\",\"right\":\"Mô tả đầy đủ của A\"},{\"left\":\"Khái niệm B\",\"right\":\"Mô tả đầy đủ của B\"}] (at least 2 pairs, right must be meaningful text, never just 1/2/3); for blank, include ___ in prompt and only ask for a short keyword or number (1-3 words, no math fractions); put math formulas in single_choice.",
        ].join("\n");

        let response: Response;
        try {
            response = await fetch(`${this.baseUrl}/chat/completions`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${this.apiKey}`,
                },
                body: JSON.stringify({
                    model: this.modelName,
                    temperature: 0.2,
                    max_tokens: 16384,
                    ...((process.env.LLM_MODEL ?? "").includes("reasoner") ? {} : { response_format: { type: "json_object" } }),
                    messages: [
                        { role: "system", content: "Return strictly valid JSON only." },
                        { role: "user", content: prompt },
                    ],
                }),
                signal: AbortSignal.timeout(240_000),
            });
        } catch {
            throw new GenerationValidationError(
                "LLM_PROVIDER_ERROR",
                "LLM provider request failed",
            );
        }

        if (!response.ok) {
            const errBody = typeof response.text === "function" ? await response.text().catch(() => "") : "";
            console.warn(`[generation-adapter] LLM provider HTTP ${response.status}: ${errBody.slice(0, 300)}`);
            throw new GenerationValidationError(
                "LLM_PROVIDER_ERROR",
                `LLM provider returned HTTP ${response.status}`,
            );
        }

        const payload = (await response.json()) as {
            choices?: Array<{ message?: { content?: string } }>;
        };
        const content = payload.choices?.[0]?.message?.content;
        if (!content) {
            console.warn("[generation-adapter] LLM provider returned empty content");
            throw new GenerationValidationError(
                "INVALID_GENERATION_OUTPUT",
                "LLM provider returned empty content",
            );
        }

        try {
            const cleanJson = content.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
            return JSON.parse(cleanJson);
        } catch {
            console.warn("[generation-adapter] LLM provider returned non-JSON output:", content.slice(0, 200));
            throw new GenerationValidationError(
                "INVALID_GENERATION_OUTPUT",
                "LLM provider returned non-JSON output",
            );
        }
    }
}

let testAdapterOverride: CourseGenerationAdapter | null = null;

export function setGenerationAdapterForTests(adapter: CourseGenerationAdapter | null): void {
    testAdapterOverride = adapter;
}

export function resolveGenerationAdapter(): CourseGenerationAdapter {
    if (testAdapterOverride) {
        return testAdapterOverride;
    }

    const apiKey = process.env.LLM_API_KEY?.trim();
    if (apiKey) {
        return new OpenAICompatibleGenerationAdapter({
            provider: process.env.LLM_PROVIDER?.trim() || "openai-compatible",
            modelName: process.env.LLM_MODEL?.trim() || "gpt-4o-mini",
            apiKey,
            baseUrl: process.env.LLM_BASE_URL?.trim() || "https://api.openai.com/v1",
        });
    }

    return new MockCourseGenerationAdapter();
}

