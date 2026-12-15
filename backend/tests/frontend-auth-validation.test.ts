import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError, login } from "../../frontend/src/shared/api/client";

describe("frontend auth validation", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it.each([
        ["invalid email", "not-an-email", "Password123!", "Email không hợp lệ", "email"],
        ["short password", "learner@sopiskill.test", "1234567", "Mật khẩu cần ít nhất 8 ký tự", "password"],
        ["oversized password", "learner@sopiskill.test", "a".repeat(73), "Mật khẩu không được vượt quá 72 byte UTF-8", "password"],
    ])("reports field-level validation for %s", async (_label, email, password, message, field) => {
        const fetchMock = vi.spyOn(globalThis, "fetch");

        await expect(login({ email, password })).rejects.toMatchObject<ApiError>({
            status: 400,
            code: "INVALID_INPUT",
            message,
            details: [{ field, message }],
        });
        expect(fetchMock).not.toHaveBeenCalled();
    });
});
