import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import request from "supertest";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { authMeResponseSchema, errorResponseSchema } from "@sopiskill/shared";

import { app } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";

const testEmails = new Set<string>();

function testEmail(prefix: string): string {
    const email = `${prefix}-${randomUUID()}@sopiskill.test`;
    testEmails.add(email);
    return email;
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
        await prisma.refreshSession.deleteMany({ where: { userId: user!.id } });
        await prisma.user.delete({ where: { email } });
        const response = await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${accessToken}`);
        expect(response.status).toBe(401);
        expect(errorResponseSchema.parse(response.body).error.code).toBe("UNAUTHORIZED");
    });
});
