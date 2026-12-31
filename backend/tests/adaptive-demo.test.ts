import { randomUUID } from "node:crypto";
import {
    authLoginResponseSchema,
    courseSkillGraphResponseSchema,
    learnerStateResponseSchema,
    lessonDetailResponseSchema,
    lessonListResponseSchema,
    nextActionResponseSchema,
    questionListResponseSchema,
    submitAttemptResponseSchema,
} from "@sopiskill/shared";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { validateSkillDag } from "../src/algorithms/skill-dag.js";
import { app } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import {
    DEMO_ADAPTIVE_SCENARIOS,
    getFixedOrderNextLesson,
} from "../src/scripts/demo-scenarios.js";
import { DEMO_SEED_DATA, seedDemoData } from "../src/scripts/seed-demo.js";

const READY_COURSE_ID = DEMO_SEED_DATA.courses.linkedListReady.id;
const DEMO_STUDENT_ID = DEMO_SEED_DATA.users.student.id;

async function resetDemoStudentLearningHistory() {
    await prisma.$transaction([
        prisma.policyDecision.deleteMany({ where: { userId: DEMO_STUDENT_ID } }),
        prisma.learnerSkillState.deleteMany({ where: { userId: DEMO_STUDENT_ID } }),
        prisma.learnerMistake.deleteMany({ where: { userId: DEMO_STUDENT_ID } }),
        prisma.reviewCard.deleteMany({ where: { userId: DEMO_STUDENT_ID } }),
        prisma.learningEvent.deleteMany({ where: { userId: DEMO_STUDENT_ID } }),
        prisma.quizAttempt.deleteMany({ where: { userId: DEMO_STUDENT_ID } }),
        prisma.refreshSession.deleteMany({ where: { userId: DEMO_STUDENT_ID } }),
    ]);
}

async function loginDemoStudent(): Promise<string> {
    const res = await request(app).post("/api/v1/auth/login").send({
        email: DEMO_SEED_DATA.users.student.email,
        password: DEMO_SEED_DATA.password,
    });
    expect(res.status).toBe(200);
    return authLoginResponseSchema.parse(res.body).data.accessToken;
}

