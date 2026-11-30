import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { errorResponseSchema } from "@sopiskill/shared";

import { app } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";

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
    const users = await prisma.user.findMany({ where: { email: { in: [...testEmails] } }, select: { id: true } });
    if (users.length > 0) {
        await prisma.refreshSession.deleteMany({ where: { userId: { in: users.map((user) => user.id) } } });
        await prisma.user.deleteMany({ where: { id: { in: users.map((user) => user.id) } } });
    }
    testEmails.clear();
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
            .set("Cookie", `csrf_token=${cookies.csrf_token}`)
            .set("X-CSRF-Token", cookies.csrf_token);
        expect(second.status).toBe(204);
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
});
