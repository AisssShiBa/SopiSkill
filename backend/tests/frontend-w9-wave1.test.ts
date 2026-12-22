import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loadLesson } from "../../frontend/src/features/courses/api";
import { generateIdempotencyKey, submitQuestionAttempt } from "../../frontend/src/features/learning/api";
import {
    loadMeStats,
    loadNotifications,
    markAllNotificationsRead,
} from "../../frontend/src/features/profile/api";
import { ApiError, updateMe } from "../../frontend/src/shared/api/client";
import { clearAccessToken, setAccessToken } from "../../frontend/src/shared/auth/tokenStore";
import {
    evaluateMathExpression,
    sampleFunctionPoints,
} from "../../frontend/src/shared/ui/mathExpression";

const userId = "11111111-1111-4111-8111-111111111101";
const courseId = "22222222-2222-4222-8222-222222222201";
const lessonId = "33333333-3333-4333-8333-333333333301";
const skillId = "44444444-4444-4444-8444-444444444401";
const questionId = "66666666-6666-4666-8666-666666666601";
const questionVersionId = "77777777-7777-4777-8777-777777777701";
const attempt1Id = "88888888-8888-4888-8888-888888888801";
const attempt2Id = "88888888-8888-4888-8888-888888888802";
const notif1Id = "99999999-9999-4999-8999-999999999901";
const notif2Id = "99999999-9999-4999-8999-999999999902";
const timestamp = "2026-12-22T07:00:00.000Z";

function jsonResponse(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
    });
}

