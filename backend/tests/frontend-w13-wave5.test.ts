import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loadLesson } from "../../frontend/src/features/courses/api";
import {
    generateIdempotencyKey,
    loadLessonQuestions,
} from "../../frontend/src/features/learning/api";
import { ApiError } from "../../frontend/src/shared/api/client";
import { clearAccessToken, setAccessToken } from "../../frontend/src/shared/auth/tokenStore";
import {
    createInMemoryOfflineDriver,
    setOfflineDriverForTests,
    setOfflineOwner,
} from "../../frontend/src/shared/offline/offlineDb";
import {
    enqueueOfflineQuizAttempt,
    listOfflineQuizQueue,
    syncOfflineQuizQueue,
} from "../../frontend/src/shared/offline/quizOfflineQueue";

const courseId = "22222222-2222-4222-8222-222222222201";
const lessonId = "33333333-3333-4333-8333-333333333301";
const questionId = "66666666-6666-4666-8666-666666666601";
const questionVersionId = "77777777-7777-4777-8777-777777777701";
const skillId = "44444444-4444-4444-8444-444444444401";
const attemptId = "88888888-8888-4888-8888-888888888801";
const timestamp = "2026-12-27T09:00:00.000Z";

function jsonResponse(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
    });
}

describe("W13 Wave 5 Offline PWA (IndexedDB lesson/quiz cache & offline Quiz queue)", () => {
    beforeEach(() => {
        clearAccessToken();
        setAccessToken("test-access-token", 900);
        setOfflineDriverForTests(createInMemoryOfflineDriver());
        vi.stubGlobal("document", { cookie: "" });
        vi.stubGlobal("navigator", { onLine: true });
    });

    afterEach(() => {
        setOfflineDriverForTests(null);
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it("does not replay the previous account's pending quiz", async () => {
        setOfflineOwner("owner-a");
        await enqueueOfflineQuizAttempt({
            questionId, lessonId, idempotencyKey: generateIdempotencyKey(),
            payload: { questionVersionId, selectedOptionId: "a" },
        });
        expect(await listOfflineQuizQueue()).toHaveLength(1);
        setOfflineOwner("owner-b");
        const send = vi.fn();
        await syncOfflineQuizQueue(send);
        expect(send).not.toHaveBeenCalled();
        expect(await listOfflineQuizQueue()).toHaveLength(0);
        setOfflineOwner(null);
    });

    it("stops the batch when the account changes during a request", async () => {
        setOfflineOwner("owner-a");
        for (let i = 0; i < 2; i++) {
            await enqueueOfflineQuizAttempt({
                questionId, lessonId, idempotencyKey: generateIdempotencyKey(),
                payload: { questionVersionId, selectedOptionId: "a" },
            });
        }
        const send = vi.fn(async () => {
            setOfflineOwner("owner-b");
            throw new TypeError("offline");
        });
        await syncOfflineQuizQueue(send);
        expect(send).toHaveBeenCalledTimes(1);
        expect(await listOfflineQuizQueue()).toHaveLength(0);
        setOfflineOwner(null);
    });

    it("caches opened lessons and questions in IndexedDB and serves them when offline", async () => {
        const fetchMock = vi.spyOn(globalThis, "fetch")
            .mockResolvedValueOnce(jsonResponse({
                data: {
                    id: lessonId,
                    courseId,
                    position: 1,
                    title: "Node và Con trỏ",
                    content: "Nội dung bài học về Node và con trỏ.",
                    blocks: null,
                },
            }))
            .mockResolvedValueOnce(jsonResponse({
                data: [
                    {
                        id: questionId,
                        type: "single_choice",
                        questionVersionId,
                        versionNumber: 1,
                        prompt: "Con trỏ next của nút cuối cùng trỏ tới đâu?",
                        options: [
                            { id: "a", text: "NULL" },
                            { id: "b", text: "HEAD" },
                        ],
                    },
                ],
            }));

        const lessonOnline = await loadLesson(lessonId);
        expect(lessonOnline.title).toBe("Node và Con trỏ");
        const questionsOnline = await loadLessonQuestions(lessonId);
        expect(questionsOnline).toHaveLength(1);

        // Simulate offline network failure
        vi.stubGlobal("navigator", { onLine: false });
        fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));

        const lessonOffline = await loadLesson(lessonId);
        expect(lessonOffline.id).toBe(lessonId);
        expect(lessonOffline.title).toBe("Node và Con trỏ");

        const questionsOffline = await loadLessonQuestions(lessonId);
        expect(questionsOffline).toHaveLength(1);
        expect(questionsOffline[0].id).toBe(questionId);
    });

    it("queues offline quiz attempts with preserved Idempotency-Key and auto-syncs when online", async () => {
        const key1 = generateIdempotencyKey();
        const key2 = generateIdempotencyKey();

        await enqueueOfflineQuizAttempt({
            questionId,
            lessonId,
            idempotencyKey: key1,
            payload: {
                questionVersionId,
                selectedOptionId: "a",
                durationMs: 4200,
                hintMode: "two_try",
            },
        });
        await enqueueOfflineQuizAttempt({
            questionId,
            lessonId,
            idempotencyKey: key2,
            payload: {
                questionVersionId,
                selectedOptionId: "b",
                durationMs: 3100,
                hintMode: "two_try",
            },
        });

        expect(await listOfflineQuizQueue()).toHaveLength(2);

        // Sync while offline should leave items untouched
        vi.stubGlobal("navigator", { onLine: false });
        const submitSpy = vi.fn();
        const offlineSummary = await syncOfflineQuizQueue(submitSpy);
        expect(offlineSummary.synced).toBe(0);
        expect(offlineSummary.remaining).toBe(2);
        expect(submitSpy).not.toHaveBeenCalled();

        // Reconnect online: first succeeds (preserving key1), second hits 409 permanent client error
        vi.stubGlobal("navigator", { onLine: true });
        submitSpy
            .mockResolvedValueOnce({
                attemptId,
                questionId,
                questionVersionId,
                isCorrect: true,
                correctOptionId: "a",
                explanation: "Nút cuối trỏ NULL.",
                feedback: "Chính xác!",
                attemptNumber: 1,
                solutionRevealed: true,
                masteryStatus: "proficient",
                skill: { id: skillId, skillKey: "KC-01", name: "Node & Pointer" },
                submittedAt: timestamp,
            })
            .mockRejectedValueOnce(
                new ApiError(409, "IDEMPOTENCY_CONFLICT", "req-1", "Payload khác khóa cũ"),
            );

        const onlineSummary = await syncOfflineQuizQueue(submitSpy);
        expect(onlineSummary.synced).toBe(1);
        expect(onlineSummary.failed).toBe(1);
        expect(onlineSummary.remaining).toBe(0);
        expect(submitSpy.mock.calls[0][2]).toBe(key1);
        expect(submitSpy.mock.calls[1][2]).toBe(key2);

        const remainingQueue = await listOfflineQuizQueue();
        expect(remainingQueue).toHaveLength(1);
        expect(remainingQueue[0].status).toBe("failed");
        expect(remainingQueue[0].idempotencyKey).toBe(key2);
    });
});
