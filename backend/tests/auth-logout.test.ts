import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { errorResponseSchema } from "@sopiskill/shared";

import { app } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import { hashToken } from "../src/lib/refresh-token.js";

const testEmails = new Set<string>();

function testEmail(prefix: string): string {
    const email = `${prefix}-${randomUUID()}@sopiskill.test`;
    testEmails.add(email);
    return email;
}

function cookieValues(response: request.Response): Record<string, string> {
    const result: Record<string, string> = {};
    for (const cookie of (response.headers["set-cookie"] ?? []) as unknown as string[]) {
        const pair = cookie.split(";")[0];
        const index = pair.indexOf("=");
        result[pair.slice(0, index)] = pair.slice(index + 1);
    }
    return result;
}

async function login(email: string, password: string) {
    await request(app).post("/api/v1/auth/register").send({ email, password });
    return request(app).post("/api/v1/auth/login").send({ email, password });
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

afterEach(cleanup);
afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
});

describe("AUTH-04 logout", () => {
    it("revokes the session, clears both cookies, and is idempotent", async () => {
        const email = testEmail("logout");
        const password = "ValidPassword123!";
        const loginResponse = await login(email, password);
        const cookies = cookieValues(loginResponse);

        const logout = await request(app)
            .post("/api/v1/auth/logout")
            .set("Cookie", `refresh_token=${cookies.refresh_token}; csrf_token=${cookies.csrf_token}`)
            .set("X-CSRF-Token", cookies.csrf_token);
        expect(logout.status).toBe(204);
        expect(logout.text).toBe("");
        const cleared = logout.headers["set-cookie"] as unknown as string[];
        expect(cleared).toHaveLength(2);
        expect(cleared.every((cookie) => /Max-Age=0|Expires=/i.test(cookie))).toBe(true);

        const user = await prisma.user.findUnique({ where: { email } });
        expect(await prisma.refreshSession.count({ where: { userId: user!.id, revokedAt: { not: null } } })).toBe(1);

        const second = await request(app)
            .post("/api/v1/auth/logout")
            .set("Cookie", `refresh_token=${cookies.refresh_token}; csrf_token=${cookies.csrf_token}`)
            .set("X-CSRF-Token", cookies.csrf_token);
        expect(second.status).toBe(204);
        expect(second.text).toBe("");

        const withoutRefreshCookie = await request(app)
            .post("/api/v1/auth/logout")
            .set("Cookie", `csrf_token=${cookies.csrf_token}`)
            .set("X-CSRF-Token", cookies.csrf_token);
        expect(withoutRefreshCookie.status).toBe(204);
        expect(withoutRefreshCookie.text).toBe("");
    });

    it("rejects logout with missing or mismatched CSRF", async () => {
        const email = testEmail("logout-csrf");
        const loginResponse = await login(email, "ValidPassword123!");
        const cookies = cookieValues(loginResponse);
        const response = await request(app)
            .post("/api/v1/auth/logout")
            .set("Cookie", `refresh_token=${cookies.refresh_token}; csrf_token=${cookies.csrf_token}`)
            .set("X-CSRF-Token", "wrong");
        expect(response.status).toBe(403);
        expect(errorResponseSchema.parse(response.body).error.code).toBe("CSRF_VALIDATION_FAILED");
        const user = await prisma.user.findUnique({ where: { email } });
        expect(await prisma.refreshSession.count({ where: { userId: user!.id, revokedAt: null } })).toBe(1);
    });

    it("rejects a logged-out refresh token", async () => {
        const email = testEmail("logout-refresh");
        const loginResponse = await login(email, "ValidPassword123!");
        const cookies = cookieValues(loginResponse);
        const logout = await request(app)
            .post("/api/v1/auth/logout")
            .set("Cookie", `refresh_token=${cookies.refresh_token}; csrf_token=${cookies.csrf_token}`)
            .set("X-CSRF-Token", cookies.csrf_token);
        expect(logout.status).toBe(204);

        const refresh = await request(app)
            .post("/api/v1/auth/refresh")
            .set("Cookie", `refresh_token=${cookies.refresh_token}; csrf_token=${cookies.csrf_token}`)
            .set("X-CSRF-Token", cookies.csrf_token);
        expect(refresh.status).toBe(401);
        expect(errorResponseSchema.parse(refresh.body).error.code).toBe("REFRESH_TOKEN_INVALID");
    });

    it("logout revokes only the selected session", async () => {
        const password = "ValidPassword123!";
        const emailA = testEmail("logout-two-a");
        const emailB = testEmail("logout-two-b");
        const loginAFirst = await login(emailA, password);
        const loginASecond = await request(app).post("/api/v1/auth/login").send({ email: emailA, password });
        const loginB = await login(emailB, password);
        const cookiesFirst = cookieValues(loginAFirst);
        const cookiesSecond = cookieValues(loginASecond);
        const cookiesB = cookieValues(loginB);
        const userB = await prisma.user.findUnique({ where: { email: emailB } });
        const sessionsBBeforeLogout = await prisma.refreshSession.findMany({
            where: { userId: userB!.id },
        });

        const logout = await request(app)
            .post("/api/v1/auth/logout")
            .set("Cookie", `refresh_token=${cookiesFirst.refresh_token}; csrf_token=${cookiesFirst.csrf_token}`)
            .set("X-CSRF-Token", cookiesFirst.csrf_token);
        expect(logout.status).toBe(204);
        expect(await prisma.refreshSession.findMany({
            where: { userId: userB!.id },
        })).toEqual(sessionsBBeforeLogout);

        const refreshSecond = await request(app)
            .post("/api/v1/auth/refresh")
            .set("Cookie", `refresh_token=${cookiesSecond.refresh_token}; csrf_token=${cookiesSecond.csrf_token}`)
            .set("X-CSRF-Token", cookiesSecond.csrf_token);
        expect(refreshSecond.status).toBe(200);
        const refreshB = await request(app)
            .post("/api/v1/auth/refresh")
            .set("Cookie", `refresh_token=${cookiesB.refresh_token}; csrf_token=${cookiesB.csrf_token}`)
            .set("X-CSRF-Token", cookiesB.csrf_token);
        expect(refreshB.status).toBe(200);

        const userA = await prisma.user.findUnique({ where: { email: emailA } });
        const firstSession = await prisma.refreshSession.findFirst({
            where: { userId: userA!.id, tokenHash: hashToken(cookiesFirst.refresh_token) },
        });
        expect(firstSession?.revokedAt).not.toBeNull();
    });

    it("documents that access tokens remain valid after logout", async () => {
        const email = testEmail("logout-access-limit");
        const loginResponse = await login(email, "ValidPassword123!");
        const cookies = cookieValues(loginResponse);
        const accessToken = loginResponse.body.data.accessToken as string;
        const logout = await request(app)
            .post("/api/v1/auth/logout")
            .set("Cookie", `refresh_token=${cookies.refresh_token}; csrf_token=${cookies.csrf_token}`)
            .set("X-CSRF-Token", cookies.csrf_token);
        expect(logout.status).toBe(204);

        const me = await request(app)
            .get("/api/v1/auth/me")
            .set("Authorization", `Bearer ${accessToken}`);
        expect(me.status).toBe(200);
    });
});