describe("W9 Wave 1 frontend clients, zero-eval plot & 2-try hint", () => {
    beforeEach(() => {
        clearAccessToken();
        setAccessToken("test-access-token", 900);
        vi.stubGlobal("document", { cookie: "" });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it("evaluates math expressions without eval and blocks unsafe input", () => {
        expect(evaluateMathExpression("a*x^2 + 2x - 1", { a: 3, x: 2 })).toBe(15);
        expect(evaluateMathExpression("sin(pi / 2) + cos(0)", {})).toBeCloseTo(2, 6);
        expect(evaluateMathExpression("sqrt(abs(-16))", {})).toBe(4);

        expect(() => evaluateMathExpression("eval(1)", {})).toThrow();
        expect(() => evaluateMathExpression("process.exit(1)", {})).toThrow();
        expect(() => evaluateMathExpression("1; alert(1)", {})).toThrow();

        const sampled = sampleFunctionPoints("a*x^2", [-2, 2], { a: 1 }, 40);
        expect(sampled.error).toBeNull();
        expect(sampled.segments.length).toBe(1);
        expect(sampled.segments[0].length).toBe(41);
    });

    it("parses 2-Try Hint QUIZ-02 responses (try 1 hidden, try 2 revealed with keyPointChecks)", async () => {
        vi.spyOn(globalThis, "fetch")
            .mockResolvedValueOnce(jsonResponse({
                data: {
                    attemptId: attempt1Id,
                    questionId,
                    questionVersionId,
                    isCorrect: false,
                    correctOptionId: null,
                    explanation: null,
                    feedback: "Gợi ý: hãy kiểm tra lại thao tác pop ở đỉnh Stack.",
                    skill: { id: skillId, skillKey: "KC-01", name: "Stack" },
                    masteryStatus: "learning",
                    attemptNumber: 1,
                    solutionRevealed: false,
                    submittedAt: timestamp,
                },
            }, 201))
            .mockResolvedValueOnce(jsonResponse({
                data: {
                    attemptId: attempt2Id,
                    questionId,
                    questionVersionId,
                    isCorrect: false,
                    correctOptionId: "option-a",
                    explanation: "Pop luôn lấy phần tử vừa được push sau cùng.",
                    feedback: "Chưa đúng ở lần thử 2. Xem đáp án chuẩn bên dưới.",
                    skill: { id: skillId, skillKey: "KC-01", name: "Stack" },
                    masteryStatus: "needs_review",
                    attemptNumber: 2,
                    solutionRevealed: true,
                    keyPointChecks: [
                        { label: "Nhắc đến nguyên tắc LIFO", matched: false },
                        { label: "Độ phức tạp O(1)", matched: true },
                    ],
                    submittedAt: timestamp,
                },
            }, 201));

        const try1 = await submitQuestionAttempt(
            questionId,
            { questionVersionId, selectedOptionId: "option-b" },
            generateIdempotencyKey(),
        );
        expect(try1.attemptNumber).toBe(1);
        expect(try1.solutionRevealed).toBe(false);
        expect(try1.correctOptionId).toBeNull();

        const try2 = await submitQuestionAttempt(
            questionId,
            { questionVersionId, selectedOptionId: "option-c" },
            generateIdempotencyKey(),
        );
        expect(try2.attemptNumber).toBe(2);
        expect(try2.solutionRevealed).toBe(true);
        expect(try2.keyPointChecks).toHaveLength(2);
    });

    it("loads Lesson with Wave 1 codeExamples & plots and preserves null blocks fallback", async () => {
        vi.spyOn(globalThis, "fetch")
            .mockResolvedValueOnce(jsonResponse({
                data: {
                    id: lessonId,
                    courseId,
                    title: "Hàm bậc hai và đồ thị",
                    position: 1,
                    content: "Nội dung bài học",
                    blocks: {
                        sections: [{ heading: "Định nghĩa", body: "Hàm số $f(x)=ax^2$" }],
                        takeaway: "Hệ số a quyết định bề lõm parabol.",
                        terms: [{ term: "Parabol", definition: "Đồ thị hàm bậc hai." }],
                        codeExamples: [
                            { title: "Tính f(x)", language: "ts", code: "const f = (x: number) => x * x;" },
                        ],
                        plots: [
                            {
                                title: "Parabol y = a*x^2",
                                expression: "a*x^2",
                                xRange: [-4, 4],
                                params: [{ name: "a", min: -3, max: 3, defaultValue: 1 }],
                            },
                        ],
                    },
                },
            }))
            .mockResolvedValueOnce(jsonResponse({
                data: {
                    id: lessonId,
                    courseId,
                    title: "Bài cũ",
                    position: 2,
                    content: "Chỉ có content thuần.",
                    blocks: null,
                },
            }));

        const richLesson = await loadLesson(lessonId);
        expect(richLesson.blocks?.codeExamples).toHaveLength(1);
        expect(richLesson.blocks?.plots).toHaveLength(1);

        const legacyLesson = await loadLesson(lessonId);
        expect(legacyLesson.blocks).toBeNull();
        expect(legacyLesson.content).toBe("Chỉ có content thuần.");
    });

    it("updates displayName via PATCH /auth/me and loads live /me/stats & /notifications", async () => {
        const fetchMock = vi.spyOn(globalThis, "fetch")
            .mockResolvedValueOnce(jsonResponse({
                data: {
                    id: userId,
                    email: "huu@sopiskill.local",
                    displayName: "Nguyễn Hữu",
                    createdAt: timestamp,
                },
            }))
            .mockResolvedValueOnce(jsonResponse({
                data: {
                    streakDays: 5,
                    totalXp: 420,
                    accuracyPercent: 86,
                    totalAttempts: 14,
                    milestonesEarned: 2,
                    milestonesTotal: 4,
                    weekActivity: [
                        { date: "2026-12-22", dayOfWeek: 2, xpEarned: 90, isToday: true },
                    ],
                    milestones: [
                        { id: "m1", title: "Hoàn thành bài học đầu tiên", earned: true },
                    ],
                },
            }))
            .mockResolvedValueOnce(jsonResponse({
                data: [
                    { id: notif1Id, title: "Kỹ năng cần ôn lại", body: "Ôn lại KC-01", actionUrl: "/review", readAt: null, createdAt: timestamp },
                    { id: notif2Id, title: "Khóa học sẵn sàng", body: "Bài 1 đã mở", actionUrl: `/course/${courseId}`, readAt: timestamp, createdAt: timestamp },
                ],
                meta: { page: 1, limit: 20, total: 2, totalPages: 1 },
            }))
            .mockResolvedValueOnce(new Response(null, { status: 204 }));

        await expect(updateMe({ displayName: "   " })).rejects.toMatchObject({
            name: "ApiError",
            status: 400,
            code: "INVALID_INPUT",
        } satisfies Partial<ApiError>);

        const updated = await updateMe({ displayName: "  Nguyễn Hữu  " });
        expect(updated.displayName).toBe("Nguyễn Hữu");
        expect(fetchMock).toHaveBeenNthCalledWith(
            1,
            "/api/v1/auth/me",
            expect.objectContaining({ method: "PATCH" }),
        );

        const stats = await loadMeStats();
        expect(stats.streakDays).toBe(5);
        expect(stats.totalXp).toBe(420);

        const inbox = await loadNotifications(1);
        expect(inbox.items).toHaveLength(2);
        expect(inbox.unreadCount).toBe(1);

        await markAllNotificationsRead();
        expect(fetchMock).toHaveBeenLastCalledWith(
            "/api/v1/notifications/read-all",
            expect.objectContaining({ method: "POST" }),
        );
    });
});
