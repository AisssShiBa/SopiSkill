import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
    buildSkillDisplayList,
    findLessonForSkill,
    resolveTargetSkill,
} from "../../frontend/src/features/learning/adaptiveDisplay";
import {
    generateIdempotencyKey,
    loadCourseAdaptiveOverview,
    loadCourseSkillGraph,
    loadLearnerState,
    loadLessonQuestions,
    loadNextAction,
    submitQuestionAttempt,
} from "../../frontend/src/features/learning/api";
import { ApiError } from "../../frontend/src/shared/api/client";
import { clearAccessToken, setAccessToken } from "../../frontend/src/shared/auth/tokenStore";

const courseId = "22222222-2222-4222-8222-222222222201";
const lesson1Id = "33333333-3333-4333-8333-333333333301";
const lesson2Id = "33333333-3333-4333-8333-333333333302";
const skill1Id = "44444444-4444-4444-8444-444444444401";
const skill2Id = "44444444-4444-4444-8444-444444444402";
const mappingId = "55555555-5555-4555-8555-555555555501";
const questionId = "66666666-6666-4666-8666-666666666601";
const questionVersionId = "77777777-7777-4777-8777-777777777701";
const attemptId = "88888888-8888-4888-8888-888888888801";
const decisionId = "99999999-9999-4999-8999-999999999901";
const requestId = "550e8400-e29b-41d4-a716-446655440011";
const timestamp = "2026-12-17T12:00:00.000Z";

function jsonResponse(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
    });
}

function errorResponse(status: number, code: string, message: string): Response {
    return jsonResponse({ error: { code, message, details: null, requestId } }, status);
}

