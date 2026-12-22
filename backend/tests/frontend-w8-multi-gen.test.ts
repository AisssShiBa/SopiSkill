import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { QuestionPublicDTO } from "@sopiskill/shared";

import { approveCourse, getGenerationJob } from "../../frontend/src/features/courses/api";
import {
    generateIdempotencyKey,
    loadLessonQuestions,
    submitQuestionAttempt,
} from "../../frontend/src/features/learning/api";
import {
    buildQuizAttemptPayload,
    createInitialAnswerDraft,
    formatCorrectAnswerLines,
} from "../../frontend/src/features/learning/quizSubmission";
import { clearAccessToken, setAccessToken } from "../../frontend/src/shared/auth/tokenStore";

const courseId = "22222222-2222-4222-8222-222222222201";
const lessonId = "33333333-3333-4333-8333-333333333301";
const skillId = "44444444-4444-4444-8444-444444444401";
const mappingId = "55555555-5555-4555-8555-555555555501";
const jobId = "55555555-5555-4555-8555-555555555599";
const qBlankId = "66666666-6666-4666-8666-666666666611";
const qShortId = "66666666-6666-4666-8666-666666666612";
const qMatchId = "66666666-6666-4666-8666-666666666613";
const qvBlankId = "77777777-7777-4777-8777-777777777711";
const qvShortId = "77777777-7777-4777-8777-777777777712";
const qvMatchId = "77777777-7777-4777-8777-777777777713";
const attemptId = "88888888-8888-4888-8888-888888888811";
const timestamp = "2026-12-22T09:00:00.000Z";

function jsonResponse(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
    });
}

const blankQuestion: QuestionPublicDTO = {
    id: qBlankId,
    questionVersionId: qvBlankId,
    versionNumber: 1,
    type: "blank",
    prompt: "Điền độ phức tạp thời gian",
    promptPayload: {
        template: "Truy cập phần tử đầu danh sách liên kết mất ___ và duyệt toàn bộ mất ___.",
        blankCount: 2,
    },
};

const shortQuestion: QuestionPublicDTO = {
    id: qShortId,
    questionVersionId: qvShortId,
    versionNumber: 1,
    type: "short",
    prompt: "Nêu điều kiện dừng khi duyệt danh sách liên kết đơn.",
    promptPayload: { maxLength: 120 },
};

const matchQuestion: QuestionPublicDTO = {
    id: qMatchId,
    questionVersionId: qvMatchId,
    versionNumber: 1,
    type: "match",
    prompt: "Ghép cấu trúc dữ liệu với đặc trưng",
    promptPayload: {
        left: [
            { id: "l1", text: "Stack" },
            { id: "l2", text: "Queue" },
        ],
        right: [
            { id: "r1", text: "FIFO" },
            { id: "r2", text: "LIFO" },
        ],
    },
};

