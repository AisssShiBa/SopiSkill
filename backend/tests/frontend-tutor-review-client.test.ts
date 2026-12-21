import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loadReviewOverview } from "../../frontend/src/features/learning/api";
import {
    createOrResumeTutorSession,
    formatTutorError,
    loadTutorSession,
    sendTutorMessage,
} from "../../frontend/src/features/tutor/api";
import { resolveUserDisplayName } from "../../frontend/src/shared/auth/displayName";
import { ApiError } from "../../frontend/src/shared/api/client";
import { clearAccessToken, setAccessToken } from "../../frontend/src/shared/auth/tokenStore";

const userId = "11111111-1111-4111-8111-111111111101";
const courseId = "22222222-2222-4222-8222-222222222201";
const lesson1Id = "33333333-3333-4333-8333-333333333301";
const lesson2Id = "33333333-3333-4333-8333-333333333302";
const skill1Id = "44444444-4444-4444-8444-444444444401";
const skill2Id = "44444444-4444-4444-8444-444444444402";
const skill3Id = "44444444-4444-4444-8444-444444444403";
const sessionId = "55555555-5555-4555-8555-555555555501";
const decisionId = "99999999-9999-4999-8999-999999999901";
const requestId = "550e8400-e29b-41d4-a716-446655440099";
const idempotencyKey = "550e8400-e29b-41d4-a716-446655440123";
const timestamp = "2026-12-21T06:00:00.000Z";

function jsonResponse(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
    });
}

function errorResponse(status: number, code: string, message: string): Response {
    return jsonResponse({ error: { code, message, details: null, requestId } }, status);
}

describe("frontend tutor, review and displayName helpers", () => {
    beforeEach(() => {
        clearAccessToken();
        setAccessToken("test-access-token", 900);
        vi.stubGlobal("document", { cookie: "" });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it("resolves User.displayName with fallback to email prefix", () => {
        expect(resolveUserDisplayName({
            id: userId,
            email: "huu@example.com",
            displayName: "Hữu Nguyễn",
            createdAt: timestamp,
        })).toBe("Hữu Nguyễn");

        expect(resolveUserDisplayName({
            id: userId,
            email: "learner@example.com",
            displayName: null,
            createdAt: timestamp,
        })).toBe("learner");

        expect(resolveUserDisplayName(null)).toBe("");
    });

    it("creates/resumes a TutorSession, loads history, and sends messages with Idempotency-Key", async () => {
        const fetchMock = vi.spyOn(globalThis, "fetch")
            .mockResolvedValueOnce(jsonResponse({
                data: {
                    id: sessionId,
                    courseId,
                    title: null,
                    createdAt: timestamp,
                    updatedAt: timestamp,
                },
            }, 201))
            .mockResolvedValueOnce(jsonResponse({
                data: {
                    session: {
                        id: sessionId,
                        courseId,
                        title: null,
                        createdAt: timestamp,
                        updatedAt: timestamp,
                    },
                    messages: [],
                },
            }))
            .mockResolvedValueOnce(jsonResponse({
                data: {
                    userMessage: {
                        role: "user",
                        kind: "chat",
                        content: "Gợi ý giúp mình cách duyệt danh sách liên kết",
                        createdAt: timestamp,
                    },
                    assistantMessage: {
                        role: "assistant",
                        kind: "hint",
                        content: "Bạn hãy thử bắt đầu từ con trỏ head và kiểm tra điều kiện dừng khi current === null.",
                        createdAt: timestamp,
                    },
                },
            }, 201))
            .mockResolvedValueOnce(
                errorResponse(409, "IDEMPOTENCY_CONFLICT", "Mã gửi trùng nhưng khác nội dung"),
            );

        const session = await createOrResumeTutorSession(courseId, lesson1Id);
        expect(session.id).toBe(sessionId);

        const detail = await loadTutorSession(sessionId);
        expect(detail.messages).toEqual([]);

        const turn = await sendTutorMessage(
            sessionId,
            { content: "Gợi ý giúp mình cách duyệt danh sách liên kết", lessonId: lesson1Id },
            idempotencyKey,
        );
        expect(turn.assistantMessage.kind).toBe("hint");

        const [, sendInit] = fetchMock.mock.calls[2];
        const sentHeaders = sendInit?.headers as Headers;
        expect(sentHeaders.get("Authorization")).toBe("Bearer test-access-token");
        expect(sentHeaders.get("Idempotency-Key")).toBe(idempotencyKey);

        await expect(
            sendTutorMessage(sessionId, { content: "Câu hỏi khác" }, idempotencyKey),
        ).rejects.toMatchObject({
            name: "ApiError",
            status: 409,
            code: "IDEMPOTENCY_CONFLICT",
        } satisfies Partial<ApiError>);

        expect(formatTutorError(new ApiError(502, "LLM_PROVIDER_ERROR", requestId, "provider fail")))
            .toContain("Sopi đang bận xử lý");
    });

    it("builds /review overview from COURSE-02, LEARN-01 and ADAPT-01 sorted by priority", async () => {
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
                            progress: { completed: 1, total: 3, percent: 33 },
                            resumeLessonId: lesson2Id,
                        },
                    ],
                    meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
                }));
            }
            if (url.endsWith(`/courses/${courseId}/learner-state`)) {
                return Promise.resolve(jsonResponse({
                    data: {
                        courseId,
                        modelType: "rule_based",
                        modelVersion: "rule-v1",
                        skills: [
                            { skillId: skill1Id, skillKey: "KC-01", name: "Node & Pointer", status: "proficient", updatedAt: timestamp },
                            { skillId: skill2Id, skillKey: "KC-02", name: "Traversal", status: "needs_review", updatedAt: timestamp },
                            { skillId: skill3Id, skillKey: "KC-03", name: "Insertion", status: "insufficient_data", updatedAt: timestamp },
                        ],
                    },
                }));
            }
            if (url.endsWith(`/courses/${courseId}/next-action`)) {
                return Promise.resolve(jsonResponse({
                    data: {
                        id: decisionId,
                        courseId,
                        action: "review_skill",
                        targetSkillId: skill2Id,
                        reasonCode: "RECENT_ERRORS",
                        message: "Nên ôn lại Traversal vì hai lượt làm gần nhất đều sai.",
                        policyVersion: "adaptive-v1",
                        createdAt: timestamp,
                    },
                }));
            }
            return Promise.resolve(jsonResponse({
                data: [
                    { id: lesson1Id, courseId, title: "Bài 1: Node & Pointer", position: 1 },
                    { id: lesson2Id, courseId, title: "Bài 2: Duyệt danh sách (Traversal)", position: 2 },
                ],
            }));
        });

        const overview = await loadReviewOverview();
        expect(overview.totalCourses).toBe(1);
        expect(overview.totalSkills).toBe(3);
        expect(overview.proficientCount).toBe(1);
        expect(overview.items).toHaveLength(2);
        expect(overview.items[0]).toMatchObject({
            skillId: skill2Id,
            status: "needs_review",
            targetLessonId: lesson2Id,
            recommendedAction: expect.objectContaining({ reasonCode: "RECENT_ERRORS" }),
        });
        expect(overview.items[1]).toMatchObject({
            skillId: skill3Id,
            status: "insufficient_data",
            targetLessonId: lesson2Id,
        });
    });
});
