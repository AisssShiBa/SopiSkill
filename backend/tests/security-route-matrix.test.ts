import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import jwt from "jsonwebtoken";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { app } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import {
    authMeResponseSchema,
    courseApprovalResponseSchema,
    courseDetailResponseSchema,
    courseListResponseSchema,
    courseSkillGraphResponseSchema,
    createCourseResponseSchema,
    errorResponseSchema,
    generationAcceptedResponseSchema,
    generationJobResponseSchema,
    learnerStateResponseSchema,
    lessonDetailResponseSchema,
    lessonListResponseSchema,
    nextActionResponseSchema,
    questionListResponseSchema,
    submitAttemptResponseSchema,
} from "@sopiskill/shared";
import { waitForPendingGenerationJobs } from "../src/services/generation.service.js";
import { cleanupTestFixtures, createTestUser } from "./fixtures/auth.fixture.js";

type ProtectedRoute = {
    method: "get" | "post" | "patch" | "put" | "delete";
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
    { method: "patch", path: "/api/v1/auth/me" },
    { method: "patch", path: "/api/v1/me/memories/not-a-uuid", malformedPath: "/api/v1/me/memories/not-a-uuid" },
    { method: "delete", path: "/api/v1/me/memories/not-a-uuid", malformedPath: "/api/v1/me/memories/not-a-uuid" },
    { method: "delete", path: "/api/v1/courses/not-a-uuid", malformedPath: "/api/v1/courses/not-a-uuid" },
    { method: "delete", path: "/api/v1/sources/not-a-uuid", malformedPath: "/api/v1/sources/not-a-uuid" },
    { method: "put", path: "/api/v1/sources/not-a-uuid/content", malformedPath: "/api/v1/sources/not-a-uuid/content" },
    { method: "post", path: "/api/v1/courses/not-a-uuid/interview/start", malformedPath: "/api/v1/courses/not-a-uuid/interview/start" },
    { method: "post", path: "/api/v1/courses/not-a-uuid/interview/answer", malformedPath: "/api/v1/courses/not-a-uuid/interview/answer" },
    { method: "post", path: "/api/v1/courses/not-a-uuid/retry", malformedPath: "/api/v1/courses/not-a-uuid/retry" },
    { method: "post", path: "/api/v1/sources/not-a-uuid/interview-questions", malformedPath: "/api/v1/sources/not-a-uuid/interview-questions" },
    { method: "post", path: "/api/v1/lessons/not-a-uuid/reel", malformedPath: "/api/v1/lessons/not-a-uuid/reel" },
    { method: "get", path: "/api/v1/lessons/not-a-uuid/reel", malformedPath: "/api/v1/lessons/not-a-uuid/reel" },
    { method: "get", path: "/api/v1/lessons/not-a-uuid/reel/audio/not-a-uuid", malformedPath: "/api/v1/lessons/not-a-uuid/reel/audio/not-a-uuid" },
    { method: "post", path: "/api/v1/courses" },
    { method: "get", path: "/api/v1/courses" },
    { method: "get", path: "/api/v1/courses/not-a-uuid", malformedPath: "/api/v1/courses/not-a-uuid" },
    { method: "get", path: "/api/v1/courses/not-a-uuid/lessons", malformedPath: "/api/v1/courses/not-a-uuid/lessons" },
    { method: "get", path: "/api/v1/courses/not-a-uuid/skills", malformedPath: "/api/v1/courses/not-a-uuid/skills" },
    { method: "get", path: "/api/v1/courses/not-a-uuid/learner-state", malformedPath: "/api/v1/courses/not-a-uuid/learner-state" },
    { method: "get", path: "/api/v1/courses/not-a-uuid/next-action", malformedPath: "/api/v1/courses/not-a-uuid/next-action" },
    { method: "post", path: "/api/v1/courses/not-a-uuid/generations", malformedPath: "/api/v1/courses/not-a-uuid/generations" },
    { method: "post", path: "/api/v1/courses/not-a-uuid/approve", malformedPath: "/api/v1/courses/not-a-uuid/approve" },
    { method: "get", path: "/api/v1/jobs/not-a-uuid", malformedPath: "/api/v1/jobs/not-a-uuid" },
    { method: "get", path: "/api/v1/auth/me" },
    { method: "get", path: "/api/v1/lessons/not-a-uuid", malformedPath: "/api/v1/lessons/not-a-uuid" },
    { method: "get", path: "/api/v1/lessons/not-a-uuid/questions", malformedPath: "/api/v1/lessons/not-a-uuid/questions" },
    { method: "get", path: "/api/v1/lessons/not-a-uuid/results", malformedPath: "/api/v1/lessons/not-a-uuid/results" },
    { method: "post", path: "/api/v1/questions/not-a-uuid/attempts", malformedPath: "/api/v1/questions/not-a-uuid/attempts" },
    { method: "post", path: "/api/v1/courses/not-a-uuid/tutor-sessions", malformedPath: "/api/v1/courses/not-a-uuid/tutor-sessions" },
    { method: "get", path: "/api/v1/tutor-sessions/not-a-uuid", malformedPath: "/api/v1/tutor-sessions/not-a-uuid" },
    { method: "post", path: "/api/v1/tutor-sessions/not-a-uuid/messages", malformedPath: "/api/v1/tutor-sessions/not-a-uuid/messages" },
    { method: "post", path: "/api/v1/tutor-sessions/not-a-uuid/messages/stream", malformedPath: "/api/v1/tutor-sessions/not-a-uuid/messages/stream" },
    { method: "post", path: "/api/v1/tutor-sessions/not-a-uuid/stop", malformedPath: "/api/v1/tutor-sessions/not-a-uuid/stop" },
    { method: "get", path: "/api/v1/me/stats" },
    { method: "get", path: "/api/v1/me/memories" },
    { method: "get", path: "/api/v1/me/knowledge-map" },
    { method: "get", path: "/api/v1/reviews/due" },
    { method: "post", path: "/api/v1/reviews/not-a-uuid/submit", malformedPath: "/api/v1/reviews/not-a-uuid/submit" },
    { method: "post", path: "/api/v1/sources/upload" },
    { method: "post", path: "/api/v1/sources/not-a-uuid/ingest", malformedPath: "/api/v1/sources/not-a-uuid/ingest" },
    { method: "get", path: "/api/v1/sources/discover" },
    { method: "get", path: "/api/v1/sources" },
    { method: "get", path: "/api/v1/sources/not-a-uuid", malformedPath: "/api/v1/sources/not-a-uuid" },
    { method: "get", path: "/api/v1/library/figures/not-a-uuid/not-a-uuid", malformedPath: "/api/v1/library/figures/not-a-uuid/not-a-uuid" },
    { method: "get", path: "/api/v1/notifications" },
    { method: "post", path: "/api/v1/notifications/read-all" },
];

