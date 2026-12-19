import { afterEach, describe, expect, it, vi } from "vitest";

import {
    GenerationValidationError,
    MockCourseGenerationAdapter,
    OpenAICompatibleGenerationAdapter,
    validateGeneratedCourseOutput,
} from "../src/services/generation-adapter.js";

describe("generation-adapter – structured output & DAG validation", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("MockCourseGenerationAdapter generates valid lessons, DAG chain and mapped questions", async () => {
        const adapter = new MockCourseGenerationAdapter();
        expect(adapter.provider).toBe("mock");
        expect(adapter.modelName).toBe("sopiskill-structured-fixture-v1");

        const raw = await adapter.generate({
            learningGoal: "Hiểu và thao tác danh sách liên kết đơn trong C++",
            targetLevel: "intermediate",
            lessonCount: 4,
        });

        const validated = validateGeneratedCourseOutput(raw, 4);
        expect(validated.skills).toHaveLength(4);
        expect(validated.prerequisites).toHaveLength(3);
        expect(validated.lessons.map((l) => l.position)).toEqual([1, 2, 3, 4]);
        for (const lesson of validated.lessons) {
            expect(lesson.questions.length).toBeGreaterThanOrEqual(1);
            for (const q of lesson.questions) {
                expect(q.options.some((opt) => opt.id === q.answerKey)).toBe(true);
            }
        }
    });

    it("rejects output failing Zod schema (missing answerKey option or extra fields)", async () => {
        const adapter = new MockCourseGenerationAdapter();
        const valid = await adapter.generate({
            learningGoal: "Graph Traversal",
            targetLevel: "beginner",
            lessonCount: 1,
        });

        const badAnswer = structuredClone(valid);
        badAnswer.lessons[0].questions[0].answerKey = "option-nonexistent";
        expect(() => validateGeneratedCourseOutput(badAnswer, 1)).toThrowError(GenerationValidationError);

        const wrongCount = structuredClone(valid);
        expect(() => validateGeneratedCourseOutput(wrongCount, 2)).toThrowError(GenerationValidationError);
    });

    it("rejects generated skill prerequisite cycles and self-loops", async () => {
        const adapter = new MockCourseGenerationAdapter();
        const valid = await adapter.generate({
            learningGoal: "Recursion",
            targetLevel: "advanced",
            lessonCount: 2,
        });

        const cyclic = structuredClone(valid);
        cyclic.prerequisites.push({
            skillKey: "KC-GEN-01",
            prerequisiteSkillKey: "KC-GEN-02",
        });

        expect(() => validateGeneratedCourseOutput(cyclic, 2)).toThrowError(
            expect.objectContaining({ code: "INVALID_SKILL_GRAPH" }),
        );
    });

    it("rejects questions referencing an undefined primarySkillKey or non-sequential lesson positions", async () => {
        const adapter = new MockCourseGenerationAdapter();
        const valid = await adapter.generate({
            learningGoal: "Binary Tree",
            targetLevel: "beginner",
            lessonCount: 2,
        });

        const missingSkill = structuredClone(valid);
        missingSkill.lessons[0].questions[0].primarySkillKey = "KC-UNKNOWN";
        expect(() => validateGeneratedCourseOutput(missingSkill, 2)).toThrowError(
            expect.objectContaining({ code: "INCOMPLETE_QUESTION_MAPPING" }),
        );

        const gapPosition = structuredClone(valid);
        gapPosition.lessons[1].position = 3;
        expect(() => validateGeneratedCourseOutput(gapPosition, 2)).toThrowError(
            expect.objectContaining({ code: "INVALID_GENERATION_OUTPUT" }),
        );
    });

    it("OpenAICompatibleGenerationAdapter parses JSON response and handles provider failures", async () => {
        const mockAdapter = new MockCourseGenerationAdapter();
        const samplePayload = await mockAdapter.generate({
            learningGoal: "Dynamic Programming",
            targetLevel: "beginner",
            lessonCount: 1,
        });

        vi.stubGlobal(
            "fetch",
            vi.fn().mockResolvedValue({
                ok: true,
                json: async () => ({
                    choices: [{ message: { content: JSON.stringify(samplePayload) } }],
                }),
            }),
        );

        const llm = new OpenAICompatibleGenerationAdapter({
            provider: "openai-compatible",
            modelName: "gpt-4o-mini",
            apiKey: "test-key",
            baseUrl: "https://api.example.test/v1",
        });
        const parsed = validateGeneratedCourseOutput(
            await llm.generate({ learningGoal: "Dynamic Programming", targetLevel: "beginner", lessonCount: 1 }),
            1,
        );
        expect(parsed.lessons).toHaveLength(1);

        vi.stubGlobal(
            "fetch",
            vi.fn().mockResolvedValue({
                ok: false,
                status: 503,
            }),
        );
        await expect(
            llm.generate({ learningGoal: "Dynamic Programming", targetLevel: "beginner", lessonCount: 1 }),
        ).rejects.toMatchObject({ code: "LLM_PROVIDER_ERROR" });
    });
});

