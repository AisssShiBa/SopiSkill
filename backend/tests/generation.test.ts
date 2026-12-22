import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, afterEach, describe, expect, it } from "vitest";

import {
    courseApprovalResponseSchema,
    courseSkillGraphResponseSchema,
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

import { app } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import { setGenerationAdapterForTests } from "../src/services/generation-adapter.js";
import {
    processGenerationJob,
    waitForPendingGenerationJobs,
} from "../src/services/generation.service.js";
import { createTestUser } from "./fixtures/auth.fixture.js";

const createdUserIds = new Set<string>();
const createdCourseIds = new Set<string>();

async function createUser(label: string) {
    const user = await createTestUser(label);
    createdUserIds.add(user.id);
    return user;
}

async function cleanupGeneratedData(): Promise<void> {
    await waitForPendingGenerationJobs();

    const courseIds = Array.from(createdCourseIds);
    const userIds = Array.from(createdUserIds);

    if (courseIds.length > 0) {
        await prisma.$transaction([
            prisma.policyDecision.deleteMany({ where: { courseId: { in: courseIds } } }),
            prisma.learnerSkillState.deleteMany({ where: { skill: { courseId: { in: courseIds } } } }),
            prisma.learningEvent.deleteMany({
                where: { questionVersion: { question: { lesson: { courseId: { in: courseIds } } } } },
            }),
            prisma.quizAttempt.deleteMany({
                where: { questionVersion: { question: { lesson: { courseId: { in: courseIds } } } } },
            }),
            prisma.questionSkill.deleteMany({ where: { mappingVersion: { courseId: { in: courseIds } } } }),
            prisma.questionVersion.deleteMany({
                where: { question: { lesson: { courseId: { in: courseIds } } } },
            }),
            prisma.question.deleteMany({ where: { lesson: { courseId: { in: courseIds } } } }),
            prisma.lesson.deleteMany({ where: { courseId: { in: courseIds } } }),
            prisma.skillPrerequisite.deleteMany({ where: { mappingVersion: { courseId: { in: courseIds } } } }),
            prisma.skillMappingVersion.deleteMany({ where: { courseId: { in: courseIds } } }),
            prisma.skill.deleteMany({ where: { courseId: { in: courseIds } } }),
            prisma.generationJob.deleteMany({ where: { courseId: { in: courseIds } } }),
            prisma.course.deleteMany({ where: { id: { in: courseIds } } }),
        ]);
        createdCourseIds.clear();
    }

    if (userIds.length > 0) {
        await prisma.$transaction([
            prisma.idempotencyKey.deleteMany({ where: { userId: { in: userIds } } }),
            prisma.refreshSession.deleteMany({ where: { userId: { in: userIds } } }),
            prisma.user.deleteMany({ where: { id: { in: userIds } } }),
        ]);
        createdUserIds.clear();
    }
}

async function createDraftCourseViaApi(token: string, title = "Generated Course Draft"): Promise<string> {
    const res = await request(app)
        .post("/api/v1/courses")
        .set("Authorization", `Bearer ${token}`)
        .send({ title });
    expect(res.status).toBe(201);
    const courseId = res.body.data.id as string;
    createdCourseIds.add(courseId);
    return courseId;
}

describe("W6-GEN-API: GEN-01, GEN-02, GEN-03 & P0 integration", () => {
    afterEach(async () => {
        setGenerationAdapterForTests(null);
        await cleanupGeneratedData();
    });

    afterAll(async () => {
        await cleanupGeneratedData();
    });

    it("GEN-01: validates input, enforces Idempotency-Key, handles replay vs 409 conflict & course state conflict", async () => {
        const owner = await createUser("gen01-owner");
        const outsider = await createUser("gen01-outsider");
        const courseId = await createDraftCourseViaApi(owner.accessToken);
        const body = {
            learningGoal: "Cấu trúc dữ liệu ngăn xếp và hàng đợi",
            targetLevel: "beginner",
            lessonCount: 2,
        };

        // Missing Idempotency-Key -> 400
        const missingKey = await request(app)
            .post(`/api/v1/courses/${courseId}/generations`)
            .set("Authorization", `Bearer ${owner.accessToken}`)
            .send(body);
        expect(missingKey.status).toBe(400);
        expect(errorResponseSchema.parse(missingKey.body).error.code).toBe("INVALID_INPUT");

        // Extra unknown field -> 400 strictObject
        const extraField = await request(app)
            .post(`/api/v1/courses/${courseId}/generations`)
            .set("Authorization", `Bearer ${owner.accessToken}`)
            .set("Idempotency-Key", randomUUID())
            .send({ ...body, extra: "not-allowed" });
        expect(extraField.status).toBe(400);
        expect(errorResponseSchema.parse(extraField.body).error.code).toBe("INVALID_INPUT");

        // Outsider -> 404 COURSE_NOT_FOUND
        const outsiderRes = await request(app)
            .post(`/api/v1/courses/${courseId}/generations`)
            .set("Authorization", `Bearer ${outsider.accessToken}`)
            .set("Idempotency-Key", randomUUID())
            .send(body);
        expect(outsiderRes.status).toBe(404);
        expect(errorResponseSchema.parse(outsiderRes.body).error.code).toBe("COURSE_NOT_FOUND");

        // Valid GEN-01 request -> 202 Accepted
        const idempotencyKey = randomUUID();
        const createdRes = await request(app)
            .post(`/api/v1/courses/${courseId}/generations`)
            .set("Authorization", `Bearer ${owner.accessToken}`)
            .set("Idempotency-Key", idempotencyKey)
            .send(body);
        expect(createdRes.status).toBe(202);
        const accepted = generationAcceptedResponseSchema.parse(createdRes.body).data;
        expect(accepted.courseId).toBe(courseId);
        expect(accepted.jobStatus).toBe("queued");
        expect(accepted.courseStatus).toBe("generating");

        // Replay with same key and identical payload -> 202 same jobId, no duplicate row
        const replayRes = await request(app)
            .post(`/api/v1/courses/${courseId}/generations`)
            .set("Authorization", `Bearer ${owner.accessToken}`)
            .set("Idempotency-Key", idempotencyKey)
            .send(body);
        expect(replayRes.status).toBe(202);
        expect(generationAcceptedResponseSchema.parse(replayRes.body).data.jobId).toBe(accepted.jobId);

        // Same key with different payload -> 409 IDEMPOTENCY_CONFLICT
        const conflictKeyRes = await request(app)
            .post(`/api/v1/courses/${courseId}/generations`)
            .set("Authorization", `Bearer ${owner.accessToken}`)
            .set("Idempotency-Key", idempotencyKey)
            .send({ ...body, lessonCount: 4 });
        expect(conflictKeyRes.status).toBe(409);
        expect(errorResponseSchema.parse(conflictKeyRes.body).error.code).toBe("IDEMPOTENCY_CONFLICT");

        // Different key while course is no longer draft -> 409 COURSE_STATE_CONFLICT
        const stateConflictRes = await request(app)
            .post(`/api/v1/courses/${courseId}/generations`)
            .set("Authorization", `Bearer ${owner.accessToken}`)
            .set("Idempotency-Key", randomUUID())
            .send(body);
        expect(stateConflictRes.status).toBe(409);
        expect(errorResponseSchema.parse(stateConflictRes.body).error.code).toBe("COURSE_STATE_CONFLICT");

        await waitForPendingGenerationJobs();
        const jobs = await prisma.generationJob.findMany({ where: { courseId } });
        expect(jobs).toHaveLength(1);
        expect(jobs[0].provider).toBe("mock");
        expect(jobs[0].modelName).toBe("sopiskill-structured-fixture-v1");
    });

    it("GEN-02 + Adapter failure: records failed job status and course failed state when adapter output is invalid", async () => {
        const owner = await createUser("gen02-owner");
        const outsider = await createUser("gen02-outsider");
        const courseId = await createDraftCourseViaApi(owner.accessToken, "Invalid Adapter Output");

        setGenerationAdapterForTests({
            provider: "broken-mock",
            modelName: "broken-v1",
            async generate() {
                return { skills: [], prerequisites: [], lessons: [] };
            },
        });

        const startRes = await request(app)
            .post(`/api/v1/courses/${courseId}/generations`)
            .set("Authorization", `Bearer ${owner.accessToken}`)
            .set("Idempotency-Key", randomUUID())
            .send({ learningGoal: "Test invalid output", targetLevel: "beginner", lessonCount: 2 });
        expect(startRes.status).toBe(202);
        const { jobId } = generationAcceptedResponseSchema.parse(startRes.body).data;

        await waitForPendingGenerationJobs();

        const outsiderJob = await request(app)
            .get(`/api/v1/jobs/${jobId}`)
            .set("Authorization", `Bearer ${outsider.accessToken}`);
        expect(outsiderJob.status).toBe(404);
        expect(errorResponseSchema.parse(outsiderJob.body).error.code).toBe("JOB_NOT_FOUND");

        const ownerJob = await request(app)
            .get(`/api/v1/jobs/${jobId}`)
            .set("Authorization", `Bearer ${owner.accessToken}`);
        expect(ownerJob.status).toBe(200);
        const jobDto = generationJobResponseSchema.parse(ownerJob.body).data;
        expect(jobDto.status).toBe("failed");
        expect(jobDto.finishedAt).toBeTruthy();

        const dbCourse = await prisma.course.findUniqueOrThrow({ where: { id: courseId } });
        const dbJob = await prisma.generationJob.findUniqueOrThrow({ where: { id: jobId } });
        expect(dbCourse.status).toBe("failed");
        expect(dbJob.errorCode).toBe("INVALID_GENERATION_OUTPUT");
        expect(dbJob.provider).toBe("broken-mock");
        expect(dbJob.modelName).toBe("broken-v1");
    });

    it("GEN-03: blocks approval on DAG cycle or incomplete primary KC mapping, and approves valid draft cleanly", async () => {
        const owner = await createUser("gen03-owner");
        const outsider = await createUser("gen03-outsider");
        const courseId = await createDraftCourseViaApi(owner.accessToken, "Validation Guardrails");

        // Approve while draft -> 409 COURSE_STATE_CONFLICT
        const draftApprove = await request(app)
            .post(`/api/v1/courses/${courseId}/approve`)
            .set("Authorization", `Bearer ${owner.accessToken}`);
        expect(draftApprove.status).toBe(409);
        expect(errorResponseSchema.parse(draftApprove.body).error.code).toBe("COURSE_STATE_CONFLICT");

        const genRes = await request(app)
            .post(`/api/v1/courses/${courseId}/generations`)
            .set("Authorization", `Bearer ${owner.accessToken}`)
            .set("Idempotency-Key", randomUUID())
            .send({ learningGoal: "Cây nhị phân tìm kiếm", targetLevel: "intermediate", lessonCount: 2 });
        expect(genRes.status).toBe(202);
        await waitForPendingGenerationJobs();

        const draftMapping = await prisma.skillMappingVersion.findFirstOrThrow({
            where: { courseId, status: "draft" },
        });
        const skills = await prisma.skill.findMany({
            where: { courseId },
            orderBy: { skillKey: "asc" },
        });
        expect(skills).toHaveLength(2);

        // Inject cycle: KC-GEN-01 -> KC-GEN-02 AND KC-GEN-02 -> KC-GEN-01
        const backEdge = await prisma.skillPrerequisite.create({
            data: {
                mappingVersionId: draftMapping.id,
                skillId: skills[0].id,
                prerequisiteSkillId: skills[1].id,
            },
        });

        const cycleApprove = await request(app)
            .post(`/api/v1/courses/${courseId}/approve`)
            .set("Authorization", `Bearer ${owner.accessToken}`);
        expect(cycleApprove.status).toBe(422);
        expect(errorResponseSchema.parse(cycleApprove.body).error.code).toBe("INVALID_SKILL_GRAPH");

        // Remove cycle, then break primary KC rule on one QuestionVersion
        await prisma.skillPrerequisite.delete({ where: { id: backEdge.id } });
        const removedLink = await prisma.questionSkill.findFirstOrThrow({
            where: { mappingVersionId: draftMapping.id, isPrimary: true },
        });
        await prisma.questionSkill.update({
            where: { id: removedLink.id },
            data: { isPrimary: false },
        });

        const missingPrimaryApprove = await request(app)
            .post(`/api/v1/courses/${courseId}/approve`)
            .set("Authorization", `Bearer ${owner.accessToken}`);
        expect(missingPrimaryApprove.status).toBe(422);
        expect(errorResponseSchema.parse(missingPrimaryApprove.body).error.code).toBe("INCOMPLETE_QUESTION_MAPPING");

        // Restore primary KC flag -> outsider 404, owner 200 ready
        await prisma.questionSkill.update({
            where: { id: removedLink.id },
            data: { isPrimary: true },
        });

        const outsiderApprove = await request(app)
            .post(`/api/v1/courses/${courseId}/approve`)
            .set("Authorization", `Bearer ${outsider.accessToken}`);
        expect(outsiderApprove.status).toBe(404);
        expect(errorResponseSchema.parse(outsiderApprove.body).error.code).toBe("COURSE_NOT_FOUND");

        const okApprove = await request(app)
            .post(`/api/v1/courses/${courseId}/approve`)
            .set("Authorization", `Bearer ${owner.accessToken}`);
        expect(okApprove.status).toBe(200);
        const approved = courseApprovalResponseSchema.parse(okApprove.body).data;
        expect(approved.status).toBe("ready");
        expect(approved.approvedMappingVersionId).toBe(draftMapping.id);

        // Re-approving a ready course -> 409 COURSE_STATE_CONFLICT (immutability preserved)
        const secondApprove = await request(app)
            .post(`/api/v1/courses/${courseId}/approve`)
            .set("Authorization", `Bearer ${owner.accessToken}`);
        expect(secondApprove.status).toBe(409);
        expect(errorResponseSchema.parse(secondApprove.body).error.code).toBe("COURSE_STATE_CONFLICT");
    });

    it("End-to-end: generated and approved course works smoothly through COURSE-04/05, KC-01, QUIZ-01/02, LEARN-01, ADAPT-01", async () => {
        const owner = await createUser("gen-e2e-owner");
        const courseId = await createDraftCourseViaApi(owner.accessToken, "Thuật toán sắp xếp");

        const genRes = await request(app)
            .post(`/api/v1/courses/${courseId}/generations`)
            .set("Authorization", `Bearer ${owner.accessToken}`)
            .set("Idempotency-Key", randomUUID())
            .send({ learningGoal: "Hiểu thuật toán sắp xếp nhanh QuickSort", targetLevel: "beginner", lessonCount: 3 });
        expect(genRes.status).toBe(202);
        const { jobId } = generationAcceptedResponseSchema.parse(genRes.body).data;

        await waitForPendingGenerationJobs();

        const jobRes = await request(app)
            .get(`/api/v1/jobs/${jobId}`)
            .set("Authorization", `Bearer ${owner.accessToken}`);
        expect(jobRes.status).toBe(200);
        expect(generationJobResponseSchema.parse(jobRes.body).data.status).toBe("succeeded");

        // While awaiting_approval, LEARN-01 returns generated skills for CourseReview UI
        const reviewState = await request(app)
            .get(`/api/v1/courses/${courseId}/learner-state`)
            .set("Authorization", `Bearer ${owner.accessToken}`);
        expect(reviewState.status).toBe(200);
        expect(learnerStateResponseSchema.parse(reviewState.body).data.skills).toHaveLength(3);

        // Approve course via GEN-03
        const approveRes = await request(app)
            .post(`/api/v1/courses/${courseId}/approve`)
            .set("Authorization", `Bearer ${owner.accessToken}`);
        expect(approveRes.status).toBe(200);
        courseApprovalResponseSchema.parse(approveRes.body);

        // COURSE-04 + COURSE-05
        const lessonsRes = await request(app)
            .get(`/api/v1/courses/${courseId}/lessons`)
            .set("Authorization", `Bearer ${owner.accessToken}`);
        expect(lessonsRes.status).toBe(200);
        const lessons = lessonListResponseSchema.parse(lessonsRes.body).data;
        expect(lessons).toHaveLength(3);

        const lessonDetailRes = await request(app)
            .get(`/api/v1/lessons/${lessons[0].id}`)
            .set("Authorization", `Bearer ${owner.accessToken}`);
        expect(lessonDetailRes.status).toBe(200);
        lessonDetailResponseSchema.parse(lessonDetailRes.body);

        // KC-01
        const kcRes = await request(app)
            .get(`/api/v1/courses/${courseId}/skills`)
            .set("Authorization", `Bearer ${owner.accessToken}`);
        expect(kcRes.status).toBe(200);
        const graph = courseSkillGraphResponseSchema.parse(kcRes.body).data;
        expect(graph.skills).toHaveLength(3);
        expect(graph.prerequisites).toHaveLength(2);

        // QUIZ-01 (must never expose answerKey)
        const quizRes = await request(app)
            .get(`/api/v1/lessons/${lessons[0].id}/questions`)
            .set("Authorization", `Bearer ${owner.accessToken}`);
        expect(quizRes.status).toBe(200);
        const questions = questionListResponseSchema.parse(quizRes.body).data;
        expect(questions.length).toBeGreaterThanOrEqual(1);
        expect(JSON.stringify(quizRes.body)).not.toContain("answerKey");

        // QUIZ-02 -> LEARN-01 -> ADAPT-01
        const submitRes = await request(app)
            .post(`/api/v1/questions/${questions[0].id}/attempts`)
            .set("Authorization", `Bearer ${owner.accessToken}`)
            .set("Idempotency-Key", randomUUID())
            .send({
                questionVersionId: questions[0].questionVersionId,
                selectedOptionId: "option-a",
            });
        expect(submitRes.status).toBe(201);
        submitAttemptResponseSchema.parse(submitRes.body);

        const stateRes = await request(app)
            .get(`/api/v1/courses/${courseId}/learner-state`)
            .set("Authorization", `Bearer ${owner.accessToken}`);
        expect(stateRes.status).toBe(200);
        learnerStateResponseSchema.parse(stateRes.body);

        const nextRes = await request(app)
            .get(`/api/v1/courses/${courseId}/next-action`)
            .set("Authorization", `Bearer ${owner.accessToken}`);
        expect(nextRes.status).toBe(200);
        expect(nextActionResponseSchema.parse(nextRes.body).data).not.toBeNull();
    });

    it("processGenerationJob handles non-queued or missing job IDs safely", async () => {
        await expect(processGenerationJob(randomUUID())).resolves.toBeUndefined();
    });
});

