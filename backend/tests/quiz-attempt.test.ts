import { randomUUID } from "node:crypto";
import {
    authLoginResponseSchema,
    errorResponseSchema,
    learnerStateResponseSchema,
    nextActionResponseSchema,
    questionListResponseSchema,
    submitAttemptResponseSchema,
} from "@sopiskill/shared";
import bcrypt from "bcryptjs";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { app } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import { cleanupTestFixtures, createTestUser } from "./fixtures/auth.fixture.js";

const fixturePassword = "QuizTestPassword123!";

function createQuizFixture(ownerId: string) {
    return prisma.$transaction(async (tx) => {
        const course = await tx.course.create({
            data: { ownerId, title: "Danh sách liên kết", status: "ready" },
        });
        const lesson = await tx.lesson.create({
            data: { courseId: course.id, title: "Hiểu Node", position: 1, content: "Bài học mẫu" },
        });
        const skill = await tx.skill.create({
            data: { courseId: course.id, skillKey: "kc-node", name: "Hiểu Node" },
        });
        const question = await tx.question.create({
            data: { lessonId: lesson.id, status: "active" },
        });
        const options = [{ id: "a", text: "Head" }, { id: "b", text: "Tail" }];
        const firstVersion = await tx.questionVersion.create({
            data: {
                questionId: question.id, versionNumber: 1, prompt: "Node chèn đầu trỏ tới đâu?",
                options, answerKey: "a", explanation: "Lời giải chỉ lưu nội bộ",
            },
        });
        const nextVersion = await tx.questionVersion.create({
            data: {
                questionId: question.id, versionNumber: 2, prompt: "Node chèn cuối đi sau node nào?",
                options, answerKey: "b",
            },
        });
        const activeMapping = await tx.skillMappingVersion.create({
            data: { courseId: course.id, versionNumber: 1, status: "approved", approvedAt: new Date() },
        });
        const nextMapping = await tx.skillMappingVersion.create({
            data: { courseId: course.id, versionNumber: 2, status: "draft" },
        });
        await tx.questionSkill.createMany({
            data: [
                { mappingVersionId: activeMapping.id, questionVersionId: firstVersion.id, skillId: skill.id, isPrimary: true },
                { mappingVersionId: nextMapping.id, questionVersionId: nextVersion.id, skillId: skill.id, isPrimary: true },
            ],
        });

        return { course, lesson, skill, question, firstVersion, nextVersion, activeMapping, nextMapping };
    });
}

