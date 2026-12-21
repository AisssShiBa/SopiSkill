import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";

import { app } from "../src/app.js";
import { errorHandler } from "../src/middlewares/error-handler.js";
import { prisma } from "../src/lib/prisma.js";
import { OpenAICompatibleGenerationAdapter } from "../src/services/generation-adapter.js";

const registeredEmails = new Set<string>();

describe("an toàn log", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("không log password khi đăng ký hoặc đăng nhập sai", async () => {
        const password = "W6-Auth-Log-Secret-987!";
        const email = `security-log-${randomUUID()}@sopiskill.test`;
        registeredEmails.add(email);
        const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
        const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
        const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

        await request(app)
            .post("/api/v1/auth/register")
            .send({ email, password })
            .expect(201);
        await request(app)
            .post("/api/v1/auth/login")
            .send({ email, password: `${password}-wrong` })
            .expect(401);

        const logged = [errorSpy, logSpy, warnSpy].flatMap((spy) => spy.mock.calls).flat().join(" ");
        expect(logged).not.toContain(password);
        expect(logged).not.toContain(email);
    });

    it("không lộ LLM_API_KEY trong log hoặc lỗi provider", async () => {
        const sentinel = "W7-LLM-KEY-SENTINEL-9f3";
        vi.stubGlobal("fetch", vi.fn().mockRejectedValue(
            new Error(`Failed with Authorization Bearer ${sentinel} at /${sentinel}`),
        ));
        const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
        const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
        const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
        const adapter = new OpenAICompatibleGenerationAdapter({
            provider: "test-provider",
            modelName: "test-model",
            apiKey: sentinel,
            baseUrl: `https://provider.test/${sentinel}`,
        });

        let thrown: unknown;
        try {
            await adapter.generate({
                learningGoal: "Test",
                targetLevel: "beginner",
                lessonCount: 1,
            });
        } catch (error) {
            thrown = error;
        }

        const logged = [errorSpy, logSpy, warnSpy].flatMap((spy) => spy.mock.calls).flat().join(" ");
        expect(thrown).toBeInstanceOf(Error);
        expect(String(thrown)).not.toContain(sentinel);
        expect(logged).not.toContain(sentinel);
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

    afterEach(async () => {
        if (registeredEmails.size === 0) return;
        await prisma.user.deleteMany({ where: { email: { in: [...registeredEmails] } } });
        registeredEmails.clear();
    });
});
