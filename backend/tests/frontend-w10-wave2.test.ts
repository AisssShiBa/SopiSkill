import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { QuestionPublicDTO } from "@sopiskill/shared";

import {
    generateIdempotencyKey,
    loadDueReviews,
    loadKnowledgeMap,
    loadKnowledgeMapOverview,
    submitReviewCard,
} from "../../frontend/src/features/learning/api";
import {
    buildQuizAttemptPayload,
    buildReviewSubmitPayload,
    createInitialAnswerDraft,
} from "../../frontend/src/features/learning/quizSubmission";
import { ApiError } from "../../frontend/src/shared/api/client";
import { clearAccessToken, setAccessToken } from "../../frontend/src/shared/auth/tokenStore";

const courseId = "22222222-2222-4222-8222-222222222201";
const lesson1Id = "33333333-3333-4333-8333-333333333301";
const lesson2Id = "33333333-3333-4333-8333-333333333302";
const skill1Id = "44444444-4444-4444-8444-444444444401";
const skill2Id = "44444444-4444-4444-8444-444444444402";
const cardId = "55555555-5555-4555-8555-555555555510";
const questionId = "66666666-6666-4666-8666-666666666610";
const qv1Id = "77777777-7777-4777-8777-777777777710";
const qv2Id = "77777777-7777-4777-8777-777777777720";
const requestId = "550e8400-e29b-41d4-a716-446655440077";
const timestamp = "2026-12-23T08:00:00.000Z";
const nextDue = "2026-12-30T08:00:00.000Z";

function jsonResponse(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
    });
}

function errorResponse(status: number, code: string, message: string): Response {
    return jsonResponse({ error: { code, message, details: null, requestId } }, status);
}

const singleChoiceQuestion: QuestionPublicDTO = {
    id: questionId,
    questionVersionId: qv1Id,
    versionNumber: 1,
    type: "single_choice",
    prompt: "Cấu trúc nào hoạt động theo LIFO?",
    options: [
        { id: "option-a", text: "Stack" },
        { id: "option-b", text: "Queue" },
    ],
};