describe("frontend adaptive & quiz client", () => {
    beforeEach(() => {
        clearAccessToken();
        setAccessToken("test-access-token", 900);
        vi.stubGlobal("document", { cookie: "" });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it("loads KC-01 skill graph and QUIZ-01 public questions with Bearer auth", async () => {
        const fetchMock = vi.spyOn(globalThis, "fetch")
            .mockResolvedValueOnce(jsonResponse({
                data: {
                    courseId,
                    mappingVersionId: mappingId,
                    mappingVersionNumber: 1,
                    skills: [
                        { id: skill1Id, skillKey: "KC-LL-01", name: "Node & Pointer" },
                        { id: skill2Id, skillKey: "KC-LL-02", name: "Traversal" },
                    ],
                    prerequisites: [{ skillId: skill2Id, prerequisiteSkillId: skill1Id }],
                },
            }))
            .mockResolvedValueOnce(jsonResponse({
                data: [
                    {
                        id: questionId,
                        questionVersionId,
                        versionNumber: 1,
                        type: "single_choice",
                        prompt: "Một Node chứa gì?",
                        options: [
                            { id: "option-a", text: "Dữ liệu và con trỏ next" },
                            { id: "option-b", text: "Chỉ số mảng" },
                        ],
                    },
                ],
            }));

        const graph = await loadCourseSkillGraph(courseId);
        const questions = await loadLessonQuestions(lesson1Id);

        expect(graph.skills).toHaveLength(2);
        expect(graph.prerequisites).toHaveLength(1);
        expect(questions).toHaveLength(1);
        expect(fetchMock).toHaveBeenNthCalledWith(
            1,
            `/api/v1/courses/${courseId}/skills`,
            expect.objectContaining({ method: "GET" }),
        );
        expect(fetchMock).toHaveBeenNthCalledWith(
            2,
            `/api/v1/lessons/${lesson1Id}/questions`,
            expect.objectContaining({ method: "GET" }),
        );
    });

    it("submits QUIZ-02 with graded answer/explanation and supports idempotent retries", async () => {
        const idempotencyKey = generateIdempotencyKey();
        expect(idempotencyKey).toMatch(
            /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
        );

        const fetchMock = vi.spyOn(globalThis, "fetch")
            .mockResolvedValueOnce(jsonResponse({
                data: {
                    attemptId,
                    questionId,
                    questionVersionId,
                    isCorrect: true,
                    correctOptionId: "option-a",
                    explanation: "Mỗi Node lưu dữ liệu và con trỏ next.",
                    feedback: "Bạn đã chọn đúng.",
                    skill: { id: skill1Id, skillKey: "KC-LL-01", name: "Node & Pointer" },
                    masteryStatus: "insufficient_data",
                    submittedAt: timestamp,
                },
            }, 201))
            .mockResolvedValueOnce(
                errorResponse(409, "IDEMPOTENCY_CONFLICT", "Mã lần nộp đã được dùng cho nội dung khác"),
            );

        const result = await submitQuestionAttempt(
            questionId,
            { questionVersionId, selectedOptionId: "option-a" },
            idempotencyKey,
        );

        expect(result).toMatchObject({
            isCorrect: true,
            correctOptionId: "option-a",
            explanation: "Mỗi Node lưu dữ liệu và con trỏ next.",
        });
        const [, requestInit] = fetchMock.mock.calls[0];
        const sentHeaders = requestInit?.headers as Headers;
        expect(sentHeaders.get("Authorization")).toBe("Bearer test-access-token");
        expect(sentHeaders.get("Idempotency-Key")).toBe(idempotencyKey);

        await expect(
            submitQuestionAttempt(
                questionId,
                { questionVersionId, selectedOptionId: "option-b" },
                idempotencyKey,
            ),
        ).rejects.toMatchObject({
            name: "ApiError",
            status: 409,
            code: "IDEMPOTENCY_CONFLICT",
        } satisfies Partial<ApiError>);
    });

    it("loads LEARN-01 and ADAPT-01 (including null and mapping 409 fallback)", async () => {
        vi.spyOn(globalThis, "fetch")
            .mockResolvedValueOnce(jsonResponse({
                data: {
                    courseId,
                    modelType: "rule_based",
                    modelVersion: "rule-v1",
                    skills: [
                        { skillId: skill1Id, skillKey: "KC-LL-01", name: "Node & Pointer", status: "proficient", updatedAt: timestamp },
                    ],
                },
            }))
            .mockResolvedValueOnce(jsonResponse({ data: null }));

        const state = await loadLearnerState(courseId);
        const emptyDecision = await loadNextAction(courseId);
        expect(state.skills[0].status).toBe("proficient");
        expect(emptyDecision).toBeNull();

        vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
            const url = String(input);
            if (url.endsWith("/skills")) {
                return Promise.resolve(errorResponse(409, "MAPPING_NOT_APPROVED", "Khóa học chưa có bản đồ kỹ năng được duyệt"));
            }
            if (url.endsWith("/learner-state")) {
                return Promise.resolve(jsonResponse({
                    data: {
                        courseId,
                        modelType: "rule_based",
                        modelVersion: "rule-v1",
                        skills: [],
                    },
                }));
            }
            return Promise.resolve(jsonResponse({
                data: {
                    id: decisionId,
                    courseId,
                    action: "next_lesson",
                    targetSkillId: skill2Id,
                    reasonCode: "PREREQUISITES_MASTERED",
                    message: "Bạn đã thành thạo các kỹ năng cần học trước Traversal.",
                    policyVersion: "adaptive-v1",
                    createdAt: timestamp,
                },
            }));
        });

        const overview = await loadCourseAdaptiveOverview(courseId);
        expect(overview.skillGraph).toBeNull();
        expect(overview.mappingNotice).toContain("chưa có bản đồ kỹ năng");
        expect(overview.nextAction?.reasonCode).toBe("PREREQUISITES_MASTERED");
    });

    it("combines skill graph with learner mastery and resolves recommended lesson", () => {
        const skillList = buildSkillDisplayList(
            {
                courseId,
                mappingVersionId: mappingId,
                mappingVersionNumber: 1,
                skills: [
                    { id: skill1Id, skillKey: "KC-LL-01", name: "Node & Pointer" },
                    { id: skill2Id, skillKey: "KC-LL-02", name: "Traversal" },
                ],
                prerequisites: [{ skillId: skill2Id, prerequisiteSkillId: skill1Id }],
            },
            {
                courseId,
                modelType: "rule_based",
                modelVersion: "rule-v1",
                skills: [
                    { skillId: skill1Id, skillKey: "KC-LL-01", name: "Node & Pointer", status: "proficient", updatedAt: timestamp },
                    { skillId: skill2Id, skillKey: "KC-LL-02", name: "Traversal", status: "needs_review", updatedAt: timestamp },
                ],
            },
        );

        expect(skillList[1].prerequisites.map((p) => p.skillKey)).toEqual(["KC-LL-01"]);
        const target = resolveTargetSkill(
            {
                id: decisionId,
                courseId,
                action: "review_skill",
                targetSkillId: skill2Id,
                reasonCode: "RECENT_ERRORS",
                message: "Nên ôn lại Traversal vì hai lượt làm gần nhất đều sai.",
                policyVersion: "adaptive-v1",
                createdAt: timestamp,
            },
            skillList,
        );
        expect(target?.skillKey).toBe("KC-LL-02");

        const lessons = [
            { id: lesson1Id, courseId, title: "Bài 1: Cấu trúc Node", position: 1 },
            { id: lesson2Id, courseId, title: "Bài 2: Duyệt danh sách liên kết (Traversal)", position: 2 },
        ];
        expect(findLessonForSkill(target, skillList, lessons)?.id).toBe(lesson2Id);
    });
});

