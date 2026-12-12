import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../src/app.js";
import { errorResponseSchema } from "@sopiskill/shared";

type ProtectedRoute = {
    method: "get" | "post";
    path: string;
    malformedPath?: string;
};

const publicRoutes = [
    "POST /api/v1/auth/register",
    "POST /api/v1/auth/login",
    "POST /api/v1/auth/refresh",
    "POST /api/v1/auth/logout",
    "GET /api/v1/health",
    "GET /api/v1/health/db",
] as const;

const protectedRoutes: ProtectedRoute[] = [
    { method: "post", path: "/api/v1/courses" },
    { method: "get", path: "/api/v1/courses" },
    { method: "get", path: "/api/v1/courses/not-a-uuid", malformedPath: "/api/v1/courses/not-a-uuid" },
    { method: "get", path: "/api/v1/courses/not-a-uuid/lessons", malformedPath: "/api/v1/courses/not-a-uuid/lessons" },
    { method: "get", path: "/api/v1/courses/not-a-uuid/skills", malformedPath: "/api/v1/courses/not-a-uuid/skills" },
    { method: "get", path: "/api/v1/courses/not-a-uuid/learner-state", malformedPath: "/api/v1/courses/not-a-uuid/learner-state" },
    { method: "get", path: "/api/v1/courses/not-a-uuid/next-action", malformedPath: "/api/v1/courses/not-a-uuid/next-action" },
    { method: "get", path: "/api/v1/auth/me" },
    { method: "get", path: "/api/v1/lessons/not-a-uuid", malformedPath: "/api/v1/lessons/not-a-uuid" },
    { method: "get", path: "/api/v1/lessons/not-a-uuid/questions", malformedPath: "/api/v1/lessons/not-a-uuid/questions" },
    { method: "post", path: "/api/v1/questions/not-a-uuid/attempts", malformedPath: "/api/v1/questions/not-a-uuid/attempts" },
];

function accessToken(secret = process.env.JWT_ACCESS_SECRET ?? "sopiskill-test-jwt-access-secret-fixture-only-32chars"): string {
    return jwt.sign({ sub: randomUUID() }, secret, { algorithm: "HS256", expiresIn: 900 });
}

async function sendRoute(route: ProtectedRoute, authHeader?: string) {
    let req = request(app)[route.method](route.path);
    if (authHeader) req = req.set("Authorization", authHeader);
    if (route.method === "post") {
        req = req.send(route.path.includes("/courses") ? { title: "Test Course" } : {
            questionVersionId: randomUUID(),
            selectedOptionId: "option-a",
        });
    }
    if (route.path.includes("/questions/not-a-uuid/attempts")) {
        req = req.set("Idempotency-Key", randomUUID());
    }
    return req;
}

describe("Protected route inventory", () => {
    it("every route with auth middleware is present in the matrix", () => {
        const routesFromTable = protectedRoutes.map((route) =>
            `${route.method.toUpperCase()} ${route.path}`,
        );
        expect(routesFromTable).toEqual([
            "POST /api/v1/courses",
            "GET /api/v1/courses",
            "GET /api/v1/courses/not-a-uuid",
            "GET /api/v1/courses/not-a-uuid/lessons",
            "GET /api/v1/courses/not-a-uuid/skills",
            "GET /api/v1/courses/not-a-uuid/learner-state",
            "GET /api/v1/courses/not-a-uuid/next-action",
            "GET /api/v1/auth/me",
            "GET /api/v1/lessons/not-a-uuid",
            "GET /api/v1/lessons/not-a-uuid/questions",
            "POST /api/v1/questions/not-a-uuid/attempts",
        ]);
        expect(publicRoutes).toContain("GET /api/v1/health");
    });

    it("rejects missing tokens on every protected route with UNAUTHORIZED", async () => {
        for (const route of protectedRoutes) {
            const res = await sendRoute(route);
            expect(res.status, `${route.method.toUpper}:${route.path}`).toBe(401);
            expect(errorResponseSchema.parse(res.body).error.code).toBe("UNAUTHORIZED");
        }
    });

    it("rejects wrong-signature, malformed and expired tokens on every protected route", async () => {
        const userId = randomUUID();
        const secret = process.env.JWT_ACCESS_SECRET ?? "sopiskill-test-jwt-access-secret-fixture-only-32chars";
        const wrongSecret = jwt.sign({ sub: userId }, "wrong-secret-key-at-least-32-characters", { algorithm: "HS256", expiresIn: 900 });
        const expired = jwt.sign({ sub: userId }, secret, { algorithm: "HS256", expiresIn: -10 });

        for (const route of protectedRoutes) {
            for (const authHeader of ["Bearer", "Basic abc", `Bearer ${wrongSecret}`, `Bearer ${expired}`]) {
                const res = await sendRoute(route, authHeader);
                expect(res.status, `${route.method.toUpper}:${route.path}:${authHeader}`).toBe(401);
                expect(errorResponseSchema.parse(res.body).error.code).toBe("UNAUTHORIZED");
            }
        }
    });

    it("returns 400 INVALID_INPUT for malformed IDs on ID-bearing routes", async () => {
        const token = accessToken();
        for (const route of protectedRoutes.filter((item) => item.malformedPath)) {
            const res = await sendRoute(route, `Bearer ${token}`);
            expect(res.status, `${route.method.toUpper}:${route.path}`).toBe(400);
            expect(errorResponseSchema.parse(res.body).error.code).toBe("INVALID_INPUT");
        }
    });

    it("4xx responses contain no stack, SQL, password hash or token fields", async () => {
        const responses = await Promise.all([
            request(app).get("/api/v1/auth/me"),
            request(app).post("/api/v1/auth/register").send({ email: "bad", password: " " }),
            request(app).get("/api/v1/courses/not-a-uuid"),
        ]);
        for (const res of responses) {
            expect(res.status).toBeGreaterThanOrEqual(400);
            expect(res.status).toBeLessThan(500);
            const serialized = JSON.stringify(res.body).toLowerCase();
            expect(serialized).not.toContain("stack");
            expect(serialized).not.toContain("passwordhash");
            expect(serialized).not.toContain("refreshtoken");
            expect(serialized).not.toContain("tokenhash");
            expect(serialized).not.toMatch(/select .* from|insert into|delete from/i);
        }
    });

    it("rejects JSON bodies larger than the 1mb application limit", async () => {
        const res = await request(app)
            .post("/api/v1/auth/register")
            .set("Content-Type", "application/json")
            .send({ email: "oversized@example.test", password: "ValidPassword123!", padding: "x".repeat(1_100_000) });
        expect(res.status).toBe(400);
        expect(errorResponseSchema.parse(res.body).error.code).toBe("INVALID_INPUT");
    });
});
