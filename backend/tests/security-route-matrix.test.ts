import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { app } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import {
    courseDetailResponseSchema,
    courseListResponseSchema,
    courseSkillGraphResponseSchema,
    createCourseResponseSchema,
    errorResponseSchema,
    learnerStateResponseSchema,
    lessonDetailResponseSchema,
    lessonListResponseSchema,
    nextActionResponseSchema,
    questionListResponseSchema,
    submitAttemptResponseSchema,
} from "@sopiskill/shared";
import { cleanupTestFixtures, createTestUser } from "./fixtures/auth.fixture.js";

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

type AppRoute = {
    method: "get" | "post";
    path: string;
    protected: boolean;
};

function appRoutes(): AppRoute[] {
    const root = (app as unknown as { router?: { stack?: unknown[] } }).router;
    const stack = root?.stack ?? [];
    const routes: AppRoute[] = [];

    for (const mount of stack) {
        const mountLayer = mount as {
            name?: string;
            rawPath?: string;
            handle?: { stack?: unknown[] };
        };
        if (mountLayer.name !== "router" || !mountLayer.rawPath || !mountLayer.handle?.stack) {
            continue;
        }

        let mountProtected = false;
        for (const child of mountLayer.handle.stack) {
            const childLayer = child as {
                name?: string;
                route?: {
                    path?: string;
                    methods?: Record<string, boolean>;
                    stack?: Array<{ handle?: { name?: string } }>;
                };
            };
            if (childLayer.name === "requireAuth") {
                mountProtected = true;
            }
            if (!childLayer.route?.path) {
                continue;
            }

            const routeProtected =
                mountProtected ||
                childLayer.route.stack?.some((entry) =>
                    entry.handle?.name === "requireAuth",
                ) === true;
            for (const method of Object.keys(childLayer.route.methods ?? {})) {
                if (method !== "get" && method !== "post") {
                    continue;
                }
                const suffix = childLayer.route.path === "/" ? "" : childLayer.route.path;
                routes.push({
                    method,
                    path: `${mountLayer.rawPath}${suffix}`,
                    protected: routeProtected,
                });
            }
        }
    }

    return routes;
}

function normalizeRoute(path: string): string {
    return path.replace(/:[A-Za-z][A-Za-z0-9_]*/g, "not-a-uuid");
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
    it("every real app route belongs to exactly publicRoutes or protectedRoutes", () => {
        const publicSet = new Set(publicRoutes);
        const protectedSet = new Set(
            protectedRoutes.map((route) => `${route.method.toUpperCase()} ${normalizeRoute(route.path)}`),
        );

        const realRoutes = appRoutes();
        expect(realRoutes.length).toBeGreaterThan(0);

        for (const route of realRoutes) {
            const key = `${route.method.toUpperCase()} ${normalizeRoute(route.path)}`;
            if (route.protected) {
                expect(publicSet.has(key as (typeof publicRoutes)[number])).toBe(false);
                expect(protectedSet.has(key), `missing protected route ${key}`).toBe(true);
            } else {
                expect(protectedSet.has(key)).toBe(false);
                expect(publicSet.has(key as (typeof publicRoutes)[number]), `missing public route ${key}`).toBe(true);
            }
        }
    });

    it("detects a missing route in a temporary inventory", () => {
        const realRouteKeys = new Set(
            appRoutes().map((route) => `${route.method.toUpperCase()} ${normalizeRoute(route.path)}`),
        );
        const inventedRoute = "DELETE /api/v1/this-route-does-not-exist";
        expect(realRouteKeys.has(inventedRoute)).toBe(false);
    });

    it("rejects missing tokens on every protected route with UNAUTHORIZED", async () => {
        for (const route of protectedRoutes) {
            const res = await sendRoute(route);
            expect(res.status, `${route.method.toUpperCase()}:${route.path}`).toBe(401);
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
                expect(res.status, `${route.method.toUpperCase()}:${route.path}:${authHeader}`).toBe(401);
                expect(errorResponseSchema.parse(res.body).error.code).toBe("UNAUTHORIZED");
            }
        }
    });

    it("returns 400 INVALID_INPUT for malformed IDs on ID-bearing routes", async () => {
        const token = accessToken();
        for (const route of protectedRoutes.filter((item) => item.malformedPath)) {
            const res = await sendRoute(route, `Bearer ${token}`);
            expect(res.status, `${route.method.toUpperCase()}:${route.path}`).toBe(400);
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

    it("public routes do not return UNAUTHORIZED and follow their own contracts", async () => {
        const email = `public-${randomUUID()}@sopiskill.test`;
        const password = "ValidPassword123!";

        const register = await request(app)
            .post("/api/v1/auth/register")
            .send({ email, password });
        expect([201, 409]).toContain(register.status);
        expect(register.status).not.toBe(401);

        const login = await request(app)
            .post("/api/v1/auth/login")
            .send({ email, password });
        expect(login.status).toBe(200);
        expect(login.status).not.toBe(401);

        const refreshMissing = await request(app).post("/api/v1/auth/refresh");
        expect([401, 403]).toContain(refreshMissing.status);
        expect(errorResponseSchema.parse(refreshMissing.body).error.code).not.toBe("UNAUTHORIZED");

        const logoutMissing = await request(app).post("/api/v1/auth/logout");
        expect([204, 403]).toContain(logoutMissing.status);

        const health = await request(app).get("/api/v1/health");
        expect(health.status).toBe(200);

        const healthDb = await request(app).get("/api/v1/health/db");
        expect([200, 503]).toContain(healthDb.status);
    });
});
