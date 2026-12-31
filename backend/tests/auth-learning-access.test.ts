import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import {
    authLoginResponseSchema,
    authRefreshResponseSchema,
    errorResponseSchema,
    learnerStateResponseSchema,
    nextActionResponseSchema,
} from "@sopiskill/shared";

import { app } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";

function cookiesFrom(response: request.Response): Record<string, string> {
    const result: Record<string, string> = {};
    for (const cookie of (response.headers["set-cookie"] ?? []) as unknown as string[]) {
        const pair = cookie.split(";")[0];
        const separator = pair.indexOf("=");
        result[pair.slice(0, separator)] = pair.slice(separator + 1);
    }
    return result;
}

async function registerAndLogin(email: string, password: string) {
    const registration = await request(app)
        .post("/api/v1/auth/register")
        .send({ email, password });
    expect(registration.status).toBe(201);

    const login = await request(app)
        .post("/api/v1/auth/login")
        .send({ email, password });
    expect(login.status).toBe(200);

    const loginData = authLoginResponseSchema.parse(login.body).data;
    return {
        userId: loginData.user.id,
        accessToken: loginData.accessToken,
        cookies: cookiesFrom(login),
    };
}

describe("AUTH learning API access", () => {
    let userIds: string[] = [];
    let courseIds: string[] = [];

    afterAll(async () => {
        try {
            if (courseIds.length > 0) {
                await prisma.$transaction([
                    prisma.policyDecision.deleteMany({ where: { courseId: { in: courseIds } } }),
                    prisma.learnerSkillState.deleteMany({
                        where: { skill: { courseId: { in: courseIds } } },
                    }),
                    prisma.learnerMistake.deleteMany({
                        where: { skill: { courseId: { in: courseIds } } },
                    }),
                    prisma.reviewCard.deleteMany({
                        where: { skill: { courseId: { in: courseIds } } },
                    }),
                    prisma.learningEvent.deleteMany({
                        where: { skill: { courseId: { in: courseIds } } },
                    }),
                    prisma.quizAttempt.deleteMany({
                        where: { mappingVersion: { courseId: { in: courseIds } } },
                    }),
                    prisma.lesson.deleteMany({ where: { courseId: { in: courseIds } } }),
                    prisma.skill.deleteMany({ where: { courseId: { in: courseIds } } }),
                    prisma.skillMappingVersion.deleteMany({ where: { courseId: { in: courseIds } } }),
                    prisma.course.deleteMany({ where: { id: { in: courseIds } } }),
                ]);
            }
            if (userIds.length > 0) {
                await prisma.$transaction([
                    prisma.refreshSession.deleteMany({ where: { userId: { in: userIds } } }),
                    prisma.user.deleteMany({ where: { id: { in: userIds } } }),
                ]);
            }
        } finally {
            await prisma.$disconnect();
        }
    });

    it("owner reaches learner-state and next-action with login token and refreshed token", async () => {
        const password = "AuthLearningTest123!";
        const ownerEmail = `auth-learning-owner-${randomUUID()}@sopiskill.test`;
        const outsiderEmail = `auth-learning-outsider-${randomUUID()}@sopiskill.test`;

        const owner = await registerAndLogin(ownerEmail, password);
        const outsider = await registerAndLogin(outsiderEmail, password);
        userIds = [owner.userId, outsider.userId];

        const course = await prisma.course.create({
            data: { ownerId: owner.userId, title: "Auth learning access", status: "ready" },
        });
        courseIds = [course.id];
        await prisma.skill.create({
            data: { courseId: course.id, skillKey: "auth-learning-kc", name: "Auth learning KC" },
        });

        const loginLearner = await request(app)
            .get(`/api/v1/courses/${course.id}/learner-state`)
            .set("Authorization", `Bearer ${owner.accessToken}`);
        expect(loginLearner.status).toBe(200);
        const loginLearnerData = learnerStateResponseSchema.parse(loginLearner.body);
        expect(loginLearnerData.data.courseId).toBe(course.id);
        expect(loginLearnerData.data.skills).toHaveLength(1);

        const loginNext = await request(app)
            .get(`/api/v1/courses/${course.id}/next-action`)
            .set("Authorization", `Bearer ${owner.accessToken}`);
        expect(loginNext.status).toBe(200);
        nextActionResponseSchema.parse(loginNext.body);

        const oldRefresh = owner.cookies.refresh_token;
        const oldCsrf = owner.cookies.csrf_token;
        const refresh = await request(app)
            .post("/api/v1/auth/refresh")
            .set("Cookie", `refresh_token=${oldRefresh}; csrf_token=${oldCsrf}`)
            .set("X-CSRF-Token", oldCsrf);
        expect(refresh.status).toBe(200);
        const refreshedToken = authRefreshResponseSchema.parse(refresh.body).data.accessToken;
        const refreshedCookies = cookiesFrom(refresh);
        expect(refreshedCookies.refresh_token).not.toBe(oldRefresh);

        const reusedOldRefresh = await request(app)
            .post("/api/v1/auth/refresh")
            .set("Cookie", `refresh_token=${oldRefresh}; csrf_token=${oldCsrf}`)
            .set("X-CSRF-Token", oldCsrf);
        expect(reusedOldRefresh.status).toBe(401);
        expect(errorResponseSchema.parse(reusedOldRefresh.body).error.code).toBe("REFRESH_TOKEN_INVALID");

        const refreshedLearner = await request(app)
            .get(`/api/v1/courses/${course.id}/learner-state`)
            .set("Authorization", `Bearer ${refreshedToken}`);
        expect(refreshedLearner.status).toBe(200);
        const refreshedLearnerData = learnerStateResponseSchema.parse(refreshedLearner.body);
        expect(refreshedLearnerData.data.courseId).toBe(course.id);
        expect(refreshedLearnerData.data.skills).toHaveLength(1);

        const refreshedNext = await request(app)
            .get(`/api/v1/courses/${course.id}/next-action`)
            .set("Authorization", `Bearer ${refreshedToken}`);
        expect(refreshedNext.status).toBe(200);
        nextActionResponseSchema.parse(refreshedNext.body);

        const outsiderLearner = await request(app)
            .get(`/api/v1/courses/${course.id}/learner-state`)
            .set("Authorization", `Bearer ${outsider.accessToken}`);
        expect(outsiderLearner.status).toBe(404);
        expect(errorResponseSchema.parse(outsiderLearner.body).error.code).toBe("COURSE_NOT_FOUND");

        const outsiderNext = await request(app)
            .get(`/api/v1/courses/${course.id}/next-action`)
            .set("Authorization", `Bearer ${outsider.accessToken}`);
        expect(outsiderNext.status).toBe(404);
        expect(errorResponseSchema.parse(outsiderNext.body).error.code).toBe("COURSE_NOT_FOUND");
    });
});
