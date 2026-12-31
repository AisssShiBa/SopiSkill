import { randomUUID } from "node:crypto";
import {
    authLoginResponseSchema,
    errorResponseSchema,
    learnerStateResponseSchema,
    nextActionResponseSchema,
    submitAttemptResponseSchema,
} from "@sopiskill/shared";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { app } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import {
    DEMO_ADAPTIVE_SCENARIOS,
    type DemoAttemptInput,
    getFixedOrderNextLesson,
} from "../src/scripts/demo-scenarios.js";
import { DEMO_SEED_DATA, seedDemoData } from "../src/scripts/seed-demo.js";

const COURSE_ID = DEMO_SEED_DATA.courses.linkedListReady.id;
const STUDENT_ID = DEMO_SEED_DATA.users.student.id;
const { skills, questions } = DEMO_SEED_DATA;

const EXPECTED_REASON_CODE_BY_SCENARIO: Record<
    (typeof DEMO_ADAPTIVE_SCENARIOS)[number]["id"],
    string
> = {
    S1_INSUFFICIENT_DATA: "SKILL_EVIDENCE_NEEDED",
    S2_PROFICIENT_ADVANCE: "PREREQUISITES_MASTERED",
    S3_NEEDS_REVIEW: "OPEN_MISTAKE_DUE",
    S4_PREREQUISITE_GATE_BLOCK: "OPEN_MISTAKE_DUE",
};

async function resetDemoHistory(): Promise<void> {
    await prisma.$transaction([
        prisma.policyDecision.deleteMany({ where: { userId: STUDENT_ID } }),
        prisma.learnerSkillState.deleteMany({ where: { userId: STUDENT_ID } }),
        prisma.learnerMistake.deleteMany({ where: { userId: STUDENT_ID } }),
        prisma.reviewCard.deleteMany({ where: { userId: STUDENT_ID } }),
        prisma.learningEvent.deleteMany({ where: { userId: STUDENT_ID } }),
        prisma.quizAttempt.deleteMany({ where: { userId: STUDENT_ID } }),
        prisma.refreshSession.deleteMany({ where: { userId: STUDENT_ID } }),
    ]);
}

async function loginStudent(): Promise<string> {
    const res = await request(app).post("/api/v1/auth/login").send({
        email: DEMO_SEED_DATA.users.student.email,
        password: DEMO_SEED_DATA.password,
    });
    expect(res.status).toBe(200);
    return authLoginResponseSchema.parse(res.body).data.accessToken;
}

function submitDemoQuestion(
    token: string,
    q: (typeof questions)[keyof typeof questions],
    chooseCorrect: boolean,
    idempotencyKey = randomUUID(),
) {
    return request(app)
        .post(`/api/v1/questions/${q.id}/attempts`)
        .auth(token, { type: "bearer" })
        .set("Idempotency-Key", idempotencyKey)
        .send({
            questionVersionId: q.versionId,
            selectedOptionId: chooseCorrect ? q.answerKey : q.wrongOptionId,
        });
}

async function submitAttemptInput(token: string, attempt: DemoAttemptInput) {
    const res = await request(app)
        .post(`/api/v1/questions/${attempt.questionId}/attempts`)
        .auth(token, { type: "bearer" })
        .set("Idempotency-Key", randomUUID())
        .send({
            questionVersionId: attempt.questionVersionId,
            selectedOptionId: attempt.selectedOptionId,
        });
    expect(res.status).toBe(201);
    return submitAttemptResponseSchema.parse(res.body).data;
}

async function getDbCounts() {
    const [attempts, events, skillStates, policyDecisions] = await Promise.all([
        prisma.quizAttempt.count({ where: { userId: STUDENT_ID } }),
        prisma.learningEvent.count({ where: { userId: STUDENT_ID } }),
        prisma.learnerSkillState.count({ where: { userId: STUDENT_ID } }),
        prisma.policyDecision.count({ where: { userId: STUDENT_ID, courseId: COURSE_ID } }),
    ]);
    return { attempts, events, skillStates, policyDecisions };
}

