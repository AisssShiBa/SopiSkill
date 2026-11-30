import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { authLoginResponseSchema } from "@sopiskill/shared";

import { app } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import { constantTimeEqual, generateToken, hashToken } from "../src/lib/refresh-token.js";
import { parseCookies } from "../src/lib/cookies.js";

const testEmails = new Set<string>();

function testEmail(prefix: string): string {
    const email = `${prefix}-${randomUUID()}@sopiskill.test`;
    testEmails.add(email);
    return email;
}

async function cleanup(): Promise<void> {
    try {
        const users = await prisma.user.findMany({
            where: { email: { in: [...testEmails] } },
            select: { id: true },
        });
        if (users.length > 0) {
            await prisma.$transaction([
                prisma.refreshSession.deleteMany({
                    where: { userId: { in: users.map((user) => user.id) } },
                }),
                prisma.user.deleteMany({ where: { id: { in: users.map((user) => user.id) } } }),
            ]);
        }
    } finally {
        testEmails.clear();
    }
}

afterEach(cleanup);
afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
});

describe("AUTH session issuance", () => {
    it("login creates exactly one hashed refresh session and two secure cookies", async () => {
        const email = testEmail("session");
        const password = "ValidPassword123!";
        await request(app).post("/api/v1/auth/register").send({ email, password });

        const response = await request(app).post("/api/v1/auth/login").send({ email, password });
        expect(response.status).toBe(200);
        const parsed = authLoginResponseSchema.parse(response.body);
        expect(JSON.stringify(response.body)).not.toMatch(/refreshToken|csrfToken|passwordHash/i);

        const cookies = response.headers["set-cookie"] as unknown as string[];
        expect(cookies).toHaveLength(2);
        const refreshCookie = cookies.find((cookie) => cookie.startsWith("refresh_token="))!;
        const csrfCookie = cookies.find((cookie) => cookie.startsWith("csrf_token="))!;
        const refreshToken = refreshCookie.split(";")[0].split("=")[1];
        expect(refreshCookie).toContain("HttpOnly");
        expect(refreshCookie).toContain("Path=/api/v1/auth");
        expect(refreshCookie).toContain("SameSite=Lax");
        expect(refreshCookie).toContain("Max-Age=604800");
        expect(csrfCookie).not.toContain("HttpOnly");

        const user = await prisma.user.findUnique({ where: { email } });
        const sessions = await prisma.refreshSession.findMany({ where: { userId: user!.id } });
        expect(sessions).toHaveLength(1);
        expect(sessions[0].tokenHash).toMatch(/^[a-f0-9]{64}$/);
        expect(sessions[0].tokenHash).toBe(hashToken(refreshToken));
        expect(sessions[0].tokenHash).not.toBe(refreshToken);
        expect(
            Math.abs(
                sessions[0].expiresAt.getTime() -
                    sessions[0].createdAt.getTime() -
                    7 * 86400000,
            ),
        ).toBeLessThanOrEqual(5000);
        expect(sessions[0].rotatedAt).toBeNull();
        expect(sessions[0].revokedAt).toBeNull();
    });

    it("sets Secure cookie attributes in production", async () => {
        const previousNodeEnv = process.env.NODE_ENV;
        try {
            process.env.NODE_ENV = "production";
            const email = testEmail("production-cookie");
            const password = "ValidPassword123!";
            await request(app).post("/api/v1/auth/register").send({ email, password });
            const response = await request(app)
                .post("/api/v1/auth/login")
                .send({ email, password });
            expect(response.status).toBe(200);

            const cookies = response.headers["set-cookie"] as unknown as string[];
            const refreshCookie = cookies.find((cookie) => cookie.startsWith("refresh_token="))!;
            const csrfCookie = cookies.find((cookie) => cookie.startsWith("csrf_token="))!;
            expect(refreshCookie).toContain("Secure");
            expect(refreshCookie).toContain("Path=/api/v1/auth");
            expect(refreshCookie).toContain("HttpOnly");
            expect(refreshCookie).toContain("SameSite=Lax");
            expect(refreshCookie).toContain("Max-Age=604800");
            expect(csrfCookie).toContain("Secure");
            expect(csrfCookie).not.toContain("HttpOnly");
        } finally {
            if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
            else process.env.NODE_ENV = previousNodeEnv;
        }
    });

    it("failed login creates no cookie or session", async () => {
        const email = testEmail("failed-session");
        await request(app).post("/api/v1/auth/register").send({
            email,
            password: "ValidPassword123!",
        });
        const before = await prisma.refreshSession.count();
        const response = await request(app).post("/api/v1/auth/login").send({
            email,
            password: "WrongPassword123!",
        });
        expect(response.status).toBe(401);
        expect(response.headers["set-cookie"]).toBeUndefined();
        expect(await prisma.refreshSession.count()).toBe(before);
    });

    it("parses cookies safely and compares tokens in constant time", () => {
        expect(parseCookies("a=1; b=hello=world; a=2")).toEqual({ a: "2", b: "hello=world" });
        expect(parseCookies("  spaced = value ; broken; odd=%ZZ")).toEqual({ spaced: "value", odd: "%ZZ" });
        expect(parseCookies(undefined)).toEqual({});
        expect(constantTimeEqual("same", "same")).toBe(true);
        expect(constantTimeEqual("short", "a-longer-value")).toBe(false);
    });

    it("generates 1000 unique high-entropy base64url tokens", () => {
        const tokens = new Set<string>();
        for (let index = 0; index < 1000; index++) {
            const token = generateToken();
            expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
            expect(token.length).toBeGreaterThanOrEqual(43);
            tokens.add(token);
        }
        expect(tokens.size).toBe(1000);
    });
});
