import { afterEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { app } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";

const createdUserIds: string[] = [];
const createdCourseIds: string[] = [];

async function registerAndLogin(prefix: string) {
    const email = `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}@sopiskill.test`;
    const password = "InterviewPass123!";
    const reg = await request(app).post("/api/v1/auth/register").send({ email, password });
    expect(reg.status).toBe(201);
    const userId = (reg.body.data.user?.id ?? reg.body.data.id) as string;
    expect(userId).toBeTruthy();
    createdUserIds.push(userId);
    const login = await request(app).post("/api/v1/auth/login").send({ email, password });
    expect(login.status).toBe(200);
    return { userId, token: login.body.data.accessToken as string };
}

describe("Topic-tailored Course Interview flow", () => {
    afterEach(async () => {
        vi.restoreAllMocks();
        delete process.env.LLM_API_KEY;
        delete process.env.LLM_PROVIDER;

        for (const cid of createdCourseIds.splice(0)) {
            await prisma.courseInterview.deleteMany({ where: { courseId: cid } });
            await prisma.course.deleteMany({ where: { id: cid } });
        }
        for (const uid of createdUserIds.splice(0)) {
            await prisma.refreshSession.deleteMany({ where: { userId: uid } });
            await prisma.user.deleteMany({ where: { id: uid } });
        }
    });

    it("generates topic-tailored structured questions, stays idempotent, isolates ownership, saves answers, and allows deleting course", async () => {
        const userA = await registerAndLogin("interview-a");
        const userB = await registerAndLogin("interview-b");

        const createRes = await request(app)
            .post("/api/v1/courses")
            .set("Authorization", `Bearer ${userA.token}`)
            .send({ title: "Kiến trúc Transformer & Attention" });
        expect(createRes.status).toBe(201);
        const courseId = createRes.body.data.id as string;
        createdCourseIds.push(courseId);

        // Rejects extra fields
        const badBody = await request(app)
            .post(`/api/v1/courses/${courseId}/interview/start`)
            .set("Authorization", `Bearer ${userA.token}`)
            .send({ language: "vi", ownerId: userB.userId });
        expect(badBody.status).toBe(400);

        // Generates topic-tailored structured fallback questions in mock/test mode
        const start1 = await request(app)
            .post(`/api/v1/courses/${courseId}/interview/start`)
            .set("Authorization", `Bearer ${userA.token}`)
            .send({ language: "vi" });
        expect(start1.status).toBe(201);
        const questions = start1.body.data.questions as Array<{
            id: string;
            prompt: string;
            kind?: string;
            choices?: string[];
        }>;
        expect(questions.length).toBe(4);
        expect(questions[0].prompt).toContain("Kiến trúc Transformer & Attention");
        expect(questions.every((q) => (q.choices?.length ?? 0) >= 3)).toBe(true);
        expect(questions.some((q) => q.kind === "multi")).toBe(true);

        // Idempotent second call returns 200 with exact same questions
        const start2 = await request(app)
            .post(`/api/v1/courses/${courseId}/interview/start`)
            .set("Authorization", `Bearer ${userA.token}`)
            .send({});
        expect(start2.status).toBe(200);
        expect(start2.body.data.questions).toEqual(questions);

        // Cross-owner returns 404
        const otherStart = await request(app)
            .post(`/api/v1/courses/${courseId}/interview/start`)
            .set("Authorization", `Bearer ${userB.token}`)
            .send({});
        expect(otherStart.status).toBe(404);

        const otherAnswer = await request(app)
            .post(`/api/v1/courses/${courseId}/interview/answer`)
            .set("Authorization", `Bearer ${userB.token}`)
            .send({ answers: [{ questionId: questions[0].id, text: "Test" }] });
        expect(otherAnswer.status).toBe(404);

        // Owner submits answers
        const answerRes = await request(app)
            .post(`/api/v1/courses/${courseId}/interview/answer`)
            .set("Authorization", `Bearer ${userA.token}`)
            .send({
                answers: [
                    { questionId: questions[0].id, text: questions[0].choices![0] },
                    { questionId: questions[1].id, text: questions[1].choices![1] },
                ],
            });
        expect(answerRes.status).toBe(200);
        expect(answerRes.body.data.status).toBe("completed");

        // Deleting a course that has an interview succeeds cleanly (no FK 500)
        const delRes = await request(app)
            .delete(`/api/v1/courses/${courseId}`)
            .set("Authorization", `Bearer ${userA.token}`);
        expect(delRes.status).toBe(204);
    });

    it("calls LLM for topic-only courses (without document chunks) when provider is configured", async () => {
        const user = await registerAndLogin("interview-llm");
        const createRes = await request(app)
            .post("/api/v1/courses")
            .set("Authorization", `Bearer ${user.token}`)
            .send({ title: "PostgreSQL Indexing & Query Tuning" });
        expect(createRes.status).toBe(201);
        const courseId = createRes.body.data.id as string;
        createdCourseIds.push(courseId);

        process.env.LLM_PROVIDER = "deepseek";
        process.env.LLM_API_KEY = "test-mock-key";
        const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
            new Response(
                JSON.stringify({
                    choices: [
                        {
                            message: {
                                content: JSON.stringify({
                                    questions: [
                                        {
                                            prompt: "Bạn đã từng đọc EXPLAIN ANALYZE trong PostgreSQL chưa?",
                                            kind: "single",
                                            choices: ["Chưa từng dùng", "Đã xem cơ bản", "Đọc thường xuyên khi tối ưu"],
                                        },
                                        {
                                            prompt: "Bạn muốn tập trung loại index nào trong PostgreSQL?",
                                            kind: "multi",
                                            choices: ["B-Tree & Composite Index", "GIN cho JSONB / Full-text", "Partial & Expression Index", "Giảm Lock khi tạo index"],
                                        },
                                        {
                                            prompt: "Mục tiêu chính khi học tối ưu truy vấn PostgreSQL?",
                                            kind: "single",
                                            choices: ["Tăng tốc API sản phẩm", "Chuẩn bị phỏng vấn Backend", "Hiểu sâu cơ chế lưu trữ"],
                                        },
                                        {
                                            prompt: "Bạn muốn lộ trình gồm khoảng bao nhiêu bài?",
                                            kind: "single",
                                            choices: ["3 bài trọng tâm", "5 bài thực hành", "8 bài chuyên sâu"],
                                        },
                                    ],
                                }),
                            },
                        },
                    ],
                }),
                { status: 200, headers: { "Content-Type": "application/json" } },
            ),
        );

        const startRes = await request(app)
            .post(`/api/v1/courses/${courseId}/interview/start`)
            .set("Authorization", `Bearer ${user.token}`)
            .send({ language: "vi" });

        expect(fetchSpy).toHaveBeenCalledTimes(1);
        expect(startRes.status).toBe(201);
        expect(startRes.body.data.questions[0].prompt).toContain("EXPLAIN ANALYZE");
        expect(startRes.body.data.questions[1].kind).toBe("multi");
        expect(startRes.body.data.questions[1].choices).toContain("GIN cho JSONB / Full-text");
    });

    it("adapts question count down to 3 when the topic already specifies lesson count", async () => {
        const user = await registerAndLogin("interview-3q");
        const createRes = await request(app)
            .post("/api/v1/courses")
            .set("Authorization", `Bearer ${user.token}`)
            .send({ title: "Ôn thi Cây nhị phân trong 3 bài" });
        expect(createRes.status).toBe(201);
        const courseId = createRes.body.data.id as string;
        createdCourseIds.push(courseId);

        const startRes = await request(app)
            .post(`/api/v1/courses/${courseId}/interview/start`)
            .set("Authorization", `Bearer ${user.token}`)
            .send({ language: "vi" });
        expect(startRes.status).toBe(201);
        expect(startRes.body.data.questions).toHaveLength(3);
    });
});
