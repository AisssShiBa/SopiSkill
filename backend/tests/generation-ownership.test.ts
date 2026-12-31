import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, afterEach, describe, expect, it } from "vitest";

import { errorResponseSchema } from "@sopiskill/shared";

import { app } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import { createTestUser } from "./fixtures/auth.fixture.js";

const userIds = new Set<string>();
const courseIds = new Set<string>();
const jobIds = new Set<string>();

async function createUser(label: string) {
    const user = await createTestUser(label);
    userIds.add(user.id);
    return user;
}

async function createCourse(ownerId: string, status: "draft" | "awaiting_approval" = "draft") {
    const course = await prisma.course.create({
        data: { ownerId, title: "W6 ownership", status },
    });
    courseIds.add(course.id);
    return course;
}

async function cleanup() {
    if (jobIds.size > 0) {
        await prisma.generationJob.deleteMany({ where: { id: { in: [...jobIds] } } });
    }
    if (courseIds.size > 0) {
        await prisma.policyDecision.deleteMany({ where: { courseId: { in: [...courseIds] } } });
        await prisma.learnerSkillState.deleteMany({ where: { skill: { courseId: { in: [...courseIds] } } } });
        await prisma.learnerMistake.deleteMany({ where: { questionVersion: { question: { lesson: { courseId: { in: [...courseIds] } } } } } });
        await prisma.reviewCard.deleteMany({ where: { questionVersion: { question: { lesson: { courseId: { in: [...courseIds] } } } } } });
        await prisma.learningEvent.deleteMany({ where: { questionVersion: { question: { lesson: { courseId: { in: [...courseIds] } } } } } });
        await prisma.quizAttempt.deleteMany({ where: { questionVersion: { question: { lesson: { courseId: { in: [...courseIds] } } } } } });
        await prisma.generationJob.deleteMany({ where: { courseId: { in: [...courseIds] } } });
        await prisma.lesson.deleteMany({ where: { courseId: { in: [...courseIds] } } });
        await prisma.skillPrerequisite.deleteMany({ where: { mappingVersion: { courseId: { in: [...courseIds] } } } });
        await prisma.questionSkill.deleteMany({ where: { mappingVersion: { courseId: { in: [...courseIds] } } } });
        await prisma.questionVersion.deleteMany({ where: { question: { lesson: { courseId: { in: [...courseIds] } } } } });
        await prisma.question.deleteMany({ where: { lesson: { courseId: { in: [...courseIds] } } } });
        await prisma.skillMappingVersion.deleteMany({ where: { courseId: { in: [...courseIds] } } });
        await prisma.skill.deleteMany({ where: { courseId: { in: [...courseIds] } } });
        await prisma.course.deleteMany({ where: { id: { in: [...courseIds] } } });
    }
    if (userIds.size > 0) {
        await prisma.refreshSession.deleteMany({ where: { userId: { in: [...userIds] } } });
        await prisma.user.deleteMany({ where: { id: { in: [...userIds] } } });
    }
    jobIds.clear();
    courseIds.clear();
    userIds.clear();
}

afterEach(cleanup);
afterAll(cleanup);

describe("GEN ownership độc lập", () => {
    it("GEN-01/02/03 từ chối thiếu token và ID sai định dạng", async () => {
        await request(app)
            .post("/api/v1/courses/not-a-uuid/generations")
            .set("Idempotency-Key", randomUUID())
            .send({ learningGoal: "test", targetLevel: "beginner", lessonCount: 1 })
            .expect(401);
        await request(app)
            .get("/api/v1/jobs/not-a-uuid")
            .expect(401);
        await request(app)
            .post("/api/v1/courses/not-a-uuid/approve")
            .expect(401);

        const owner = await createUser("gen-invalid-owner");
        await request(app)
            .post("/api/v1/courses/not-a-uuid/generations")
            .auth(owner.accessToken, { type: "bearer" })
            .set("Idempotency-Key", randomUUID())
            .send({ learningGoal: "test", targetLevel: "beginner", lessonCount: 1 })
            .expect(400);
        await request(app)
            .get("/api/v1/jobs/not-a-uuid")
            .auth(owner.accessToken, { type: "bearer" })
            .expect(400);
        await request(app)
            .post("/api/v1/courses/not-a-uuid/approve")
            .auth(owner.accessToken, { type: "bearer" })
            .expect(400);
    });

    it("B approve khóa của A 404 và trạng thái khóa không đổi", async () => {
        const owner = await createUser("gen-owner");
        const outsider = await createUser("gen-outsider");
        const course = await createCourse(owner.id, "awaiting_approval");

        const response = await request(app)
            .post(`/api/v1/courses/${course.id}/approve`)
            .auth(outsider.accessToken, { type: "bearer" });

        expect(response.status).toBe(404);
        expect(errorResponseSchema.parse(response.body).error.code).toBe("COURSE_NOT_FOUND");
        expect((await prisma.course.findUniqueOrThrow({ where: { id: course.id } })).status).toBe("awaiting_approval");
    });

    it("B GET job của A không lộ body và nhận JOB_NOT_FOUND", async () => {
        const owner = await createUser("gen-job-owner");
        const outsider = await createUser("gen-job-outsider");
        const course = await createCourse(owner.id);
        const job = await prisma.generationJob.create({
            data: {
                courseId: course.id,
                userId: owner.id,
                idempotencyKey: randomUUID(),
                learningGoal: "learning-goal-private",
                targetLevel: "beginner",
                lessonCount: 2,
            },
        });
        jobIds.add(job.id);

        const response = await request(app)
            .get(`/api/v1/jobs/${job.id}`)
            .auth(outsider.accessToken, { type: "bearer" });

        expect(response.status).toBe(404);
        expect(errorResponseSchema.parse(response.body).error.code).toBe("JOB_NOT_FOUND");
        expect(JSON.stringify(response.body)).not.toContain(job.id);
        expect(JSON.stringify(response.body)).not.toContain(course.id);
        expect(JSON.stringify(response.body)).not.toContain("learning-goal-private");
    });

    it("Idempotency-Key trùng key A nhưng B gọi khóa A không nhận job và không tạo bản ghi", async () => {
        const owner = await createUser("gen-key-owner");
        const outsider = await createUser("gen-key-outsider");
        const ownerCourse = await createCourse(owner.id);
        const key = randomUUID();
        const ownerJob = await prisma.generationJob.create({
            data: {
                courseId: ownerCourse.id,
                userId: owner.id,
                idempotencyKey: key,
                learningGoal: "Owner payload",
                targetLevel: "beginner",
                lessonCount: 2,
            },
        });
        jobIds.add(ownerJob.id);

        const before = await prisma.generationJob.count();
        const response = await request(app)
            .post(`/api/v1/courses/${ownerCourse.id}/generations`)
            .auth(outsider.accessToken, { type: "bearer" })
            .set("Idempotency-Key", key)
            .send({ learningGoal: "Outsider payload", targetLevel: "beginner", lessonCount: 3 });

        expect(response.status).toBe(404);
        expect(errorResponseSchema.parse(response.body).error.code).toBe("COURSE_NOT_FOUND");
        expect(JSON.stringify(response.body)).not.toContain(ownerJob.id);
        expect(await prisma.generationJob.count({ where: { userId: outsider.id } })).toBe(0);
        expect(await prisma.generationJob.count()).toBe(before);
        expect(await prisma.generationJob.count({
            where: { courseId: ownerCourse.id, userId: outsider.id },
        })).toBe(0);
    });
});
