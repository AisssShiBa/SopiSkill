import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
    ApiError,
    getMe,
    login,
    logout,
    refreshSession,
} from "../../frontend/src/shared/api/client";
import {
    clearAccessToken,
    getAccessToken,
    setAccessToken,
} from "../../frontend/src/shared/auth/tokenStore";
import {
    clearLegacyPreviewProfile,
    clearLegacySessionPreview,
    readPreviewAvatar,
    readPreviewCompletion,
    readPreviewName,
    readPreviewTopic,
    writePreviewAvatar,
    writePreviewCompletion,
    writePreviewName,
    writePreviewTopic,
} from "../../frontend/src/shared/demo/previewProfile";

const userId = "550e8400-e29b-41d4-a716-446655440010";
const requestId = "550e8400-e29b-41d4-a716-446655440011";

function jsonResponse(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
    });
}

function errorResponse(status: number, code: string, message: string): Response {
    return jsonResponse({
        error: { code, message, details: null, requestId },
    }, status);
}

describe("frontend auth client", () => {
    beforeEach(() => {
        clearAccessToken();
        vi.stubGlobal("document", { cookie: "csrf_token=csrf%20value" });
        vi.stubGlobal("localStorage", { setItem: vi.fn() });
        vi.stubGlobal("sessionStorage", { setItem: vi.fn() });
    });

    describe("frontend preview profile isolation", () => {
        function createStorage(initial: Record<string, string> = {}) {
            const values = new Map(Object.entries(initial));
            return {
                getItem(key: string) {
                    return values.get(key) ?? null;
                },
                setItem(key: string, value: string) {
                    values.set(key, value);
                },
                removeItem(key: string) {
                    values.delete(key);
                },
            };
        }

        it("keeps names and avatars isolated by account", () => {
            const storage = createStorage();

            writePreviewName("account-a", "Tên A", storage);
            writePreviewAvatar("account-a", "A", storage);

            expect(readPreviewName("account-b", storage)).toBeNull();
            expect(readPreviewAvatar("account-b", storage)).toBeNull();
            expect(readPreviewName("account-a", storage)).toBe("Tên A");
            expect(readPreviewAvatar("account-a", storage)).toBe("A");
        });

        it("removes legacy profile keys shared by all accounts", () => {
            const storage = createStorage({
                "sopiskill.preview.name": "Tên cũ",
                "sopiskill.preview.avatar": "C",
                "sopiskill.preview.account-a.name": "Tên A",
            });

            clearLegacyPreviewProfile(storage);

            expect(storage.getItem("sopiskill.preview.name")).toBeNull();
            expect(storage.getItem("sopiskill.preview.avatar")).toBeNull();
            expect(storage.getItem("sopiskill.preview.account-a.name")).toBe("Tên A");
        });

        it("keeps topic and completion isolated by account", () => {
            const storage = createStorage();

            writePreviewTopic("account-a", "Python", storage);
            writePreviewCompletion("account-a", '[{"correct":true}]', storage);

            expect(readPreviewTopic("account-b", storage)).toBeNull();
            expect(readPreviewCompletion("account-b", storage)).toBeNull();
            expect(readPreviewTopic("account-a", storage)).toBe("Python");
            expect(readPreviewCompletion("account-a", storage)).toBe('[{"correct":true}]');
        });

        it("removes legacy session preview keys", () => {
            const storage = createStorage({
                "sopiskill.preview.topic": "Chủ đề cũ",
                "sopiskill.preview.completed": "Kết quả cũ",
                "sopiskill.preview.account-a.topic": "Chủ đề A",
            });

            clearLegacySessionPreview(storage);

            expect(storage.getItem("sopiskill.preview.topic")).toBeNull();
            expect(storage.getItem("sopiskill.preview.completed")).toBeNull();
            expect(storage.getItem("sopiskill.preview.account-a.topic")).toBe("Chủ đề A");
        });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it("parses a login DTO and keeps the access token out of storage", async () => {
        const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse({
            data: {
                accessToken: "access-token",
                tokenType: "Bearer",
                expiresIn: 900,
                user: { id: userId, email: "learner@sopiskill.test" },
            },
        }));

        const result = await login({
            email: "learner@sopiskill.test",
            password: "Password123!",
        });

        expect(result.user.email).toBe("learner@sopiskill.test");
        expect(getAccessToken()).toBe("access-token");
        expect(localStorage.setItem).not.toHaveBeenCalled();
        expect(sessionStorage.setItem).not.toHaveBeenCalled();
        expect(fetchMock).toHaveBeenCalledOnce();
    });

    it.each([
        [401, "INVALID_CREDENTIALS", "Email hoặc mật khẩu không đúng"],
        [409, "EMAIL_ALREADY_EXISTS", "Email đã được sử dụng"],
        [400, "INVALID_INPUT", "Thông tin xác thực không hợp lệ"],
    ])("maps API error %s", async (status, code, message) => {
        vi.spyOn(globalThis, "fetch").mockResolvedValue(errorResponse(status, code, message));

        await expect(login({
            email: "learner@sopiskill.test",
            password: "Password123!",
        })).rejects.toMatchObject<ApiError>({
            status,
            code,
            message,
            requestId,
        });
    });

    it("single-flights refresh for concurrent and late unauthorized requests", async () => {
        setAccessToken("expired-token", 1);
        let meCalls = 0;
        let refreshCalls = 0;
        let lateRequestPending = false;
        let lateRequestUnauthorizedSent = false;
        vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
            const url = String(input);
            if (url.endsWith("/auth/refresh")) {
                refreshCalls += 1;
                return jsonResponse({
                    data: {
                        accessToken: "fresh-token",
                        tokenType: "Bearer",
                        expiresIn: 900,
                    },
                });
            }
            meCalls += 1;
            const authorization = new Headers(init?.headers).get("Authorization");
            if (authorization === "Bearer expired-token" ||
                (lateRequestPending && !lateRequestUnauthorizedSent && authorization === "Bearer fresh-token")) {
                if (authorization === "Bearer fresh-token") lateRequestUnauthorizedSent = true;
                return errorResponse(401, "UNAUTHORIZED", "Chưa xác thực người dùng");
            }
            return jsonResponse({
                data: {
                    id: userId,
                    email: "learner@sopiskill.test",
                    createdAt: "2026-12-15T08:00:00.000Z",
                },
            });
        });

        const first = getMe();
        const second = getMe();
        await vi.waitFor(() => expect(refreshCalls).toBe(1));
        lateRequestPending = true;
        const third = getMe();
        await Promise.all([first, second, third]);

        expect(refreshCalls).toBe(1);
        expect(getAccessToken()).toBe("fresh-token");
        const refreshCall = vi.mocked(fetch).mock.calls.find(([input]) =>
            String(input).endsWith("/auth/refresh"),
        );
        expect(refreshCall?.[1]?.method).toBe("POST");
        expect(refreshCall?.[1]?.credentials).toBe("include");
        const refreshHeaders = new Headers(refreshCall?.[1]?.headers)
        expect(refreshHeaders.get("X-CSRF-Token")).toBe("csrf value");
        expect(refreshHeaders.has("Authorization")).toBe(false);
    });

    it("clears the in-memory token when refresh fails", async () => {
        setAccessToken("expired-token", 1);
        vi.spyOn(globalThis, "fetch").mockResolvedValue(
            errorResponse(401, "REFRESH_TOKEN_EXPIRED", "Phiên làm mới đã hết hạn"),
        );

        await expect(refreshSession()).rejects.toMatchObject({
            code: "REFRESH_TOKEN_EXPIRED",
        });
        expect(getAccessToken()).toBeNull();
    });

    it("sends CSRF for logout and accepts a 204 response", async () => {
        const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 204 }));

        await expect(logout()).resolves.toBeUndefined();

        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe("/api/v1/auth/logout");
        expect(init?.method).toBe("POST");
        expect(new Headers(init?.headers).get("X-CSRF-Token")).toBe("csrf value");
    });
});