describe("W8 frontend multi-question & proposal client", () => {
    beforeEach(() => {
        clearAccessToken();
        setAccessToken("test-access-token", 900);
        vi.stubGlobal("document", { cookie: "" });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it("validates blank, short, and match drafts before QUIZ-02 submission", () => {
        const emptyBlank = createInitialAnswerDraft(blankQuestion);
        expect(buildQuizAttemptPayload(blankQuestion, emptyBlank).ok).toBe(false);

        const validBlank = buildQuizAttemptPayload(blankQuestion, {
            ...emptyBlank,
            blankValues: [" O(1) ", "O(n)"],
        });
        expect(validBlank).toEqual({
            ok: true,
            payload: {
                questionVersionId: qvBlankId,
                answer: { type: "blank", values: ["O(1)", "O(n)"] },
            },
        });

        const emptyShort = createInitialAnswerDraft(shortQuestion);
        expect(buildQuizAttemptPayload(shortQuestion, emptyShort).ok).toBe(false);
        expect(
            buildQuizAttemptPayload(shortQuestion, { ...emptyShort, shortText: "a".repeat(121) }).ok,
        ).toBe(false);
        expect(
            buildQuizAttemptPayload(shortQuestion, { ...emptyShort, shortText: "  current === null  " }),
        ).toEqual({
            ok: true,
            payload: {
                questionVersionId: qvShortId,
                answer: { type: "short", text: "current === null" },
            },
        });

        const incompleteMatch = createInitialAnswerDraft(matchQuestion);
        expect(
            buildQuizAttemptPayload(matchQuestion, { ...incompleteMatch, matchPairs: { l1: "r2" } }).ok,
        ).toBe(false);
        expect(
            buildQuizAttemptPayload(matchQuestion, {
                ...incompleteMatch,
                matchPairs: { l1: "r2", l2: "r1" },
            }),
        ).toEqual({
            ok: true,
            payload: {
                questionVersionId: qvMatchId,
                answer: {
                    type: "match",
                    pairs: [
                        { leftId: "l1", rightId: "r2" },
                        { leftId: "l2", rightId: "r1" },
                    ],
                },
            },
        });
    });

    it("loads multi-type questions, submits QUIZ-02, and formats correctAnswer for each type", async () => {
        const fetchMock = vi.spyOn(globalThis, "fetch")
            .mockResolvedValueOnce(jsonResponse({ data: [blankQuestion, shortQuestion, matchQuestion] }))
            .mockResolvedValueOnce(jsonResponse({
                data: {
                    attemptId,
                    questionId: qMatchId,
                    questionVersionId: qvMatchId,
                    isCorrect: true,
                    correctOptionId: null,
                    explanation: "Stack theo LIFO, Queue theo FIFO.",
                    feedback: "Chính xác!",
                    skill: { id: skillId, skillKey: "KC-DS-01", name: "Stack & Queue" },
                    masteryStatus: "learning",
                    questionType: "match",
                    correctAnswer: {
                        type: "match",
                        pairs: [
                            { leftId: "l1", rightId: "r2" },
                            { leftId: "l2", rightId: "r1" },
                        ],
                    },
                    submittedAt: timestamp,
                },
            }, 201));

        const questions = await loadLessonQuestions(lessonId);
        expect(questions.map(q => q.type)).toEqual(["blank", "short", "match"]);

        const key = generateIdempotencyKey();
        const result = await submitQuestionAttempt(
            qMatchId,
            {
                questionVersionId: qvMatchId,
                answer: {
                    type: "match",
                    pairs: [
                        { leftId: "l1", rightId: "r2" },
                        { leftId: "l2", rightId: "r1" },
                    ],
                },
            },
            key,
        );

        expect(result.questionType).toBe("match");
        expect(formatCorrectAnswerLines(matchQuestion, result)).toEqual([
            "Stack → LIFO",
            "Queue → FIFO",
        ]);
        expect(
            formatCorrectAnswerLines(blankQuestion, {
                ...result,
                questionType: "blank",
                correctAnswer: { type: "blank", answers: [["O(1)", "hằng số"], ["O(n)"]] },
            }),
        ).toEqual(["Chỗ trống 1: O(1) / hằng số", "Chỗ trống 2: O(n)"]);

        const [, sendInit] = fetchMock.mock.calls[1];
        expect((sendInit?.headers as Headers).get("Idempotency-Key")).toBe(key);
    });

    it("parses GEN-02 proposal and GEN-03 Lesson-1-First rolling approval status", async () => {
        vi.spyOn(globalThis, "fetch")
            .mockResolvedValueOnce(jsonResponse({
                data: {
                    jobId,
                    courseId,
                    status: "succeeded",
                    progress: 100,
                    finishedAt: timestamp,
                    proposal: {
                        lessons: [
                            { position: 1, title: "Bài 1: Ngăn xếp", summary: "Khái niệm LIFO và thao tác push/pop." },
                            { position: 2, title: "Bài 2: Hàng đợi", summary: "Khái niệm FIFO và ứng dụng BFS." },
                        ],
                        skills: [
                            { skillKey: "KC-01", name: "Stack", prerequisites: [] },
                            { skillKey: "KC-02", name: "Queue", prerequisites: ["KC-01"] },
                        ],
                    },
                },
            }))
            .mockResolvedValueOnce(jsonResponse({
                data: {
                    courseId,
                    status: "generating",
                    approvedMappingVersionId: mappingId,
                    lessonProgress: { ready: 1, total: 2 },
                },
            }));

        const job = await getGenerationJob(jobId);
        expect(job.proposal?.lessons).toHaveLength(2);
        expect(job.proposal?.skills[1].prerequisites).toEqual(["KC-01"]);

        const approved = await approveCourse(courseId);
        expect(approved.status).toBe("generating");
        expect(approved.lessonProgress).toEqual({ ready: 1, total: 2 });
    });
});