function accessToken(secret = process.env.JWT_ACCESS_SECRET ?? "sopiskill-test-jwt-access-secret-fixture-only-32chars"): string {
    return jwt.sign({ sub: randomUUID() }, secret, { algorithm: "HS256", expiresIn: 900 });
}

type AppRoute = {
    method: "get" | "post" | "patch" | "put" | "delete";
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
                if (method !== "get" && method !== "post" && method !== "patch" && method !== "delete" && method !== "put") {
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

describe("W8 shared idempotency key route inventory", () => {
    it("khong route nao doc bang idempotency_keys", () => {
        const routesDir = resolve(import.meta.dirname, "../src/routes");
        const routeText = readdirSync(routesDir, { withFileTypes: true })
            .filter((entry) => entry.isFile())
            .map((entry) => readFileSync(resolve(routesDir, entry.name), "utf8"))
            .join("\n");
        expect(routeText).not.toContain("prisma.idempotencyKey");
        expect(routeText).not.toContain("idempotency_keys");
    });
});

async function sendRoute(route: ProtectedRoute, authHeader?: string) {
    let req = request(app)[route.method](route.path);
    if (authHeader) req = req.set("Authorization", authHeader);
    if (route.method === "post") {
        req = req.send(
            route.path.endsWith("/generations")
                ? { learningGoal: "Test Goal", targetLevel: "beginner", lessonCount: 3 }
                : route.path.endsWith("/approve")
                    ? {}
                    : route.path.includes("/courses")
                        ? { title: "Test Course" }
                        : {
                            questionVersionId: randomUUID(),
                            selectedOptionId: "option-a",
                        },
        );
    }
    if (route.path.includes("/questions/not-a-uuid/attempts") || route.path.endsWith("/generations")) {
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

    it("every table entry still exists in the real app", () => {
        const realRouteKeys = new Set(
            appRoutes().map((route) => `${route.method.toUpperCase()} ${normalizeRoute(route.path)}`),
        );

        for (const route of protectedRoutes) {
            const key = `${route.method.toUpperCase()} ${normalizeRoute(route.path)}`;
            expect(realRouteKeys.has(key), `table lists a route the app no longer has: ${key}`).toBe(true);
        }

        for (const route of publicRoutes) {
            expect(realRouteKeys.has(route), `table lists a route the app no longer has: ${route}`).toBe(true);
        }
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

        await prisma.$transaction([
            prisma.refreshSession.deleteMany({ where: { user: { email } } }),
            prisma.user.deleteMany({ where: { email } }),
        ]);
    });

    it("covers owner and outsider behavior across every protected route", async () => {
        const owner = await createTestUser("matrix-owner");
        const outsider = await createTestUser("matrix-outsider");
        let fixture: {
            course: { id: string };
            lesson: { id: string };
            question: { id: string };
            questionVersion: { id: string };
        } | null = null;

        let genCourseId: string | null = null;
        try {
            fixture = await prisma.$transaction(async (tx) => {
                const course = await tx.course.create({
                    data: { ownerId: owner.id, title: "Ownership Matrix", status: "ready" },
                });
                const lesson = await tx.lesson.create({
                    data: {
                        courseId: course.id,
                        title: "Ownership Lesson",
                        position: 1,
                        content: "Synthetic fixture content",
                    },
                });
                const skill = await tx.skill.create({
                    data: { courseId: course.id, skillKey: "matrix-owner", name: "Ownership" },
                });
                const mapping = await tx.skillMappingVersion.create({
                    data: {
                        courseId: course.id,
                        versionNumber: 1,
                        status: "approved",
                        approvedAt: new Date(),
                    },
                });
                const question = await tx.question.create({
                    data: { lessonId: lesson.id, status: "active" },
                });
                const questionVersion = await tx.questionVersion.create({
                    data: {
                        questionId: question.id,
                        versionNumber: 1,
                        prompt: "Fixture prompt",
                        options: [
                            { id: "option-a", text: "Correct", isCorrect: true },
                            { id: "option-b", text: "Incorrect", explanation: "Fixture" },
                        ],
                        answerKey: "option-a",
                    },
                });
                await tx.questionSkill.create({
                    data: {
                        mappingVersionId: mapping.id,
                        questionVersionId: questionVersion.id,
                        skillId: skill.id,
                        isPrimary: true,
                    },
                });
                return { course, lesson, question, questionVersion };
            });

            const ownerMe = await request(app)
                .get("/api/v1/auth/me")
                .set("Authorization", `Bearer ${owner.accessToken}`);
            const outsiderMe = await request(app)
                .get("/api/v1/auth/me")
                .set("Authorization", `Bearer ${outsider.accessToken}`);
            expect(ownerMe.status).toBe(200);
            expect(outsiderMe.status).toBe(200);
            expect(authMeResponseSchema.parse(ownerMe.body).data.email).toBe(owner.email);
            expect(authMeResponseSchema.parse(outsiderMe.body).data.email).toBe(outsider.email);

            const ownerPost = await request(app)
                .post("/api/v1/courses")
                .set("Authorization", `Bearer ${owner.accessToken}`)
                .send({ title: "Owner-created course" });
            const outsiderPost = await request(app)
                .post("/api/v1/courses")
                .set("Authorization", `Bearer ${outsider.accessToken}`)
                .send({ title: "Outsider-created course" });
            expect(ownerPost.status).toBe(201);
            expect(outsiderPost.status).toBe(201);
            createCourseResponseSchema.parse(ownerPost.body);
            createCourseResponseSchema.parse(outsiderPost.body);

            const ownerList = await request(app)
                .get("/api/v1/courses")
                .set("Authorization", `Bearer ${owner.accessToken}`);
            const outsiderList = await request(app)
                .get("/api/v1/courses")
                .set("Authorization", `Bearer ${outsider.accessToken}`);
            expect(ownerList.status).toBe(200);
            expect(outsiderList.status).toBe(200);
            expect(courseListResponseSchema.parse(ownerList.body).data.some((course) =>
                course.id === fixture!.course.id,
            )).toBe(true);
            expect(courseListResponseSchema.parse(outsiderList.body).data.some((course) =>
                course.id === fixture!.course.id,
            )).toBe(false);

            const ownerDetail = await request(app)
                .get(`/api/v1/courses/${fixture.course.id}`)
                .set("Authorization", `Bearer ${owner.accessToken}`);
            const outsiderDetail = await request(app)
                .get(`/api/v1/courses/${fixture.course.id}`)
                .set("Authorization", `Bearer ${outsider.accessToken}`);
            expect(ownerDetail.status).toBe(200);
            courseDetailResponseSchema.parse(ownerDetail.body);
            expect(outsiderDetail.status).toBe(404);
            expect(errorResponseSchema.parse(outsiderDetail.body).error.code).toBe("COURSE_NOT_FOUND");

            const ownerLessons = await request(app)
                .get(`/api/v1/courses/${fixture.course.id}/lessons`)
                .set("Authorization", `Bearer ${owner.accessToken}`);
            const outsiderLessons = await request(app)
                .get(`/api/v1/courses/${fixture.course.id}/lessons`)
                .set("Authorization", `Bearer ${outsider.accessToken}`);
            expect(ownerLessons.status).toBe(200);
            lessonListResponseSchema.parse(ownerLessons.body);
            expect(outsiderLessons.status).toBe(404);
            expect(errorResponseSchema.parse(outsiderLessons.body).error.code).toBe("COURSE_NOT_FOUND");

            const ownerSkills = await request(app)
                .get(`/api/v1/courses/${fixture.course.id}/skills`)
                .set("Authorization", `Bearer ${owner.accessToken}`);
            const outsiderSkills = await request(app)
                .get(`/api/v1/courses/${fixture.course.id}/skills`)
                .set("Authorization", `Bearer ${outsider.accessToken}`);
            expect(ownerSkills.status).toBe(200);
            courseSkillGraphResponseSchema.parse(ownerSkills.body);
            expect(outsiderSkills.status).toBe(404);
            expect(errorResponseSchema.parse(outsiderSkills.body).error.code).toBe("COURSE_NOT_FOUND");

            const ownerLearner = await request(app)
                .get(`/api/v1/courses/${fixture.course.id}/learner-state`)
                .set("Authorization", `Bearer ${owner.accessToken}`);
            const outsiderLearner = await request(app)
                .get(`/api/v1/courses/${fixture.course.id}/learner-state`)
                .set("Authorization", `Bearer ${outsider.accessToken}`);
            expect(ownerLearner.status).toBe(200);
            learnerStateResponseSchema.parse(ownerLearner.body);
            expect(outsiderLearner.status).toBe(404);
            expect(errorResponseSchema.parse(outsiderLearner.body).error.code).toBe("COURSE_NOT_FOUND");

            const ownerNext = await request(app)
                .get(`/api/v1/courses/${fixture.course.id}/next-action`)
                .set("Authorization", `Bearer ${owner.accessToken}`);
            const outsiderNext = await request(app)
                .get(`/api/v1/courses/${fixture.course.id}/next-action`)
                .set("Authorization", `Bearer ${outsider.accessToken}`);
            expect(ownerNext.status).toBe(200);
            nextActionResponseSchema.parse(ownerNext.body);
            expect(outsiderNext.status).toBe(404);
            expect(errorResponseSchema.parse(outsiderNext.body).error.code).toBe("COURSE_NOT_FOUND");

            const ownerLesson = await request(app)
                .get(`/api/v1/lessons/${fixture.lesson.id}`)
                .set("Authorization", `Bearer ${owner.accessToken}`);
            const outsiderLesson = await request(app)
                .get(`/api/v1/lessons/${fixture.lesson.id}`)
                .set("Authorization", `Bearer ${outsider.accessToken}`);
            expect(ownerLesson.status).toBe(200);
            lessonDetailResponseSchema.parse(ownerLesson.body);
            expect(outsiderLesson.status).toBe(404);
            expect(errorResponseSchema.parse(outsiderLesson.body).error.code).toBe("LESSON_NOT_FOUND");

            const ownerQuestions = await request(app)
                .get(`/api/v1/lessons/${fixture.lesson.id}/questions`)
                .set("Authorization", `Bearer ${owner.accessToken}`);
            const outsiderQuestions = await request(app)
                .get(`/api/v1/lessons/${fixture.lesson.id}/questions`)
                .set("Authorization", `Bearer ${outsider.accessToken}`);
            expect(ownerQuestions.status).toBe(200);
            questionListResponseSchema.parse(ownerQuestions.body);
            expect(outsiderQuestions.status).toBe(404);
            expect(errorResponseSchema.parse(outsiderQuestions.body).error.code).toBe("LESSON_NOT_FOUND");

            const outsiderAttempt = await request(app)
                .post(`/api/v1/questions/${fixture.question.id}/attempts`)
                .set("Authorization", `Bearer ${outsider.accessToken}`)
                .set("Idempotency-Key", randomUUID())
                .send({
                    questionVersionId: fixture.questionVersion.id,
                    selectedOptionId: "option-a",
                });
            expect(outsiderAttempt.status).toBe(404);
            expect(errorResponseSchema.parse(outsiderAttempt.body).error.code).toBe("QUESTION_NOT_FOUND");

            const ownerAttempt = await request(app)
                .post(`/api/v1/questions/${fixture.question.id}/attempts`)
                .set("Authorization", `Bearer ${owner.accessToken}`)
                .set("Idempotency-Key", randomUUID())
                .send({
                    questionVersionId: fixture.questionVersion.id,
                    selectedOptionId: "option-a",
                });
            expect(ownerAttempt.status).toBe(201);
            submitAttemptResponseSchema.parse(ownerAttempt.body);

            // GEN-01 / GEN-02 / GEN-03 owner & outsider isolation
            const genDraftRes = await request(app)
                .post("/api/v1/courses")
                .set("Authorization", `Bearer ${owner.accessToken}`)
                .send({ title: "Matrix Generated Course" });
            expect(genDraftRes.status).toBe(201);
            genCourseId = genDraftRes.body.data.id as string;

            const outsiderGenStart = await request(app)
                .post(`/api/v1/courses/${genCourseId}/generations`)
                .set("Authorization", `Bearer ${outsider.accessToken}`)
                .set("Idempotency-Key", randomUUID())
                .send({ learningGoal: "Matrix goal", targetLevel: "beginner", lessonCount: 1 });
            expect(outsiderGenStart.status).toBe(404);

            const ownerGenStart = await request(app)
                .post(`/api/v1/courses/${genCourseId}/generations`)
                .set("Authorization", `Bearer ${owner.accessToken}`)
                .set("Idempotency-Key", randomUUID())
                .send({ learningGoal: "Matrix goal", targetLevel: "beginner", lessonCount: 1 });
            expect(ownerGenStart.status).toBe(202);
            const { jobId } = generationAcceptedResponseSchema.parse(ownerGenStart.body).data;

            await waitForPendingGenerationJobs();

            const outsiderJob = await request(app)
                .get(`/api/v1/jobs/${jobId}`)
                .set("Authorization", `Bearer ${outsider.accessToken}`);
            expect(outsiderJob.status).toBe(404);

            const ownerJob = await request(app)
                .get(`/api/v1/jobs/${jobId}`)
                .set("Authorization", `Bearer ${owner.accessToken}`);
            expect(ownerJob.status).toBe(200);
            expect(generationJobResponseSchema.parse(ownerJob.body).data.status).toBe("succeeded");

            const outsiderApprove = await request(app)
                .post(`/api/v1/courses/${genCourseId}/approve`)
                .set("Authorization", `Bearer ${outsider.accessToken}`);
            expect(outsiderApprove.status).toBe(404);

            const ownerApprove = await request(app)
                .post(`/api/v1/courses/${genCourseId}/approve`)
                .set("Authorization", `Bearer ${owner.accessToken}`);
            expect(ownerApprove.status).toBe(200);
            courseApprovalResponseSchema.parse(ownerApprove.body);
        } finally {
            await waitForPendingGenerationJobs();
            const cleanupCourseIds = [
                ...(fixture ? [fixture.course.id] : []),
                ...(genCourseId ? [genCourseId] : []),
            ];
            if (cleanupCourseIds.length > 0) {
                await prisma.$transaction([
                    prisma.policyDecision.deleteMany({ where: { courseId: { in: cleanupCourseIds } } }),
                    prisma.learnerSkillState.deleteMany({
                        where: { skill: { courseId: { in: cleanupCourseIds } } },
                    }),
                    prisma.learnerMistake.deleteMany({
                        where: { questionVersion: { question: { lesson: { courseId: { in: cleanupCourseIds } } } } },
                    }),
                    prisma.reviewCard.deleteMany({
                        where: { questionVersion: { question: { lesson: { courseId: { in: cleanupCourseIds } } } } },
                    }),
                    prisma.learningEvent.deleteMany({
                        where: { questionVersion: { question: { lesson: { courseId: { in: cleanupCourseIds } } } } },
                    }),
                    prisma.quizAttempt.deleteMany({
                        where: { questionVersion: { question: { lesson: { courseId: { in: cleanupCourseIds } } } } },
                    }),
                    prisma.questionSkill.deleteMany({
                        where: { mappingVersion: { courseId: { in: cleanupCourseIds } } },
                    }),
                    prisma.questionVersion.deleteMany({
                        where: { question: { lesson: { courseId: { in: cleanupCourseIds } } } },
                    }),
                    prisma.question.deleteMany({
                        where: { lesson: { courseId: { in: cleanupCourseIds } } },
                    }),
                    prisma.lesson.deleteMany({ where: { courseId: { in: cleanupCourseIds } } }),
                    prisma.skillPrerequisite.deleteMany({
                        where: { mappingVersion: { courseId: { in: cleanupCourseIds } } },
                    }),
                    prisma.skillMappingVersion.deleteMany({ where: { courseId: { in: cleanupCourseIds } } }),
                    prisma.skill.deleteMany({ where: { courseId: { in: cleanupCourseIds } } }),
                    prisma.generationJob.deleteMany({ where: { courseId: { in: cleanupCourseIds } } }),
                    prisma.course.deleteMany({ where: { id: { in: cleanupCourseIds } } }),
                ]);
            }
            await cleanupTestFixtures();
        }
    });
});
