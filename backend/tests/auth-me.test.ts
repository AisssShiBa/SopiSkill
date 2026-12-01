import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import request from "supertest";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import {
    authMeResponseSchema,
    authRefreshResponseSchema,
    errorResponseSchema,
} from "@sopiskill/shared";

import { app } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";

const testEmails = new Set<string>();

function testEmail(prefix: string): string {
    const email = `${prefix}-${randomUUID()}@sopiskill.test`;
    testEmails.add(email);
    return email;
}

async function cleanup(): Promise<void> {
    try {
        const users = await prisma.user.findMany({ where: { email: { in: [...testEmails] } }, select: { id: true } });
        if (users.length > 0) {
            await prisma.$transaction([
                prisma.refreshSession.deleteMany({ where: { userId: { in: users.map((user) => user.id) } } }),
                prisma.user.deleteMany({ where: { id: { in: users.map((user) => user.id) } } }),
            ]);
        }
    } finally {
        testEmails.clear();
    }
}

function cookiesFrom(response: request.Response): Record<string, string> {
    const result: Record<string, string> = {};
    for (const cookie of (response.headers["set-cookie"] ?? []) as unknown as string[]) {
        const pair = cookie.split(";")[0];
        const separator = pair.indexOf("=");
        result[pair.slice(0, separator)] = pair.slice(separator + 1);
    }
    return result;
}

afterEach(cleanup);
afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
});

describe("AUTH-05 me", () => {
    it("returns only the authenticated user's public profile", async () => {
        const email = testEmail("me");
        const password = "ValidPassword123!";
        await request(app).post("/api/v1/auth/register").send({ email, password });
        const login = await request(app).post("/api/v1/auth/login").send({ email, password });
        const accessToken = login.body.data.accessToken;

        const response = await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${accessToken}`);
        expect(response.status).toBe(200);
        const parsed = authMeResponseSchema.parse(response.body);
        expect(parsed.data.email).toBe(email);
        expect(JSON.stringify(response.body)).not.toMatch(/passwordHash|password|tokenHash|refreshToken/i);
    });

    it("does not require refresh cookies and isolates profiles by Bearer subject", async () => {
        const emailA = testEmail("me-isolation-a");
        const emailB = testEmail("me-isolation-b");
        const password = "ValidPassword123!";
        await request(app).post("/api/v1/auth/register").send({ email: emailA, password });
        await request(app).post("/api/v1/auth/register").send({ email: emailB, password });
        const [loginA, loginB] = await Promise.all([
            request(app).post("/api/v1/auth/login").send({ email: emailA, password }),
            request(app).post("/api/v1/auth/login").send({ email: emailB, password }),
        ]);

        const meA = await request(app)
            .get("/api/v1/auth/me")
            .set("Authorization", `Bearer ${loginA.body.data.accessToken}`);
        const meB = await request(app)
            .get("/api/v1/auth/me")
            .set("Authorization", `Bearer ${loginB.body.data.accessToken}`);
        expect(meA.status).toBe(200);
        expect(meB.status).toBe(200);
        expect(authMeResponseSchema.parse(meA.body).data.email).toBe(emailA);
        expect(authMeResponseSchema.parse(meB.body).data.email).toBe(emailB);
        expect(JSON.stringify(meA.body)).not.toMatch(/passwordHash|password|tokenHash/i);
        expect(JSON.stringify(meB.body)).not.toMatch(/passwordHash|password|tokenHash/i);
    });

    it("supports the full register, login, me, refresh, me, logout flow", async () => {
        const email = testEmail("auth-full-flow");
        const password = "ValidPassword123!";
        const registration = await request(app)
            .post("/api/v1/auth/register")
            .send({ email, password });
        expect(registration.status).toBe(201);
        const login = await request(app)
            .post("/api/v1/auth/login")
            .send({ email, password });
        expect(login.status).toBe(200);
        const initialCookies = cookiesFrom(login);
        const initialMe = await request(app)
            .get("/api/v1/auth/me")
            .set("Authorization", `Bearer ${login.body.data.accessToken}`);
        expect(initialMe.status).toBe(200);
        expect(authMeResponseSchema.parse(initialMe.body).data.email).toBe(email);

        const refresh = await request(app)
            .post("/api/v1/auth/refresh")
            .set("Cookie", `refresh_token=${initialCookies.refresh_token}; csrf_token=${initialCookies.csrf_token}`)
            .set("X-CSRF-Token", initialCookies.csrf_token);
        expect(refresh.status).toBe(200);
        const refreshedData = authRefreshResponseSchema.parse(refresh.body).data;
        const rotatedCookies = cookiesFrom(refresh);
        const refreshedMe = await request(app)
            .get("/api/v1/auth/me")
            .set("Authorization", `Bearer ${refreshedData.accessToken}`);
        expect(refreshedMe.status).toBe(200);
        expect(authMeResponseSchema.parse(refreshedMe.body).data.email).toBe(email);

        const logout = await request(app)
            .post("/api/v1/auth/logout")
            .set("Cookie", `refresh_token=${rotatedCookies.refresh_token}; csrf_token=${rotatedCookies.csrf_token}`)
            .set("X-CSRF-Token", rotatedCookies.csrf_token);
        expect(logout.status).toBe(204);
        expect(logout.text).toBe("");

        const afterLogoutRefresh = await request(app)
            .post("/api/v1/auth/refresh")
            .set("Cookie", `refresh_token=${rotatedCookies.refresh_token}; csrf_token=${rotatedCookies.csrf_token}`)
            .set("X-CSRF-Token", rotatedCookies.csrf_token);
        expect(afterLogoutRefresh.status).toBe(401);
        expect(errorResponseSchema.parse(afterLogoutRefresh.body).error.code).toBe("REFRESH_TOKEN_INVALID");
    });

    it("rejects missing, malformed, wrong-signature and expired access tokens", async () => {
        const secret = process.env.JWT_ACCESS_SECRET ?? process.env.JWT_SECRET!;
        const missing = await request(app).get("/api/v1/auth/me");
        expect(missing.status).toBe(401);
        expect(errorResponseSchema.parse(missing.body).error.code).toBe("UNAUTHORIZED");

        const malformed = await request(app).get("/api/v1/auth/me").set("Authorization", "Basic abc");
        expect(malformed.status).toBe(401);

        const wrong = jwt.sign({ sub: randomUUID() }, "wrong-secret-key-at-least-32-chars", { algorithm: "HS256", expiresIn: 900 });
        const wrongResponse = await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${wrong}`);
        expect(wrongResponse.status).toBe(401);

        const expired = jwt.sign({ sub: randomUUID() }, secret, { algorithm: "HS256", expiresIn: -10 });
        const expiredResponse = await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${expired}`);
        expect(expiredResponse.status).toBe(401);
    });

    it("returns 401 when a valid token belongs to a deleted user", async () => {
        const email = testEmail("deleted-me");
        const password = "ValidPassword123!";
        await request(app).post("/api/v1/auth/register").send({ email, password });
        const login = await request(app).post("/api/v1/auth/login").send({ email, password });
        const accessToken = login.body.data.accessToken;
        const user = await prisma.user.findUnique({ where: { email } });
        await prisma.$transaction([
            prisma.refreshSession.deleteMany({ where: { userId: user!.id } }),
            prisma.user.delete({ where: { email } }),
        ]);
        const response = await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${accessToken}`);
        expect(response.status).toBe(401);
        expect(errorResponseSchema.parse(response.body).error.code).toBe("UNAUTHORIZED");
    });
});