describe("W10 Wave 2 frontend review, OLM knowledge map & quiz durationMs", () => {
    beforeEach(() => {
        clearAccessToken();
        setAccessToken("test-access-token", 900);
        vi.stubGlobal("document", { cookie: "" });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it("attaches clamped durationMs and hintMode='two_try' for Quiz and Review payloads", () => {
        const draft = {
            ...createInitialAnswerDraft(singleChoiceQuestion),
            selectedOptionId: "option-a",
        };

        const quizPayload = buildQuizAttemptPayload(singleChoiceQuestion, draft, {
            durationMs: 3420.6,
            hintMode: "two_try",
        });
        expect(quizPayload).toEqual({
            ok: true,
            payload: {
                questionVersionId: qv1Id,
                selectedOptionId: "option-a",
                durationMs: 3421,
                hintMode: "two_try",
            },
        });

        const clampedQuiz = buildQuizAttemptPayload(singleChoiceQuestion, draft, {
            durationMs: 9_999_999,
            hintMode: "two_try",
        });
        expect(clampedQuiz.ok && clampedQuiz.payload.durationMs).toBe(3_600_000);

        const reviewPayload = buildReviewSubmitPayload(singleChoiceQuestion, draft, {
            durationMs: 2500,
            hintMode: "two_try",
        });
        expect(reviewPayload).toEqual({
            ok: true,
            payload: {
                answer: { selectedOptionId: "option-a" },
                durationMs: 2500,
                hintMode: "two_try",
            },
        });
    });

    it("loads FSRS-6 due review cards and submits Active Recall with Idempotency-Key", async () => {
        const key = generateIdempotencyKey();
        const fetchMock = vi.spyOn(globalThis, "fetch")
            .mockResolvedValueOnce(jsonResponse({
                data: [
                    {
                        cardId,
                        skillId: skill1Id,
                        skillName: "Stack (LIFO)",
                        state: "review",
                        dueAt: timestamp,
                        stability: 3.2,
                        difficulty: 4.5,
                        question: singleChoiceQuestion,
                    },
                ],
                meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
            }))
            .mockResolvedValueOnce(jsonResponse({
                data: {
                    correct: true,
                    rating: "good",
                    nextDueAt: nextDue,
                    stability: 5.4,
                    difficulty: 4.3,
                    scheduledDays: 7,
                    mistakeResolved: true,
                },
            }))
            .mockResolvedValueOnce(
                errorResponse(409, "IDEMPOTENCY_CONFLICT", "Mã ôn tập trùng với nội dung khác"),
            );

        const due = await loadDueReviews(1, 20);
        expect(due.data).toHaveLength(1);
        expect(due.data[0].state).toBe("review");

        const result = await submitReviewCard(
            cardId,
            { answer: { selectedOptionId: "option-a" }, durationMs: 2800, hintMode: "two_try" },
            key,
        );
        expect(result).toMatchObject({
            correct: true,
            rating: "good",
            scheduledDays: 7,
            mistakeResolved: true,
        });

        const [, submitInit] = fetchMock.mock.calls[1];
        expect((submitInit?.headers as Headers).get("Idempotency-Key")).toBe(key);

        await expect(
            submitReviewCard(cardId, { answer: { selectedOptionId: "option-b" } }, key),
        ).rejects.toMatchObject({
            name: "ApiError",
            status: 409,
            code: "IDEMPOTENCY_CONFLICT",
        } satisfies Partial<ApiError>);
    });

    it("loads OLM knowledge map (pHat, retrievability) and aggregates sorted openMistakes", async () => {
        vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
            const url = String(input);
            if (url.includes("/courses?page=1")) {
                return Promise.resolve(jsonResponse({
                    data: [
                        {
                            id: courseId,
                            title: "Cấu trúc dữ liệu",
                            status: "ready",
                            createdAt: timestamp,
                            progress: { completed: 1, total: 2, percent: 50 },
                            resumeLessonId: lesson2Id,
                        },
                    ],
                    meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
                }));
            }
            if (url.includes("/me/knowledge-map")) {
                return Promise.resolve(jsonResponse({
                    data: {
                        courseId,
                        modelType: "bayesian_fsrs6",
                        modelVersion: "fsrs6-v1",
                        skills: [
                            {
                                skillId: skill1Id,
                                skillKey: "KC-01",
                                name: "Stack",
                                courseId,
                                pHat: 0.84,
                                retrievability: 0.91,
                                masteryStatus: "proficient",
                                lastReviewAt: timestamp,
                                nextDueAt: nextDue,
                                openMistakes: [
                                    { questionVersionId: qv1Id, occurrenceCount: 1, lastWrongAt: "2026-12-22T08:00:00.000Z" },
                                ],
                            },
                            {
                                skillId: skill2Id,
                                skillKey: "KC-02",
                                name: "Queue",
                                courseId,
                                pHat: 0.42,
                                retrievability: 0.55,
                                masteryStatus: "needs_review",
                                lastReviewAt: timestamp,
                                nextDueAt: timestamp,
                                openMistakes: [
                                    { questionVersionId: qv2Id, occurrenceCount: 3, lastWrongAt: "2026-12-23T08:00:00.000Z" },
                                ],
                            },
                        ],
                    },
                }));
            }
            return Promise.resolve(jsonResponse({
                data: [
                    { id: lesson1Id, courseId, title: "Bài 1: Stack", position: 1 },
                    { id: lesson2Id, courseId, title: "Bài 2: Queue", position: 2 },
                ],
            }));
        });

        const single = await loadKnowledgeMap(courseId);
        expect(single.modelType).toBe("bayesian_fsrs6");
        expect(single.skills[0].pHat).toBe(0.84);

        const overview = await loadKnowledgeMapOverview();
        expect(overview.courses).toHaveLength(1);
        expect(overview.openMistakes).toHaveLength(2);
        expect(overview.openMistakes[0]).toMatchObject({
            skillKey: "KC-02",
            questionVersionId: qv2Id,
            occurrenceCount: 3,
            targetLessonId: lesson2Id,
        });
    });
});