describe("W3-COURSE: Seed demo idempotent & xác nhận COURSE-04/05, KC-01, QUIZ-01", () => {
    beforeAll(async () => {
        await seedDemoData();
        await resetDemoStudentLearningHistory();
    });

    afterAll(async () => {
        await resetDemoStudentLearningHistory();
        await prisma.$disconnect();
    });

    it("chạy seedDemoData 2 lần liên tiếp không tạo trùng bản ghi và không gán sẵn mastery", async () => {
        await seedDemoData();
        await seedDemoData();

        const [
            lessonCount,
            skillCount,
            mappingCount,
            prereqCount,
            questionCount,
            versionCount,
            questionSkillCount,
            preseededStates,
            preseededDecisions,
        ] = await Promise.all([
            prisma.lesson.count({ where: { courseId: READY_COURSE_ID } }),
            prisma.skill.count({ where: { courseId: READY_COURSE_ID } }),
            prisma.skillMappingVersion.count({
                where: { courseId: READY_COURSE_ID, status: "approved" },
            }),
            prisma.skillPrerequisite.count({
                where: { mappingVersionId: DEMO_SEED_DATA.mappingVersion.id },
            }),
            prisma.question.count({
                where: { lesson: { courseId: READY_COURSE_ID }, status: "active" },
            }),
            prisma.questionVersion.count({
                where: { question: { lesson: { courseId: READY_COURSE_ID } } },
            }),
            prisma.questionSkill.count({
                where: { mappingVersionId: DEMO_SEED_DATA.mappingVersion.id, isPrimary: true },
            }),
            prisma.learnerSkillState.count({ where: { userId: DEMO_STUDENT_ID } }),
            prisma.policyDecision.count({ where: { userId: DEMO_STUDENT_ID } }),
        ]);

        expect(lessonCount).toBe(3);
        expect(skillCount).toBe(3);
        expect(mappingCount).toBe(1);
        expect(prereqCount).toBe(2);
        expect(questionCount).toBe(9);
        expect(versionCount).toBe(9);
        expect(questionSkillCount).toBe(9);
        // Không gán sẵn mastery hoặc policy decision trong seed
        expect(preseededStates).toBe(0);
        expect(preseededDecisions).toBe(0);
    });

    it("xác nhận khóa ready, thứ tự bài học 1->2->3, đồ thị KC có quan hệ tiên quyết và 3 câu hỏi/bài qua API", async () => {
        const token = await loginDemoStudent();

        // 1. COURSE-04: danh sách bài học đúng thứ tự position 1 -> 2 -> 3
        const lessonsRes = await request(app)
            .get(`/api/v1/courses/${READY_COURSE_ID}/lessons`)
            .set("Authorization", `Bearer ${token}`);
        expect(lessonsRes.status).toBe(200);
        const lessons = lessonListResponseSchema.parse(lessonsRes.body).data;
        expect(lessons.map((l) => ({ id: l.id, position: l.position }))).toEqual([
            { id: DEMO_SEED_DATA.lessons.nodeAndPointer.id, position: 1 },
            { id: DEMO_SEED_DATA.lessons.traversal.id, position: 2 },
            { id: DEMO_SEED_DATA.lessons.headInsertion.id, position: 3 },
        ]);

        // 2. COURSE-05 + QUIZ-01: mở từng bài và xác nhận mỗi bài có đúng 3 câu hỏi công khai
        for (const lesson of lessons) {
            const detailRes = await request(app)
                .get(`/api/v1/lessons/${lesson.id}`)
                .set("Authorization", `Bearer ${token}`);
            expect(detailRes.status).toBe(200);
            const detail = lessonDetailResponseSchema.parse(detailRes.body).data;
            expect(detail.content.length).toBeGreaterThan(20);

            const quizRes = await request(app)
                .get(`/api/v1/lessons/${lesson.id}/questions`)
                .set("Authorization", `Bearer ${token}`);
            expect(quizRes.status).toBe(200);
            const publicQuestions = questionListResponseSchema.parse(quizRes.body).data;
            expect(publicQuestions).toHaveLength(3);
            expect(JSON.stringify(quizRes.body)).not.toContain("answerKey");
            expect(JSON.stringify(quizRes.body)).not.toContain("explanation");
        }

        // 3. KC-01: xác nhận 3 kỹ năng và 2 cạnh tiên quyết KC-LL-01 -> KC-LL-02 -> KC-LL-03
        const graphRes = await request(app)
            .get(`/api/v1/courses/${READY_COURSE_ID}/skills`)
            .set("Authorization", `Bearer ${token}`);
        expect(graphRes.status).toBe(200);
        const graph = courseSkillGraphResponseSchema.parse(graphRes.body).data;
        expect(graph.mappingVersionId).toBe(DEMO_SEED_DATA.mappingVersion.id);
        expect(graph.skills.map((s) => s.skillKey)).toEqual([
            "KC-LL-01",
            "KC-LL-02",
            "KC-LL-03",
        ]);
        expect(graph.prerequisites).toEqual(
            expect.arrayContaining([
                {
                    skillId: DEMO_SEED_DATA.skills.traversal.id,
                    prerequisiteSkillId: DEMO_SEED_DATA.skills.nodePointer.id,
                },
                {
                    skillId: DEMO_SEED_DATA.skills.headInsertion.id,
                    prerequisiteSkillId: DEMO_SEED_DATA.skills.traversal.id,
                },
            ]),
        );
        expect(
            validateSkillDag(
                graph.skills.map((s) => s.id),
                graph.prerequisites,
            ),
        ).toEqual({ valid: true });
    });
});