describe("W4-ADAPT: Kiểm chứng toàn luồng Quiz → Mastery → Adaptive Policy", () => {
    let token: string;

    beforeAll(async () => {
        await seedDemoData();
        token = await loginStudent();
    });

    beforeEach(async () => {
        await resetDemoHistory();
    });

    afterAll(async () => {
        await resetDemoHistory();
        await prisma.$disconnect();
    });

    it("đối chiếu đầy đủ trạng thái kỹ năng, action, reasonCode và baseline cho cả 4 kịch bản W3", async () => {
        const lessonsRes = await request(app)
            .get(`/api/v1/courses/${COURSE_ID}/lessons`)
            .auth(token, { type: "bearer" })
            .expect(200);
        const lessons = lessonsRes.body.data as Array<{ id: string; position: number }>;

        for (const scenario of DEMO_ADAPTIVE_SCENARIOS) {
            await resetDemoHistory();

            for (const attempt of scenario.attempts) {
                const submitted = await submitAttemptInput(token, attempt);
                expect(submitted.isCorrect).toBe(attempt.expectedIsCorrect);
            }

            const counts = await getDbCounts();
            expect(counts.attempts).toBe(scenario.attempts.length);
            expect(counts.events).toBe(scenario.attempts.length);
            expect(counts.policyDecisions).toBe(scenario.attempts.length);

            const stateRes = await request(app)
                .get(`/api/v1/courses/${COURSE_ID}/learner-state`)
                .auth(token, { type: "bearer" })
                .expect(200);
            const state = learnerStateResponseSchema.parse(stateRes.body).data;
            expect(Object.fromEntries(state.skills.map((s) => [s.skillId, s.status]))).toEqual(
                scenario.expectedMasteryBySkill,
            );

            const nextRes = await request(app)
                .get(`/api/v1/courses/${COURSE_ID}/next-action`)
                .auth(token, { type: "bearer" })
                .expect(200);
            const decision = nextActionResponseSchema.parse(nextRes.body).data;
            expect(decision).not.toBeNull();
            expect(decision?.targetSkillId).toBe(scenario.expectedAdaptiveDecision.targetSkillId);
            expect(scenario.expectedAdaptiveDecision.allowedActions).toContain(decision?.action);
            expect(decision?.reasonCode).toBe(EXPECTED_REASON_CODE_BY_SCENARIO[scenario.id]);
            expect(decision?.policyVersion).toBe("adaptive-memory-v1");
            expect((decision?.message ?? "").trim().length).toBeGreaterThan(0);

            const fixedNext = getFixedOrderNextLesson(
                lessons,
                scenario.baselineComparison.currentLessonPosition,
            );
            expect(fixedNext?.position ?? null).toBe(
                scenario.baselineComparison.fixedOrderNextLessonPosition,
            );
        }
    });

    it("mỗi lượt nộp hợp lệ chỉ tạo 1 bộ dữ liệu học; retry giữ nguyên và đổi đáp án cùng key trả 409", async () => {
        const key = randomUUID();
        const q = questions.nodeQuestion;

        const first = await submitDemoQuestion(token, q, true, key);
        expect(first.status).toBe(201);
        const firstBody = submitAttemptResponseSchema.parse(first.body);
        expect(firstBody.data.isCorrect).toBe(true);

        const afterFirst = await getDbCounts();
        expect(afterFirst).toEqual({
            attempts: 1,
            events: 1,
            skillStates: 1,
            policyDecisions: 1,
        });

        // Gửi lại cùng đáp án và cùng Idempotency-Key -> trả 200 kết quả cũ, không thêm bản ghi
        const replay = await submitDemoQuestion(token, q, true, key);
        expect(replay.status).toBe(200);
        expect(replay.body).toEqual(first.body);
        expect(await getDbCounts()).toEqual(afterFirst);

        // Đổi đáp án nhưng giữ nguyên Idempotency-Key -> trả 409 IDEMPOTENCY_CONFLICT, không thêm/sửa bản ghi
        const conflict = await submitDemoQuestion(token, q, false, key);
        expect(conflict.status).toBe(409);
        expect(errorResponseSchema.parse(conflict.body).error.code).toBe("IDEMPOTENCY_CONFLICT");
        expect(await getDbCounts()).toEqual(afterFirst);
    });

    it("tôn trọng tiên quyết gián tiếp (Node -> Duyệt -> Chèn) qua API thật và hai GET lặp không ghi dữ liệu", async () => {
        // 1. Vững Duyệt danh sách (KC-LL-02: 3/3 đúng) nhưng chưa vững Hiểu Node (KC-LL-01: insufficient_data)
        await submitDemoQuestion(token, questions.traversalQuestion, true).expect(201);
        await submitDemoQuestion(token, questions.traversalStepQuestion, true).expect(201);
        await submitDemoQuestion(token, questions.traversalComplexityQuestion, true).expect(201);

        const stateBeforeNode = learnerStateResponseSchema.parse(
            (await request(app).get(`/api/v1/courses/${COURSE_ID}/learner-state`).auth(token, { type: "bearer" }).expect(200)).body,
        ).data;
        expect(Object.fromEntries(stateBeforeNode.skills.map((s) => [s.skillKey, s.status]))).toEqual({
            "KC-LL-01": "insufficient_data",
            "KC-LL-02": "proficient",
            "KC-LL-03": "insufficient_data",
        });

        // Hệ thống phải gợi ý quay lại Hiểu Node (KC-LL-01), không được nhảy sang Chèn phần tử (KC-LL-03)
        const actionBeforeNode = nextActionResponseSchema.parse(
            (await request(app).get(`/api/v1/courses/${COURSE_ID}/next-action`).auth(token, { type: "bearer" }).expect(200)).body,
        ).data;
        expect(actionBeforeNode).toMatchObject({
            action: "mini_pretest",
            targetSkillId: skills.nodePointer.id,
            reasonCode: "SKILL_EVIDENCE_NEEDED",
            policyVersion: "adaptive-memory-v1",
        });

        // 2. Hoàn thành 3/3 câu đúng ở Hiểu Node (KC-LL-01) -> cả A và B đều proficient -> mở khóa Chèn phần tử (KC-LL-03)
        await submitDemoQuestion(token, questions.nodeQuestion, true).expect(201);
        await submitDemoQuestion(token, questions.nodeNullTailQuestion, true).expect(201);
        await submitDemoQuestion(token, questions.nodeHeadEmptyQuestion, true).expect(201);

        const countsBeforeReads = await getDbCounts();
        expect(countsBeforeReads).toEqual({
            attempts: 6,
            events: 6,
            skillStates: 2,
            policyDecisions: 6,
        });

        // Gọi lặp lại 3 lần cả learner-state và next-action -> kết quả ổn định và không ghi thêm dữ liệu
        const stateReads = [];
        const actionReads = [];
        for (let i = 0; i < 3; i++) {
            const sRes = await request(app)
                .get(`/api/v1/courses/${COURSE_ID}/learner-state`)
                .auth(token, { type: "bearer" })
                .expect(200);
            const aRes = await request(app)
                .get(`/api/v1/courses/${COURSE_ID}/next-action`)
                .auth(token, { type: "bearer" })
                .expect(200);
            stateReads.push(sRes.body);
            actionReads.push(aRes.body);
        }

        expect(learnerStateResponseSchema.parse(stateReads[0]).data.skills.map((s) => ({
            skillKey: s.skillKey,
            status: s.status,
        }))).toEqual([
            { skillKey: "KC-LL-01", status: "proficient" },
            { skillKey: "KC-LL-02", status: "proficient" },
            { skillKey: "KC-LL-03", status: "insufficient_data" },
        ]);
        expect(nextActionResponseSchema.parse(actionReads[0]).data).toMatchObject({
            action: "next_lesson",
            targetSkillId: skills.headInsertion.id,
            reasonCode: "PREREQUISITES_MASTERED",
            policyVersion: "adaptive-memory-v1",
        });
        expect(stateReads[1]).toEqual(stateReads[0]);
        expect(stateReads[2]).toEqual(stateReads[0]);
        expect(actionReads[1]).toEqual(actionReads[0]);
        expect(actionReads[2]).toEqual(actionReads[0]);
        expect(await getDbCounts()).toEqual(countsBeforeReads);

        // 3. Trường hợp Duyệt đã proficient nhưng Hiểu Node rơi vào needs_review -> vẫn kéo về ôn Node
        await resetDemoHistory();
        await submitDemoQuestion(token, questions.traversalQuestion, true).expect(201);
        await submitDemoQuestion(token, questions.traversalStepQuestion, true).expect(201);
        await submitDemoQuestion(token, questions.traversalComplexityQuestion, true).expect(201);
        await submitDemoQuestion(token, questions.nodeQuestion, false).expect(201);
        await submitDemoQuestion(token, questions.nodeNullTailQuestion, false).expect(201);
        await submitDemoQuestion(token, questions.nodeHeadEmptyQuestion, false).expect(201);

        const reviewAction = nextActionResponseSchema.parse(
            (await request(app).get(`/api/v1/courses/${COURSE_ID}/next-action`).auth(token, { type: "bearer" }).expect(200)).body,
        ).data;
        expect(reviewAction).toMatchObject({
            action: "review_skill",
            targetSkillId: skills.nodePointer.id,
            reasonCode: "OPEN_MISTAKE_DUE",
            policyVersion: "adaptive-memory-v1",
        });
    });
});

