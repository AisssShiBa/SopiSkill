import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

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

import { retrieveSource } from "../src/services/source-retrieval.service.js";
import { app } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import { MockCourseGenerationAdapter, setGenerationAdapterForTests } from "../src/services/generation-adapter.js";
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
            prisma.learnerMistake.deleteMany({
                where: { questionVersion: { question: { lesson: { courseId: { in: courseIds } } } } },
            }),
            prisma.reviewCard.deleteMany({
                where: { questionVersion: { question: { lesson: { courseId: { in: courseIds } } } } },
            }),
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
            prisma.lessonCitation.deleteMany({ where: { lesson: { courseId: { in: courseIds } } } }),
            prisma.lesson.deleteMany({ where: { courseId: { in: courseIds } } }),
            prisma.skillPrerequisite.deleteMany({ where: { mappingVersion: { courseId: { in: courseIds } } } }),
            prisma.skillMappingVersion.deleteMany({ where: { courseId: { in: courseIds } } }),
            prisma.skill.deleteMany({ where: { courseId: { in: courseIds } } }),
            prisma.courseSource.deleteMany({ where: { courseId: { in: courseIds } } }),
            prisma.generationJob.deleteMany({ where: { courseId: { in: courseIds } } }),
            prisma.course.deleteMany({ where: { id: { in: courseIds } } }),
        ]);
        createdCourseIds.clear();
    }

    if (userIds.length > 0) {
        await prisma.$transaction([
            prisma.idempotencyKey.deleteMany({ where: { userId: { in: userIds } } }),
            prisma.sourceChunk.deleteMany({ where: { source: { ownerId: { in: userIds } } } }),
            prisma.source.deleteMany({ where: { ownerId: { in: userIds } } }),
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

    it("ranks the same six chapters with SQL and optional local E5", async () => {
        const owner = await createUser("rerank");
        const auth = `Bearer ${owner.accessToken}`;
        const chapters = [
            "Ngăn xếp lấy phần tử vào sau cùng ra trước theo LIFO.",
            "Hàng đợi xử lý phần tử theo thứ tự đến trước phục vụ trước.",
            "Tìm kiếm nhị phân liên tục chia đôi mảng đã sắp xếp.",
            "Danh sách liên kết có các nút chứa dữ liệu và con trỏ kế tiếp.",
            "Duyệt theo chiều rộng xét lần lượt từng mức của đồ thị.",
            "Đệ quy gọi lại chính hàm đang chạy cho tới điều kiện dừng.",
        ];
        const file = Buffer.from(chapters.map((text, i) => `Chương ${i + 1}: ${text}`).join("\n"));
        const upload = await request(app).post("/api/v1/sources/upload").set("Authorization", auth)
            .send({ title: "Ôn tập", sourceType: "txt", byteSize: file.length }).expect(201);
        const id = upload.body.data.sourceId;
        await request(app).put(`/api/v1/sources/${id}/content`).set("Authorization", auth)
            .set("Content-Type", "application/octet-stream").send(file).expect(200);
        await request(app).post(`/api/v1/sources/${id}/ingest`).set("Authorization", auth)
            .set("Idempotency-Key", randomUUID()).expect(202);
        const queries = ["Ngăn xếp", "Hàng đợi", "Tìm kiếm nhị phân", "Danh sách liên kết",
            "Duyệt theo chiều rộng", "Đệ quy", "Last in first out", "First in first out",
            "Binary search", "Linked list", "Breadth first traversal", "Recursive function"];
        try {
            for (const provider of process.env.TEST_E5 === "1" ? ["sql", "e5"] : ["sql"]) {
                vi.stubEnv("RAG_RERANKER", provider);
                const top = [];
                for (const q of queries) {
                    const hits = await retrieveSource(owner.id, id, [], q, true);
                    expect(hits).toHaveLength(5);
                    top.push(hits[0]!.anchor);
                }
                const correct = top.map((anchor, i) => anchor === `sec-${i % chapters.length + 1}`);
                if (process.env.TEST_E5 === "1") process.stdout.write(`${provider} ${correct.filter(Boolean).length}/12 ${top.join(",")}\n`);
                expect(correct.slice(0, 6)).toEqual(Array(6).fill(true));
                if (provider === "e5") expect(correct.slice(6).filter(Boolean).length).toBeGreaterThan(1);
                expect(await retrieveSource(owner.id, id, ["sec-2"], "LIFO", true))
                    .toEqual([{ anchor: "sec-2", content: "Chương 2: " + chapters[1] }]);
                expect(await retrieveSource(owner.id, id, [], "xyzunknown")).toEqual([]);
            }
        } finally {
            vi.unstubAllEnvs();
        }
    }, 30000);

    it("only passes the selected chapter to the course generator", async () => {
        setGenerationAdapterForTests(new MockCourseGenerationAdapter());
        const owner = await createUser("document-owner");
        const other = await createUser("unrelated");
        const course = await createDraftCourseViaApi(owner.accessToken);
        const otherCourse = await createDraftCourseViaApi(other.accessToken);
        const auth = `Bearer ${owner.accessToken}`;
        const file = Buffer.from("Chương 1: secretchapterone\nChương 2: linkedlistchaptertwo");
        const upload = await request(app).post("/api/v1/sources/upload").set("Authorization", auth)
            .send({ title: "Cấu trúc dữ liệu", sourceType: "txt", byteSize: file.length }).expect(201);
        const sourceId = upload.body.data.sourceId;
        await request(app).put(`/api/v1/sources/${sourceId}/content`).set("Authorization", auth)
            .set("Content-Type", "application/octet-stream").send(file).expect(200);
        await request(app).post(`/api/v1/sources/${sourceId}/ingest`).set("Authorization", auth)
            .set("Idempotency-Key", randomUUID()).expect(202);
        const otherAuth = `Bearer ${other.accessToken}`;
        const similar = Buffer.from("Chương 1: linkedlistchaptertwo privateother");
        const second = await request(app).post("/api/v1/sources/upload").set("Authorization", otherAuth)
            .send({ title: "Cấu trúc dữ liệu", sourceType: "txt", byteSize: similar.length }).expect(201);
        const secondId = second.body.data.sourceId;
        const put = (body: Buffer) => request(app).put(`/api/v1/sources/${secondId}/content`)
            .set("Authorization", otherAuth).set("Content-Type", "application/octet-stream").send(body);
        const retryKey = randomUUID();
        const ingest = () => request(app).post(`/api/v1/sources/${secondId}/ingest`)
            .set("Authorization", otherAuth).set("Idempotency-Key", retryKey);
        await put(Buffer.alloc(similar.length, 255)).expect(200);
        await ingest().expect(400);
        expect(await prisma.sourceChunk.count({ where: { sourceId: secondId } })).toBe(0);
        await put(similar).expect(200);
        await ingest().expect(202);
        expect(await retrieveSource(owner.id, secondId, [], "linkedlistchaptertwo")).toEqual([]);
        expect(await retrieveSource(other.id, sourceId, [], "linkedlistchaptertwo", true)).toEqual([]);
        expect(await retrieveSource(other.id, secondId, [], "linkedlistchaptertwo"))
            .toEqual([{ anchor: "sec-1", content: similar.toString() }]);
        const generate = (id: string, token: string, anchor: string, key: string) =>
            request(app).post(`/api/v1/courses/${id}/generations`).set("Authorization", `Bearer ${token}`)
                .set("Idempotency-Key", key).send({ learningGoal: "linkedlistchaptertwo", lessonCount: 1,
                    targetLevel: "beginner", sourceId, selectedSectionAnchors: [anchor] });
        await generate(otherCourse, other.accessToken, "sec-2", randomUUID()).expect(404);
        await generate(course, owner.accessToken, "sec-99", randomUUID()).expect(400);
        const key = randomUUID();
        await generate(course, owner.accessToken, "sec-2", key).expect(202);
        await waitForPendingGenerationJobs();
        await generate(course, owner.accessToken, "sec-1", key).expect(409);
        const lesson = await prisma.lesson.findFirstOrThrow({ where: { courseId: course } });
        expect(JSON.stringify(lesson.blocks)).toContain("[sec-2]");
        expect(JSON.stringify(lesson.blocks)).not.toContain("secretchapterone");
        expect(JSON.stringify(lesson.blocks)).not.toContain("privateother");
        const citation = await prisma.lessonCitation.findFirstOrThrow({ where: { lessonId: lesson.id } });
        expect(citation).toMatchObject({ sourceId, verified: true, quote: "Chương 2: linkedlistchaptertwo" });
        const approve = () => request(app).post(`/api/v1/courses/${course}/approve`).set("Authorization", auth);
        await prisma.lessonCitation.update({ where: { id: citation.id }, data: { quote: "unverified" } });
        const failure = await approve().expect(422);
        expect(failure.body.error.code).toBe("INVALID_CITATION");
        await prisma.lessonCitation.update({ where: { id: citation.id }, data: { quote: citation.quote } });
        await approve().expect(200);
        const detail = await request(app).get(`/api/v1/lessons/${lesson.id}`).set("Authorization", auth).expect(200);
        expect(detail.body.data.blocks.citations).toEqual([{
            sourceTitle: "Cấu trúc dữ liệu", verified: true, quote: citation.quote, pageNumber: null,
        }]);

        const badCourse = await createDraftCourseViaApi(owner.accessToken);
        const adapter = new MockCourseGenerationAdapter();
        setGenerationAdapterForTests({
            provider: "mock", modelName: "bad-citation",
            async generate(input) {
                const draft = await adapter.generate(input);
                draft.lessons[0].blocks!.sections[0].body = "[sec-1] Unselected chapter";
                return draft;
            },
        });
        const rejected = await generate(badCourse, owner.accessToken, "sec-2", randomUUID()).expect(202);
        await waitForPendingGenerationJobs();
        const job = await request(app).get(`/api/v1/jobs/${rejected.body.data.jobId}`).set("Authorization", auth).expect(200);
        expect(job.body.data).toMatchObject({ status: "failed", errorCode: "INVALID_CITATION" });
        expect(await prisma.lesson.count({ where: { courseId: badCourse } })).toBe(0);
        await request(app).delete(`/api/v1/courses/${course}`).set("Authorization", auth).expect(204);
        expect(await prisma.source.count({ where: { id: sourceId } })).toBe(1);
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