describe("W3-COURSE: Kịch bản demo học thích ứng qua QUIZ-02 thật và đối chiếu thứ tự Lesson cố định", () => {
    let token: string;

    beforeAll(async () => {
        await seedDemoData();
        token = await loginDemoStudent();
    });

    beforeEach(async () => {
        await resetDemoStudentLearningHistory();
    });

    afterAll(async () => {
        await resetDemoStudentLearningHistory();
        await prisma.$disconnect();
    });

    for (const scenario of DEMO_ADAPTIVE_SCENARIOS) {
        it(`${scenario.id}: ${scenario.title}`, async () => {
            // Bước 1: Đọc danh sách bài học cố định qua COURSE-04
            const lessonsRes = await request(app)
                .get(`/api/v1/courses/${READY_COURSE_ID}/lessons`)
                .set("Authorization", `Bearer ${token}`);
            expect(lessonsRes.status).toBe(200);
            const orderedLessons = lessonListResponseSchema.parse(lessonsRes.body).data;

            // Bước 2: Đọc đồ thị tiên quyết qua KC-01
            const graphRes = await request(app)
                .get(`/api/v1/courses/${READY_COURSE_ID}/skills`)
                .set("Authorization", `Bearer ${token}`);
            expect(graphRes.status).toBe(200);
            const graph = courseSkillGraphResponseSchema.parse(graphRes.body).data;

            // Bước 3: Mở từng bài liên quan (COURSE-05) và xác nhận câu hỏi tồn tại trong QUIZ-01
            const touchedLessonIds = Array.from(
                new Set(scenario.attempts.map((a) => a.lessonId)),
            );
            const publicQuestionById = new Map<string, string>();
            for (const lessonId of touchedLessonIds) {
                const detailRes = await request(app)
                    .get(`/api/v1/lessons/${lessonId}`)
                    .set("Authorization", `Bearer ${token}`);
                expect(detailRes.status).toBe(200);
                lessonDetailResponseSchema.parse(detailRes.body);

                const quizRes = await request(app)
                    .get(`/api/v1/lessons/${lessonId}/questions`)
                    .set("Authorization", `Bearer ${token}`);
                expect(quizRes.status).toBe(200);
                const publicQuestions = questionListResponseSchema.parse(quizRes.body).data;
                for (const q of publicQuestions) {
                    publicQuestionById.set(q.id, q.questionVersionId);
                }
            }

            // Bước 4: Gửi từng lựa chọn đúng/sai qua QUIZ-02 thật (kèm kiểm tra retry idempotent ở lượt đầu)
            const submittedAttemptIds: string[] = [];
            for (const [index, attemptInput] of scenario.attempts.entries()) {
                expect(publicQuestionById.get(attemptInput.questionId)).toBe(
                    attemptInput.questionVersionId,
                );

                const idempotencyKey = randomUUID();
                const submitRes = await request(app)
                    .post(`/api/v1/questions/${attemptInput.questionId}/attempts`)
                    .set("Authorization", `Bearer ${token}`)
                    .set("Idempotency-Key", idempotencyKey)
                    .send({
                        questionVersionId: attemptInput.questionVersionId,
                        selectedOptionId: attemptInput.selectedOptionId,
                    });

                expect(submitRes.status).toBe(201);
                const parsed = submitAttemptResponseSchema.parse(submitRes.body).data;
                expect(parsed.isCorrect).toBe(attemptInput.expectedIsCorrect);
                expect(parsed.skill.id).toBe(attemptInput.skillId);
                expect(parsed.skill.skillKey).toBe(attemptInput.skillKey);
                submittedAttemptIds.push(parsed.attemptId);

                // Kiểm tra retry với cùng Idempotency-Key không sinh thêm LearningEvent
                if (index === 0) {
                    const retryRes = await request(app)
                        .post(`/api/v1/questions/${attemptInput.questionId}/attempts`)
                        .set("Authorization", `Bearer ${token}`)
                        .set("Idempotency-Key", idempotencyKey)
                        .send({
                            questionVersionId: attemptInput.questionVersionId,
                            selectedOptionId: attemptInput.selectedOptionId,
                        });
                    expect(retryRes.status).toBe(200);
                    expect(submitAttemptResponseSchema.parse(retryRes.body).data.attemptId).toBe(
                        parsed.attemptId,
                    );
                }
            }

            // Bước 5: Đối chiếu QuizAttempt và LearningEvent thật trong PostgreSQL
            const [attemptsInDb, eventsInDb] = await Promise.all([
                prisma.quizAttempt.findMany({
                    where: { userId: DEMO_STUDENT_ID },
                    orderBy: { submittedAt: "asc" },
                }),
                prisma.learningEvent.findMany({
                    where: { userId: DEMO_STUDENT_ID },
                    orderBy: { occurredAt: "asc" },
                }),
            ]);

            expect(attemptsInDb).toHaveLength(scenario.attempts.length);
            expect(eventsInDb).toHaveLength(scenario.attempts.length);
            expect(eventsInDb.map((e) => e.attemptId)).toEqual(submittedAttemptIds);

            for (const event of eventsInDb) {
                expect(event.mappingVersionId).toBe(graph.mappingVersionId);
                expect(event.hintsUsed).toBe(0);
            }

            // Tổng hợp bằng chứng theo từng KC và đối chiếu với kỳ vọng kịch bản
            for (const skill of graph.skills) {
                const skillEvents = eventsInDb.filter((e) => e.skillId === skill.id);
                const correctCount = skillEvents.filter((e) => e.isCorrect).length;
                const incorrectCount = skillEvents.filter((e) => !e.isCorrect).length;

                expect({
                    total: skillEvents.length,
                    correct: correctCount,
                    incorrect: incorrectCount,
                }).toEqual(scenario.expectedEvidenceBySkill[skill.id]);
            }

            const learnerResponse = await request(app)
                .get(`/api/v1/courses/${READY_COURSE_ID}/learner-state`)
                .auth(token, { type: "bearer" })
                .expect(200);
            const learner = learnerStateResponseSchema.parse(learnerResponse.body).data;
            expect(Object.fromEntries(learner.skills.map(({ skillId, status }) => [skillId, status])))
                .toEqual(scenario.expectedMasteryBySkill);

            const nextActionPath = `/api/v1/courses/${READY_COURSE_ID}/next-action`;
            const recommendation = await request(app).get(nextActionPath)
                .auth(token, { type: "bearer" }).expect(200);
            const { data: decision } = nextActionResponseSchema.parse(recommendation.body);
            expect(decision).toMatchObject({
                targetSkillId: scenario.expectedAdaptiveDecision.targetSkillId,
                policyVersion: "adaptive-memory-v1",
            });
            expect(scenario.expectedAdaptiveDecision.allowedActions).toContain(decision?.action);
            expect((decision?.message ?? "").trim()).not.toBe("");
            expect(decision?.action !== "next_lesson").toBe(scenario.expectedAdaptiveDecision.blocksNextLesson);

            const secondRead = await request(app).get(nextActionPath)
                .auth(token, { type: "bearer" }).expect(200);
            expect(secondRead.body).toEqual(recommendation.body);
            expect(await prisma.policyDecision.count({
                where: { userId: DEMO_STUDENT_ID, courseId: READY_COURSE_ID },
            })).toBe(submittedAttemptIds.length);

            // Bước 6: So sánh với baseline thứ tự Lesson cố định (position 1 -> 2 -> 3)
            const fixedNext = getFixedOrderNextLesson(
                orderedLessons,
                scenario.baselineComparison.currentLessonPosition,
            );
            expect(fixedNext?.position ?? null).toBe(
                scenario.baselineComparison.fixedOrderNextLessonPosition,
            );
            expect(fixedNext?.id ?? null).toBe(
                scenario.baselineComparison.fixedOrderNextLessonId,
            );

            // Xác nhận quan hệ tiên quyết khi kịch bản chặn bài tiếp theo
            if (scenario.id === "S4_PREREQUISITE_GATE_BLOCK") {
                const prereqEdge = graph.prerequisites.find(
                    (edge) =>
                        edge.skillId === DEMO_SEED_DATA.skills.traversal.id &&
                        edge.prerequisiteSkillId ===
                            scenario.expectedAdaptiveDecision.targetSkillId,
                );
                expect(prereqEdge).toBeDefined();
                expect(scenario.expectedAdaptiveDecision.blocksNextLesson).toBe(true);
                expect(scenario.baselineComparison.differsFromFixedOrder).toBe(true);
            }
        });
    }
});