describe("QUIZ-02 qua Express và PostgreSQL", () => {
    let owner: Awaited<ReturnType<typeof createTestUser>>;
    let outsider: Awaited<ReturnType<typeof createTestUser>>;
    let fixture: Awaited<ReturnType<typeof createQuizFixture>>;
    let learnerFixture: Awaited<ReturnType<typeof createQuizFixture>>;
    let legacyFixture: Awaited<ReturnType<typeof createQuizFixture>>;

    beforeAll(async () => {
        owner = await createTestUser("quiz-attempt-owner");
        outsider = await createTestUser("quiz-attempt-outsider");
        await prisma.user.update({
            where: { id: owner.id },
            data: { passwordHash: await bcrypt.hash(fixturePassword, 10) },
        });
        fixture = await createQuizFixture(owner.id);
        learnerFixture = await createQuizFixture(owner.id);
        legacyFixture = await createQuizFixture(owner.id);
    });

    afterAll(async () => {
        try {
            if (fixture) {
                const courseId = { in: [fixture, learnerFixture, legacyFixture].filter(Boolean).map(({ course }) => course.id) };
                await prisma.$transaction([
                    prisma.refreshSession.deleteMany({ where: { userId: owner.id } }),
                    prisma.learnerSkillState.deleteMany({ where: { userId: owner.id } }),
                    prisma.policyDecision.deleteMany({ where: { userId: owner.id } }),
                    prisma.learnerMistake.deleteMany({ where: { userId: owner.id } }),
                    prisma.reviewCard.deleteMany({ where: { userId: owner.id } }),
                    prisma.learningEvent.deleteMany({ where: { userId: owner.id } }),
                    prisma.quizAttempt.deleteMany({ where: { userId: owner.id } }),
                    prisma.questionSkill.deleteMany({ where: { mappingVersion: { courseId } } }),
                    prisma.skillPrerequisite.deleteMany({ where: { mappingVersion: { courseId } } }),
                    prisma.questionVersion.deleteMany({ where: { question: { lesson: { courseId } } } }),
                    prisma.question.deleteMany({ where: { lesson: { courseId } } }),
                    prisma.skillMappingVersion.deleteMany({ where: { courseId } }),
                    prisma.skill.deleteMany({ where: { courseId } }),
                ]);
            }
            await cleanupTestFixtures();
        } finally {
            await prisma.$disconnect();
        }
    });

    function submit(
        key: string,
        options: { token?: string; questionId?: string; questionVersionId?: string; selectedOptionId?: string } = {},
        target = fixture,
    ) {
        return request(app)
            .post(`/api/v1/questions/${options.questionId ?? target.question.id}/attempts`)
            .auth(options.token ?? owner.accessToken, { type: "bearer" })
            .set("Idempotency-Key", key)
            .send({
                questionVersionId: options.questionVersionId ?? target.firstVersion.id,
                selectedOptionId: options.selectedOptionId ?? "a",
            });
    }

    function getAttempt(key: string) {
        return prisma.quizAttempt.findUnique({
            where: { userId_idempotencyKey: { userId: owner.id, idempotencyKey: key } },
            include: { learningEvent: true },
        });
    }

    async function expectError(
        response: PromiseLike<{ status: number; body: unknown }>,
        status: number,
        code: string,
    ) {
        const result = await response;
        expect(result.status).toBe(status);
        expect(errorResponseSchema.parse(result.body).error.code).toBe(code);
    }

    it("đăng nhập, mở câu từ QUIZ-01 rồi nộp và ghi bằng chứng đúng phiên bản", async () => {
        const login = await request(app).post("/api/v1/auth/login")
            .send({ email: owner.email, password: fixturePassword }).expect(200);
        const token = authLoginResponseSchema.parse(login.body).data.accessToken;
        const shown = await request(app).get(`/api/v1/lessons/${fixture.lesson.id}/questions`)
            .auth(token, { type: "bearer" }).expect(200);
        const [question] = questionListResponseSchema.parse(shown.body).data;
        const publicJson = JSON.stringify(shown.body);
        for (const forbidden of ["answerKey", "correctOptionId", "isCorrect", "explanation"]) {
            expect(publicJson).not.toContain(forbidden);
        }

        const key = randomUUID();
        const response = await submit(key, {
            token,
            questionId: question.id,
            questionVersionId: question.questionVersionId,
            selectedOptionId: "b",
        }).expect(201);
        const { data } = submitAttemptResponseSchema.parse(response.body);
        expect(data).toMatchObject({
            questionId: fixture.question.id,
            questionVersionId: fixture.firstVersion.id,
            isCorrect: false,
            correctOptionId: "a",
            explanation: "Lời giải chỉ lưu nội bộ",
            masteryStatus: "insufficient_data",
            skill: { id: fixture.skill.id },
        });

        const evidence = {
            userId: owner.id,
            questionVersionId: fixture.firstVersion.id,
            mappingVersionId: fixture.activeMapping.id,
            isCorrect: false,
            hintsUsed: 0,
        };
        expect(await getAttempt(key)).toMatchObject({
            ...evidence,
            id: data.attemptId,
            selectedOptionId: "b",
            learningEvent: { ...evidence, attemptId: data.attemptId, skillId: fixture.skill.id },
        });
        expect(await getSkillState(fixture.skill.id)).toMatchObject({ status: "insufficient_data" });
    });

    it("retry trả kết quả cũ và đổi đáp án cùng key trả 409", async () => {
        const key = randomUUID();
        const first = await submit(key).expect(201);
        const firstResult = submitAttemptResponseSchema.parse(first.body).data;
        expect(firstResult.isCorrect).toBe(true);
        expect(firstResult.correctOptionId).toBe("a");
        expect(firstResult.explanation).toBe("Lời giải chỉ lưu nội bộ");
        const retry = await submit(key).expect(200);
        expect(retry.body).toEqual(first.body);
        const uppercaseRetry = await submit(key.toUpperCase(), {
            questionId: fixture.question.id.toUpperCase(),
            questionVersionId: fixture.firstVersion.id.toUpperCase(),
        }).expect(200);
        expect(uppercaseRetry.body).toEqual(first.body);
        await expectError(submit(key, { selectedOptionId: "b" }), 409, "IDEMPOTENCY_CONFLICT");
        expect(await getAttempt(key)).toMatchObject({ selectedOptionId: "a" });
    });

    it("ba request đồng thời chỉ tạo một Attempt và một LearningEvent", async () => {
        const key = randomUUID();
        const responses = await Promise.all([submit(key), submit(key), submit(key)]);
        expect(responses.map(({ status }) => status).sort()).toEqual([200, 200, 201]);
        for (const response of responses) {
            expect(response.body).toEqual(responses[0].body);
        }

        expect(await prisma.quizAttempt.count({ where: { userId: owner.id, idempotencyKey: key } })).toBe(1);
        expect(await prisma.learningEvent.count({
            where: { attempt: { userId: owner.id, idempotencyKey: key } },
        })).toBe(1);
    });

    it("hai đáp án khác nhau gửi đồng thời cùng key không ghi đè kết quả", async () => {
        const key = randomUUID();
        const [first, second] = await Promise.all([
            submit(key, { selectedOptionId: "a" }),
            submit(key, { selectedOptionId: "b" }),
        ]);
        expect([first.status, second.status].sort()).toEqual([201, 409]);
        const conflict = first.status === 409 ? first : second;
        expect(errorResponseSchema.parse(conflict.body).error.code).toBe("IDEMPOTENCY_CONFLICT");
        expect(await getAttempt(key)).toMatchObject({
            selectedOptionId: first.status === 201 ? "a" : "b",
        });
    });

    it("kiểm tra đăng nhập, UUID, key và dữ liệu client", async () => {
        const path = `/api/v1/questions/${fixture.question.id}/attempts`;
        await expectError(request(app).post(path).send({}), 401, "UNAUTHORIZED");
        await expectError(submit(randomUUID(), { questionId: "invalid" }), 400, "INVALID_INPUT");
        await expectError(submit("invalid"), 400, "INVALID_INPUT");
        await expectError(submit(randomUUID(), { questionVersionId: "invalid" }), 400, "INVALID_INPUT");
        await expectError(
            request(app).post(path).auth(owner.accessToken, { type: "bearer" })
                .set("Idempotency-Key", randomUUID())
                .send({ questionVersionId: fixture.firstVersion.id, selectedOptionId: "a", isCorrect: true }),
            400,
            "INVALID_INPUT",
        );
    });

    it("từ chối tài khoản khác, bản của câu khác và lựa chọn ngoài đề", async () => {
        const key = randomUUID();
        await expectError(submit(key, { token: outsider.accessToken }), 404, "QUESTION_NOT_FOUND");
        await expectError(submit(key, { questionId: randomUUID() }), 404, "QUESTION_NOT_FOUND");
        await expectError(submit(key, { selectedOptionId: "invalid" }), 422, "OPTION_NOT_IN_QUESTION");
        expect(await prisma.quizAttempt.count({ where: { idempotencyKey: key } })).toBe(0);
    });

    it("chỉ nhận lượt nộp khi Course ready và có mapping đã duyệt", async () => {
        const key = randomUUID();
        try {
            await prisma.course.update({
                where: { id: fixture.course.id },
                data: { status: "draft" },
            });
            await expectError(submit(key), 409, "COURSE_NOT_READY");

            await prisma.$transaction([
                prisma.course.update({ where: { id: fixture.course.id }, data: { status: "ready" } }),
                prisma.skillMappingVersion.update({
                    where: { id: fixture.activeMapping.id },
                    data: { status: "retired" },
                }),
            ]);
            await expectError(submit(key), 409, "MAPPING_NOT_APPROVED");
            expect(await getAttempt(key)).toBeNull();
        } finally {
            await prisma.$transaction([
                prisma.course.update({ where: { id: fixture.course.id }, data: { status: "ready" } }),
                prisma.skillMappingVersion.update({
                    where: { id: fixture.activeMapping.id },
                    data: { status: "approved" },
                }),
            ]);
        }
    });

    it("mapping đổi thì trả kết quả retry cũ, yêu cầu mới dùng đúng bản đã duyệt", async () => {
        const key = randomUUID();
        const first = await submit(key).expect(201);
        await prisma.skillMappingVersion.update({
            where: { id: fixture.nextMapping.id },
            data: { status: "approved", approvedAt: new Date() },
        });

        try {
            await expectError(submit(randomUUID()), 409, "QUESTION_VERSION_OUTDATED");
            const replay = await submit(key).expect(200);
            expect(replay.body).toEqual(first.body);
            expect(await getAttempt(key)).toMatchObject({ mappingVersionId: fixture.activeMapping.id });

            const nextKey = randomUUID();
            const next = await submit(nextKey, {
                questionVersionId: fixture.nextVersion.id, selectedOptionId: "b",
            }).expect(201);
            expect(submitAttemptResponseSchema.parse(next.body).data.isCorrect).toBe(true);
            expect(await getAttempt(nextKey)).toMatchObject({ mappingVersionId: fixture.nextMapping.id });
        } finally {
            await prisma.skillMappingVersion.update({
                where: { id: fixture.nextMapping.id },
                data: { status: "draft", approvedAt: null },
            });
        }
    });

    it("lỗi ghi LearningEvent hoàn tác Attempt và cho phép gửi lại cùng key", async () => {
        const key = randomUUID();
        const count = await prisma.learningEvent.count({ where: { userId: owner.id } });
        // Ràng buộc test chỉ chặn event mới của UUID fixture do PostgreSQL tạo.
        const constraint = `quiz02_test_${owner.id.replaceAll("-", "")}`;
        await prisma.$executeRawUnsafe(
            `ALTER TABLE learning_events ADD CONSTRAINT "${constraint}" CHECK (user_id <> '${owner.id}'::uuid) NOT VALID`,
        );

        try {
            await expectError(submit(key), 500, "INTERNAL_ERROR");
            expect(await getAttempt(key)).toBeNull();
            expect(await prisma.learningEvent.count({ where: { userId: owner.id } })).toBe(count);
        } finally {
            await prisma.$executeRawUnsafe(`ALTER TABLE learning_events DROP CONSTRAINT "${constraint}"`);
        }

        await submit(key).expect(201);
        expect(await getAttempt(key)).toMatchObject({ learningEvent: { skillId: fixture.skill.id } });
    });

    function getSkillState(skillId: string) {
        return prisma.learnerSkillState.findUnique({
            where: { userId_skillId: { userId: owner.id, skillId } },
        });
    }

    function readLearnerState(courseId: string, token?: string) {
        const call = request(app).get(`/api/v1/courses/${courseId}/learner-state`);
        return token ? call.auth(token, { type: "bearer" }) : call;
    }

    function readNextAction(courseId: string, token?: string) {
        const call = request(app).get(`/api/v1/courses/${courseId}/next-action`);
        return token ? call.auth(token, { type: "bearer" }) : call;
    }

    function countDecisions(courseId: string) {
        return prisma.policyDecision.count({ where: { userId: owner.id, courseId } });
    }

    it("LEARN-01 giữ GET chỉ đọc và ẩn trạng thái khóa của tài khoản khác", async () => {
        const { course, skill } = learnerFixture;
        const first = await readLearnerState(course.id, owner.accessToken).expect(200);
        const { data } = learnerStateResponseSchema.parse(first.body);
        expect(data).toMatchObject({
            courseId: course.id,
            modelType: "rule_based",
            modelVersion: "rule-v1",
            skills: [{ skillId: skill.id, status: "insufficient_data", updatedAt: course.createdAt.toISOString() }],
        });
        const second = await readLearnerState(course.id, owner.accessToken).expect(200);
        expect(second.body).toEqual(first.body);
        expect(await getSkillState(skill.id)).toBeNull();
        await expectError(readLearnerState(course.id), 401, "UNAUTHORIZED");
        await expectError(readLearnerState("invalid", owner.accessToken), 400, "INVALID_INPUT");
        await expectError(readLearnerState(course.id, outsider.accessToken), 404, "COURSE_NOT_FOUND");
    });

    it("LEARN-01 tính dữ liệu trước tuần 3 từ lịch sử mà không ghi khi GET", async () => {
        const { course, skill, firstVersion, activeMapping } = legacyFixture;
        const occurredAt = new Date("2026-11-28T02:00:00.000Z");
        const evidence = {
            userId: owner.id,
            questionVersionId: firstVersion.id,
            mappingVersionId: activeMapping.id,
            isCorrect: true,
            hintsUsed: 0,
        };

        for (let i = 0; i < 3; i++) {
            await prisma.quizAttempt.create({
                data: {
                    ...evidence,
                    selectedOptionId: "a",
                    idempotencyKey: randomUUID(),
                    learningEvent: { create: { ...evidence, skillId: skill.id, occurredAt } },
                },
            });
        }

        const response = await readLearnerState(course.id, owner.accessToken).expect(200);
        expect(learnerStateResponseSchema.parse(response.body).data.skills).toMatchObject([
            { skillId: skill.id, status: "proficient", updatedAt: occurredAt.toISOString() },
        ]);
        expect(await getSkillState(skill.id)).toBeNull();
    });

    it("LEARN-01 xử lý các lượt mới đồng thời và giữ nguyên trạng thái khi retry", async () => {
        const { course, skill } = learnerFixture;
        const traversal = await prisma.skill.create({
            data: { courseId: course.id, skillKey: "kc-traversal", name: "Duyệt danh sách" },
        });
        await prisma.skillPrerequisite.create({
            data: {
                mappingVersionId: learnerFixture.activeMapping.id,
                skillId: traversal.id,
                prerequisiteSkillId: skill.id,
            },
        });

        const keys = [randomUUID(), randomUUID(), randomUUID()];
        const initial = await Promise.all(keys.map((key) => submit(key, {}, learnerFixture).expect(201)));

        expect(await getSkillState(skill.id)).toMatchObject({ status: "proficient", modelVersion: "rule-v1" });
        const nextLesson = await readNextAction(course.id, owner.accessToken).expect(200);
        expect(nextActionResponseSchema.parse(nextLesson.body).data).toMatchObject({
            action: "next_lesson", targetSkillId: traversal.id, reasonCode: "PREREQUISITES_MASTERED",
        });
        await submit(randomUUID(), { selectedOptionId: "b" }, learnerFixture).expect(201);
        expect(await getSkillState(skill.id)).toMatchObject({ status: "learning" });
        const practice = await readNextAction(course.id, owner.accessToken).expect(200);
        expect(nextActionResponseSchema.parse(practice.body).data)
            .toMatchObject({ action: "review_skill", reasonCode: "OPEN_MISTAKE_DUE", targetSkillId: skill.id });
        await submit(randomUUID(), { selectedOptionId: "b" }, learnerFixture).expect(201);
        const saved = await getSkillState(skill.id);
        expect(saved).toMatchObject({ status: "needs_review" });
        const firstRead = await readNextAction(course.id, owner.accessToken).expect(200);
        expect(nextActionResponseSchema.parse(firstRead.body).data).toMatchObject({
            action: "review_skill", targetSkillId: skill.id, reasonCode: "OPEN_MISTAKE_DUE", policyVersion: "adaptive-memory-v1",
        });

        const duplicate = await submit(keys[0], {}, learnerFixture).expect(200);
        expect(duplicate.body).toEqual(initial[0].body);
        expect(await getSkillState(skill.id)).toEqual(saved);
        expect(await prisma.learningEvent.count({ where: { userId: owner.id, skillId: skill.id } })).toBe(5);
        const secondRead = await readNextAction(course.id, owner.accessToken).expect(200);
        expect(secondRead.body).toEqual(firstRead.body);
        expect(await countDecisions(course.id)).toBe(5);

        const response = await readLearnerState(course.id, owner.accessToken).expect(200);
        expect(learnerStateResponseSchema.parse(response.body).data.skills).toMatchObject([
            { skillId: skill.id, status: "needs_review" },
            { skillId: traversal.id, status: "insufficient_data" },
        ]);
    });

    it("ADAPT-01 trả null, kiểm tra quyền và chỉ đọc khi không có gợi ý", async () => {
        const { course } = legacyFixture;
        const response = await readNextAction(course.id, owner.accessToken).expect(200);
        expect(nextActionResponseSchema.parse(response.body)).toEqual({ data: null });
        await expectError(readNextAction(course.id), 401, "UNAUTHORIZED");
        await expectError(readNextAction("invalid", owner.accessToken), 400, "INVALID_INPUT");
        await expectError(readNextAction(course.id, outsider.accessToken), 404, "COURSE_NOT_FOUND");
        await expectError(readNextAction(learnerFixture.course.id, outsider.accessToken), 404, "COURSE_NOT_FOUND");
        expect(await countDecisions(course.id)).toBe(0);
    });

    it("lỗi lưu gợi ý hoàn tác lượt nộp, event và trạng thái", async () => {
        const { course, skill } = learnerFixture;
        const key = randomUUID();
        const saved = await getSkillState(skill.id);
        const count = await countDecisions(course.id);
        // Ràng buộc test chỉ chặn quyết định mới của Course fixture.
        const constraint = `adapt01_test_${course.id.replaceAll("-", "")}`;
        await prisma.$executeRawUnsafe(
            `ALTER TABLE policy_decisions ADD CONSTRAINT "${constraint}" CHECK (course_id <> '${course.id}'::uuid) NOT VALID`,
        );
        try {
            await expectError(submit(key, {}, learnerFixture), 500, "INTERNAL_ERROR");
            expect(await getAttempt(key)).toBeNull();
            expect(await getSkillState(skill.id)).toEqual(saved);
            expect(await countDecisions(course.id)).toBe(count);
        } finally {
            await prisma.$executeRawUnsafe(`ALTER TABLE policy_decisions DROP CONSTRAINT "${constraint}"`);
        }
        await submit(key, {}, learnerFixture).expect(201);
        expect(await countDecisions(course.id)).toBe(count + 1);
    });
});
