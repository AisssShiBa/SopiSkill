import type { NextFunction, Request, Response } from "express";
import { afterEach, describe, expect, it, vi } from "vitest";

import { errorHandler } from "../src/middlewares/error-handler.js";

describe("an toàn log", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("không log Authorization, cookie, mật khẩu hoặc DATABASE_URL khi 500", () => {
        const secretPassword = "W6-Secret-Password-Only";
        const accessToken = "header-token-secret-value";
        const cookie = "refresh_token=cookie-secret-value";
        const databaseUrl = "postgresql://user:secret@127.0.0.1/sopiskill_test";
        const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
        const req = {
            requestId: "550e8400-e29b-41d4-a716-446655440010",
            headers: {
                authorization: `Bearer ${accessToken}`,
                cookie,
            },
            body: { password: secretPassword, databaseUrl },
        } as unknown as Request;
        const res = {
            status: vi.fn().mockReturnThis(),
            json: vi.fn(),
        } as unknown as Response;

        errorHandler(
            new Error(`Failed with ${secretPassword}; ${accessToken}; ${cookie}; ${databaseUrl}`),
            req,
            res,
            (() => {}) as NextFunction,
        );

        const logged = errorSpy.mock.calls.flat().join(" ");
        expect(logged).not.toContain(secretPassword);
        expect(logged).not.toContain(accessToken);
        expect(logged).not.toContain(cookie);
        expect(logged).not.toContain(databaseUrl);
        expect(logged).not.toContain("password");
        expect(logged).not.toContain("Authorization");
        expect(res.json).not.toHaveBeenCalledWith(expect.objectContaining({
            password: secretPassword,
            accessToken,
            cookie,
            databaseUrl,
        }));
    });
});
