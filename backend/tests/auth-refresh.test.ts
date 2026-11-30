import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { authRefreshResponseSchema, errorResponseSchema } from "@sopiskill/shared";

import { app } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";

const testEmails = new Set<string>();

function testEmail(prefix: string): string {
    const email = `${prefix}-${randomUUID()}@sopiskill.test`;
    testEmails.add(email);
    return email;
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

async function login(email: string, password: string) {
    await request(app).post("/api/v1/auth/register").send({ email, password });
    return request(app).post("/api/v1/auth/login").send({ email, password });
}

async function cleanup(): Promise<void> {
    try {
        const users = await prisma.user.findMany({
            where: { email: { in: [...testEmails] } },
            select: { id: true },
        });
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

describe("AUTH-03 refresh", () => {
    it("rotates a valid session and issues a usable access token", async () => {
        const email = testEmail("refresh");
        const password = "ValidPassword123!";
        const loginResponse = await login(email, password);
        const oldCookies = cookiesFrom(loginResponse);
        const oldRefresh = oldCookies.refresh_token;
        const csrf = oldCookies.csrf_token;

        const response = await request(app)
            .post("/api/v1/auth/refresh")
            .set("Cookie", `refresh_token=${oldRefresh}; csrf_token=${csrf}`)
            .set("X-CSRF-Token", csrf)
            .send({ ignored: true });
        expect(response.status).toBe(200);
        authRefreshResponseSchema.parse(response.body);
        expect(JSON.stringify(response.body)).not.toMatch(/refreshToken|tokenHash|password/i);

        const newCookies = cookiesFrom(response);
        expect(newCookies.refresh_token).not.toBe(oldRefresh);
        expect(newCookies.csrf_token).toBeTruthy();

        const user = await prisma.user.findUnique({ where: { email } });
        const sessions = await prisma.refreshSession.findMany({ where: { userId: user!.id } });
        expect(sessions.some((session) => session.rotatedAt && session.revokedAt)).toBe(true);
        expect(sessions.filter((session) => session.revokedAt === null)).toHaveLength(1);
    });

    it("rejects missing or mismatched CSRF without changing sessions", async () => {
        const email = testEmail("refresh-csrf");
        const password = "ValidPassword123!";
        const loginResponse = await login(email, password);
        const cookies = cookiesFrom(loginResponse);
        const user = await prisma.user.findUnique({ where: { email } });
        const before = await prisma.refreshSession.count({ where: { userId: user!.id } });

        for (const setup of [
            {},
            { csrf: "wrong-value" },
            { noCookie: true },
        ] as Array<Record<string, string | boolean>>) {
            let req = request(app).post("/api/v1/auth/refresh");
            if (!setup.noCookie) {
                req = req.set("Cookie", `refresh_token=${cookies.refresh_token}; csrf_token=${cookies.csrf_token}`);
            }
            if (typeof setup.csrf === "string") req = req.set("X-CSRF-Token", setup.csrf);
            const response = await req;
            expect(response.status).toBe(403);
            expect(response.headers["set-cookie"]).toBeUndefined();
            expect(errorResponseSchema.parse(response.body).error.code).toBe("CSRF_VALIDATION_FAILED");
        }
        expect(await prisma.refreshSession.count({ where: { userId: user!.id } })).toBe(before);
    });

    it("rejects missing, malformed, unknown, expired and revoked refresh cookies", async () => {
        const email = testEmail("refresh-errors");
        const password = "ValidPassword123!";
        const loginResponse = await login(email, password);
        const cookies = cookiesFrom(loginResponse);

        const missingCsrf = await request(app)
            .post("/api/v1/auth/refresh")
            .set("X-CSRF-Token", cookies.csrf_token)
            .set("Cookie", `csrf_token=${cookies.csrf_token}`);
        expect(missingCsrf.status).toBe(401);
        expect(errorResponseSchema.parse(missingCsrf.body).error.code).toBe("REFRESH_TOKEN_INVALID");

        const unknown = await request(app)
            .post("/api/v1/auth/refresh")
            .set("Cookie", `refresh_token=${"x".repeat(43)}; csrf_token=${cookies.csrf_token}`)
            .set("X-CSRF-Token", cookies.csrf_token);
        expect(unknown.status).toBe(401);
        const expiredCookies = unknown.headers["set-cookie"] as unknown as string[];
        expect(expiredCookies.some((cookie) =>
            cookie.startsWith("refresh_token=") &&
            cookie.includes("Path=/api/v1/auth") &&
            /Max-Age=0|Expires=/i.test(cookie),
        )).toBe(true);

        const user = await prisma.user.findUnique({ where: { email } });
        const session = await prisma.refreshSession.findFirst({ where: { userId: user!.id } });
        await prisma.refreshSession.update({ where: { id: session!.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
        const expired = await request(app)
            .post("/api/v1/auth/refresh")
            .set("Cookie", `refresh_token=${cookies.refresh_token}; csrf_token=${cookies.csrf_token}`)
            .set("X-CSRF-Token", cookies.csrf_token);
        expect(expired.status).toBe(401);
        expect(errorResponseSchema.parse(expired.body).error.code).toBe("REFRESH_TOKEN_EXPIRED");
    });

    it("rejects a revoked session without treating it as reuse", async () => {
        const email = testEmail("refresh-revoked");
        const password = "ValidPassword123!";
        const loginResponse = await login(email, password);
        const cookies = cookiesFrom(loginResponse);
        const user = await prisma.user.findUnique({ where: { email } });
        const session = await prisma.refreshSession.findFirst({ where: { userId: user!.id } });
        await prisma.refreshSession.update({
            where: { id: session!.id },
            data: { revokedAt: new Date(), rotatedAt: null },
        });

        const response = await request(app)
            .post("/api/v1/auth/refresh")
            .set("Cookie", `refresh_token=${cookies.refresh_token}; csrf_token=${cookies.csrf_token}`)
            .set("X-CSRF-Token", cookies.csrf_token);
        expect(response.status).toBe(401);
        expect(errorResponseSchema.parse(response.body).error.code).toBe("REFRESH_TOKEN_INVALID");
        expect((response.headers["set-cookie"] as unknown as string[]).some((cookie) =>
            cookie.startsWith("refresh_token=") && /Max-Age=0|Expires=/i.test(cookie),
        )).toBe(true);
    });

    it("returns 401 rather than 500 for empty, malformed and oversized refresh cookies", async () => {
        const email = testEmail("refresh-garbage");
        const loginResponse = await login(email, "ValidPassword123!");
        const cookies = cookiesFrom(loginResponse);
        const tokens = ["", "%zz!@#$", "x".repeat(10_000)];

        for (const token of tokens) {
            const response = await request(app)
                .post("/api/v1/auth/refresh")
                .set("Cookie", `refresh_token=${token}; csrf_token=${cookies.csrf_token}`)
                .set("X-CSRF-Token", cookies.csrf_token);
            expect(response.status).toBe(401);
            expect(errorResponseSchema.parse(response.body).error.code).toBe("REFRESH_TOKEN_INVALID");
        }
    });

    it("keeps refresh sessions isolated across users", async () => {
        const password = "ValidPassword123!";
        const emailA = testEmail("cross-user-a");
        const emailB = testEmail("cross-user-b");
        const [loginA, loginB] = await Promise.all([
            login(emailA, password),
            login(emailB, password),
        ]);
        const cookiesA = cookiesFrom(loginA);
        const cookiesB = cookiesFrom(loginB);
        const userA = await prisma.user.findUnique({ where: { email: emailA } });
        const userB = await prisma.user.findUnique({ where: { email: emailB } });
        const sessionsBBefore = await prisma.refreshSession.findMany({
            where: { userId: userB!.id },
        });

        const crossRequest = await request(app)
            .post("/api/v1/auth/refresh")
            .set("Cookie", `refresh_token=${cookiesA.refresh_token}; csrf_token=${cookiesA.csrf_token}`)
            .set("X-CSRF-Token", cookiesA.csrf_token);
        expect(crossRequest.status).toBe(200);
        const sessionsBAfter = await prisma.refreshSession.findMany({
            where: { userId: userB!.id },
        });
        const comparable = (sessions: typeof sessionsBBefore) =>
            sessions
                .map(({ id, revokedAt, rotatedAt }) => ({ id, revokedAt, rotatedAt }))
                .sort((left, right) => left.id.localeCompare(right.id));
        expect(comparable(sessionsBAfter)).toEqual(comparable(sessionsBBefore));

        const sessionsAAfter = await prisma.refreshSession.findMany({
            where: { userId: userA!.id },
        });
        const mismatchedCsrf = await request(app)
            .post("/api/v1/auth/refresh")
            .set("Cookie", `refresh_token=${cookiesA.refresh_token}; csrf_token=${cookiesB.csrf_token}`)
            .set("X-CSRF-Token", cookiesA.csrf_token);
        expect(mismatchedCsrf.status).toBe(403);
        expect(errorResponseSchema.parse(mismatchedCsrf.body).error.code).toBe("CSRF_VALIDATION_FAILED");

        const sessionsAAfterMismatch = await prisma.refreshSession.findMany({
            where: { userId: userA!.id },
        });
        const sessionsBAfterMismatch = await prisma.refreshSession.findMany({
            where: { userId: userB!.id },
        });
        expect(comparable(sessionsAAfterMismatch)).toEqual(comparable(sessionsAAfter));
        expect(comparable(sessionsBAfterMismatch)).toEqual(comparable(sessionsBAfter));
    });

    it("allows only one concurrent refresh and revokes remaining active sessions", async () => {
        const email = testEmail("refresh-race");
        const loginResponse = await login(email, "ValidPassword123!");
        const cookies = cookiesFrom(loginResponse);
        const responses = await Promise.all(
            Array.from({ length: 5 }, () =>
                request(app)
                    .post("/api/v1/auth/refresh")
                    .set("Cookie", `refresh_token=${cookies.refresh_token}; csrf_token=${cookies.csrf_token}`)
                    .set("X-CSRF-Token", cookies.csrf_token),
            ),
        );

        expect(responses.filter((response) => response.status === 200)).toHaveLength(1);
        const failures = responses.filter((response) => response.status === 401);
        expect(failures).toHaveLength(4);
        for (const response of failures) {
            expect(errorResponseSchema.parse(response.body).error.code).toBe("REFRESH_TOKEN_INVALID");
        }
        const user = await prisma.user.findUnique({ where: { email } });
        expect(await prisma.refreshSession.count({
            where: { userId: user!.id, revokedAt: null },
        })).toBe(0);
    });

    it("detects reuse and revokes all sessions for that user only", async () => {
        const password = "ValidPassword123!";
        const emailA = testEmail("reuse-a");
        const emailB = testEmail("reuse-b");
        const loginA = await login(emailA, password);
        await login(emailB, password);
        const cookiesA = cookiesFrom(loginA);

        const first = await request(app)
            .post("/api/v1/auth/refresh")
            .set("Cookie", `refresh_token=${cookiesA.refresh_token}; csrf_token=${cookiesA.csrf_token}`)
            .set("X-CSRF-Token", cookiesA.csrf_token);
        expect(first.status).toBe(200);
        const reused = await request(app)
            .post("/api/v1/auth/refresh")
            .set("Cookie", `refresh_token=${cookiesA.refresh_token}; csrf_token=${cookiesA.csrf_token}`)
            .set("X-CSRF-Token", cookiesA.csrf_token);
        expect(reused.status).toBe(401);
        expect(errorResponseSchema.parse(reused.body).error.code).toBe("REFRESH_TOKEN_INVALID");

        const userA = await prisma.user.findUnique({ where: { email: emailA } });
        const userB = await prisma.user.findUnique({ where: { email: emailB } });
        expect(await prisma.refreshSession.count({ where: { userId: userA!.id, revokedAt: null } })).toBe(0);
        expect(await prisma.refreshSession.count({ where: { userId: userB!.id, revokedAt: null } })).toBe(1);
    });

    it("allows Origin only when configured in ALLOWED_ORIGINS", async () => {
        const oldAllowed = process.env.ALLOWED_ORIGINS;
        try {
            process.env.ALLOWED_ORIGINS = "https://app.example";
            const email = testEmail("origin");
            const password = "ValidPassword123!";
            const loginResponse = await login(email, password);
            const cookies = cookiesFrom(loginResponse);
            const refreshRequest = (origin?: string) => {
                let req = request(app)
                    .post("/api/v1/auth/refresh")
                    .set("Cookie", `refresh_token=${cookies.refresh_token}; csrf_token=${cookies.csrf_token}`)
                    .set("X-CSRF-Token", cookies.csrf_token);
                if (origin) req = req.set("Origin", origin);
                return req;
            };

            const rejected = await refreshRequest("https://evil.example");
            expect(rejected.status).toBe(403);

            const accepted = await refreshRequest("https://app.example");
            expect(accepted.status).toBe(200);

            delete process.env.ALLOWED_ORIGINS;
            const withoutAllowlistLogin = await login(testEmail("origin-unconfigured"), password);
            const withoutAllowlistCookies = cookiesFrom(withoutAllowlistLogin);
            const ignoredOrigin = await request(app)
                .post("/api/v1/auth/refresh")
                .set("Origin", "https://evil.example")
                .set("Cookie", `refresh_token=${withoutAllowlistCookies.refresh_token}; csrf_token=${withoutAllowlistCookies.csrf_token}`)
                .set("X-CSRF-Token", withoutAllowlistCookies.csrf_token);
            expect(ignoredOrigin.status).toBe(200);
        } finally {
            if (oldAllowed === undefined) delete process.env.ALLOWED_ORIGINS;
            else process.env.ALLOWED_ORIGINS = oldAllowed;
        }
    });
});
