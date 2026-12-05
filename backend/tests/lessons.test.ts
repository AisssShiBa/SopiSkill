import { randomUUID } from "node:crypto";
import {
    courseDetailResponseSchema,
    courseListResponseSchema,
    courseSkillGraphResponseSchema,
    errorResponseSchema,
    lessonDetailResponseSchema,
    lessonListResponseSchema,
    questionListResponseSchema,
} from "@sopiskill/shared";
import request from "supertest";
import { afterAll, afterEach, describe, expect, it } from "vitest";

import { app } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import { DEMO_SEED_DATA, seedDemoData } from "../src/scripts/seed-demo.js";
import {
    cleanupTestFixtures,
    createTestUser,
    signTestAccessToken,
} from "./fixtures/auth.fixture.js";

afterEach(async () => {
    await cleanupTestFixtures();
});

afterAll(async () => {
    await cleanupTestFixtures();
    await prisma.$disconnect();
});

describe("COURSE-04: GET /api/v1/courses/:courseId/lessons", () => {
    it("trả danh sách Lesson đúng khóa, đúng thứ tự position tăng dần và KHÔNG chứa content", async () => {
        const owner = await createTestUser("lesson-list-owner");

        const targetCourse = await prisma.course.create({
            data: {
                ownerId: owner.id,
                title: "Danh sách liên kết đơn",
                status: "ready",
            },
        });
        const otherCourseOfSameOwner = await prisma.course.create({
            data: {
                ownerId: owner.id,
                title: "Ngăn xếp và Hàng đợi",
                status: "ready",
            },
        });

        // Tạo không theo thứ tự position (3 -> 1 -> 2) để xác nhận backend sắp xếp position tăng dần
        const lesson3 = await prisma.lesson.create({
            data: {
                courseId: targetCourse.id,
                title: "Chèn Node vào đầu danh sách",
                position: 3,
                content: "Nội dung chi tiết bài 3 không được xuất hiện ở endpoint danh sách.",
            },
        });
        const lesson1 = await prisma.lesson.create({
            data: {
                courseId: targetCourse.id,
                title: "Node và Pointer",
                position: 1,
                content: "Nội dung chi tiết bài 1 không được xuất hiện ở endpoint danh sách.",
            },
        });
        const lesson2 = await prisma.lesson.create({
            data: {
                courseId: targetCourse.id,
                title: "Duyệt danh sách liên kết",
                position: 2,
                content: "Nội dung chi tiết bài 2 không được xuất hiện ở endpoint danh sách.",
            },
        });
        await prisma.lesson.create({
            data: {
                courseId: otherCourseOfSameOwner.id,
                title: "Bài học của khóa khác",
                position: 1,
                content: "Không được lẫn vào targetCourse.",
            },
        });

        const res = await request(app)
            .get(`/api/v1/courses/${targetCourse.id}/lessons`)
            .set("Authorization", `Bearer ${owner.accessToken}`);

        expect(res.status).toBe(200);
        const parsed = lessonListResponseSchema.parse(res.body);
        expect(parsed.data).toEqual([
            {
                id: lesson1.id,
                courseId: targetCourse.id,
                title: "Node và Pointer",
                position: 1,
            },
            {
                id: lesson2.id,
                courseId: targetCourse.id,
                title: "Duyệt danh sách liên kết",
                position: 2,
            },
            {
                id: lesson3.id,
                courseId: targetCourse.id,
                title: "Chèn Node vào đầu danh sách",
                position: 3,
            },
        ]);

        // Kiểm tra tường minh danh sách không chứa trường content
        for (const item of res.body.data as Array<Record<string, unknown>>) {
            expect("content" in item).toBe(false);
        }
    });

    it("trả 200 với { data: [] } khi chủ khóa gọi khóa hợp lệ chưa có bài học", async () => {
        const owner = await createTestUser("lesson-empty-owner");

        const emptyCourse = await prisma.course.create({
            data: {
                ownerId: owner.id,
                title: "Khóa học mới tạo chưa có bài",
                status: "draft",
            },
        });

        const res = await request(app)
            .get(`/api/v1/courses/${emptyCourse.id}/lessons`)
            .set("Authorization", `Bearer ${owner.accessToken}`);

        expect(res.status).toBe(200);
        const parsed = lessonListResponseSchema.parse(res.body);
        expect(parsed).toEqual({ data: [] });
    });
});

describe("COURSE-05: GET /api/v1/lessons/:lessonId", () => {
    it("dùng kết quả danh sách COURSE-04 để mở chi tiết COURSE-05 và trả content dạng chuỗi", async () => {
        const owner = await createTestUser("lesson-detail-owner");

        const course = await prisma.course.create({
            data: {
                ownerId: owner.id,
                title: "Cấu trúc dữ liệu C++",
                status: "ready",
                lessons: {
                    create: [
                        {
                            title: "Node và Pointer",
                            position: 1,
                            content:
                                "Trong danh sách liên kết, mỗi Node lưu dữ liệu và con trỏ tới Node kế tiếp.",
                        },
                        {
                            title: "Traversal",
                            position: 2,
                            content:
                                "Duyệt tuần tự từ head cho đến khi gặp nullptr.",
                        },
                    ],
                },
            },
        });

        // Bước 1: Gọi COURSE-04 lấy danh sách bài học
        const listRes = await request(app)
            .get(`/api/v1/courses/${course.id}/lessons`)
            .set("Authorization", `Bearer ${owner.accessToken}`);

        expect(listRes.status).toBe(200);
        const listParsed = lessonListResponseSchema.parse(listRes.body);
        expect(listParsed.data).toHaveLength(2);

        const secondLessonFromList = listParsed.data[1];

        // Bước 2: Dùng lessonId từ danh sách để mở chi tiết COURSE-05
        const detailRes = await request(app)
            .get(`/api/v1/lessons/${secondLessonFromList.id}`)
            .set("Authorization", `Bearer ${owner.accessToken}`);

        expect(detailRes.status).toBe(200);
        const detailParsed = lessonDetailResponseSchema.parse(detailRes.body);
        expect(typeof detailParsed.data.content).toBe("string");
        expect(detailParsed.data).toEqual({
            id: secondLessonFromList.id,
            courseId: course.id,
            title: "Traversal",
            position: 2,
            content: "Duyệt tuần tự từ head cho đến khi gặp nullptr.",
        });
    });
});

describe("COURSE-04 & COURSE-05: Token, UUID, tài nguyên thiếu và quyền sở hữu", () => {
    it("kiểm tra thiếu token, token sai, UUID sai, ID không tồn tại và truy cập chéo giữa 2 tài khoản", async () => {
        const userA = await createTestUser("lesson-sec-a");
        const userB = await createTestUser("lesson-sec-b");

        const courseOfB = await prisma.course.create({
            data: {
                ownerId: userB.id,
                title: "Khóa học riêng tư của User B",
                status: "ready",
                lessons: {
                    create: [
                        {
                            title: "Bài học bí mật của User B",
                            position: 1,
                            content: "Nội dung riêng tư tuyệt đối không được lộ cho User A.",
                        },
                    ],
                },
            },
            include: {
                lessons: true,
            },
        });
        const lessonOfB = courseOfB.lessons[0];

        const invalidToken = signTestAccessToken(
            { sub: userA.id },
            { secret: "wrong-secret-for-lesson-tests" },
        );

        // 1. Thiếu token -> 401 UNAUTHORIZED
        const [noTokenList, noTokenDetail] = await Promise.all([
            request(app).get(`/api/v1/courses/${courseOfB.id}/lessons`),
            request(app).get(`/api/v1/lessons/${lessonOfB.id}`),
        ]);
        for (const res of [noTokenList, noTokenDetail]) {
            expect(res.status).toBe(401);
            expect(errorResponseSchema.parse(res.body).error.code).toBe("UNAUTHORIZED");
        }

        // 2. Token sai chữ ký -> 401 UNAUTHORIZED
        const [badTokenList, badTokenDetail] = await Promise.all([
            request(app)
                .get(`/api/v1/courses/${courseOfB.id}/lessons`)
                .set("Authorization", `Bearer ${invalidToken}`),
            request(app)
                .get(`/api/v1/lessons/${lessonOfB.id}`)
                .set("Authorization", `Bearer ${invalidToken}`),
        ]);
        for (const res of [badTokenList, badTokenDetail]) {
            expect(res.status).toBe(401);
            expect(errorResponseSchema.parse(res.body).error.code).toBe("UNAUTHORIZED");
        }

        // 3. UUID sai (không phải UUID v4) -> 400 INVALID_INPUT
        const badIds = [
            "lesson-001",
            "not-a-uuid",
            "550e8400-e29b-11d4-a716-446655440010", // UUID v1
        ];
        for (const badId of badIds) {
            const [badListRes, badDetailRes] = await Promise.all([
                request(app)
                    .get(`/api/v1/courses/${badId}/lessons`)
                    .set("Authorization", `Bearer ${userA.accessToken}`),
                request(app)
                    .get(`/api/v1/lessons/${badId}`)
                    .set("Authorization", `Bearer ${userA.accessToken}`),
            ]);
            expect(badListRes.status).toBe(400);
            expect(errorResponseSchema.parse(badListRes.body).error.code).toBe("INVALID_INPUT");
            expect(badDetailRes.status).toBe(400);
            expect(errorResponseSchema.parse(badDetailRes.body).error.code).toBe("INVALID_INPUT");
        }

        // 4. ID hợp lệ nhưng không tồn tại -> 404
        const [missingCourseRes, missingLessonRes] = await Promise.all([
            request(app)
                .get(`/api/v1/courses/${randomUUID()}/lessons`)
                .set("Authorization", `Bearer ${userA.accessToken}`),
            request(app)
                .get(`/api/v1/lessons/${randomUUID()}`)
                .set("Authorization", `Bearer ${userA.accessToken}`),
        ]);
        expect(missingCourseRes.status).toBe(404);
        expect(errorResponseSchema.parse(missingCourseRes.body).error.code).toBe("COURSE_NOT_FOUND");
        expect(missingLessonRes.status).toBe(404);
        expect(errorResponseSchema.parse(missingLessonRes.body).error.code).toBe("LESSON_NOT_FOUND");

        // 5. User A truy cập tài nguyên của User B -> 404 và không lộ nội dung
        const [crossListRes, crossDetailRes] = await Promise.all([
            request(app)
                .get(`/api/v1/courses/${courseOfB.id}/lessons`)
                .set("Authorization", `Bearer ${userA.accessToken}`),
            request(app)
                .get(`/api/v1/lessons/${lessonOfB.id}`)
                .set("Authorization", `Bearer ${userA.accessToken}`),
        ]);
        expect(crossListRes.status).toBe(404);
        expect(errorResponseSchema.parse(crossListRes.body).error.code).toBe("COURSE_NOT_FOUND");
        expect(JSON.stringify(crossListRes.body)).not.toContain("Bài học bí mật");

        expect(crossDetailRes.status).toBe(404);
        expect(errorResponseSchema.parse(crossDetailRes.body).error.code).toBe("LESSON_NOT_FOUND");
        expect(JSON.stringify(crossDetailRes.body)).not.toContain("Nội dung riêng tư");

        // 6. User B vẫn đọc được bình thường
        const [ownerListRes, ownerDetailRes] = await Promise.all([
            request(app)
                .get(`/api/v1/courses/${courseOfB.id}/lessons`)
                .set("Authorization", `Bearer ${userB.accessToken}`),
            request(app)
                .get(`/api/v1/lessons/${lessonOfB.id}`)
                .set("Authorization", `Bearer ${userB.accessToken}`),
        ]);
        expect(ownerListRes.status).toBe(200);
        expect(lessonListResponseSchema.parse(ownerListRes.body).data).toHaveLength(1);
        expect(ownerDetailRes.status).toBe(200);
        expect(lessonDetailResponseSchema.parse(ownerDetailRes.body).data.id).toBe(lessonOfB.id);
    });
});

describe("Demo Seed End-to-End: AUTH-02 -> Course -> Lesson -> KC-01 -> QUIZ-01", () => {
    it("seed demo idempotent và chạy thông suốt Course, Lesson, KC-01 và QUIZ-01", async () => {
        // Chạy seed 2 lần để chứng minh idempotent
        await seedDemoData();
        await seedDemoData();

        // Đăng nhập bằng tài khoản demo Student A qua AUTH-02
        const loginRes = await request(app)
            .post("/api/v1/auth/login")
            .send({
                email: DEMO_SEED_DATA.users.student.email,
                password: DEMO_SEED_DATA.password,
            });
        expect(loginRes.status).toBe(200);
        const tokenA: string = loginRes.body.data.accessToken;

        // COURSE-02: Danh sách khóa học của Student A
        const coursesRes = await request(app)
            .get("/api/v1/courses")
            .set("Authorization", `Bearer ${tokenA}`);
        expect(coursesRes.status).toBe(200);
        const coursesParsed = courseListResponseSchema.parse(coursesRes.body);
        expect(coursesParsed.data.map((c) => c.id)).toEqual(
            expect.arrayContaining([
                DEMO_SEED_DATA.courses.linkedListReady.id,
                DEMO_SEED_DATA.courses.emptyDraft.id,
            ]),
        );
        expect(
            coursesParsed.data.some(
                (c) => c.id === DEMO_SEED_DATA.courses.otherUserPrivate.id,
            ),
        ).toBe(false);

        // COURSE-03: Chi tiết khóa học ready có lessonCount = 3
        const courseDetailRes = await request(app)
            .get(`/api/v1/courses/${DEMO_SEED_DATA.courses.linkedListReady.id}`)
            .set("Authorization", `Bearer ${tokenA}`);
        expect(courseDetailRes.status).toBe(200);
        expect(courseDetailResponseSchema.parse(courseDetailRes.body).data.lessonCount).toBe(3);

        // COURSE-04: Danh sách bài học của khóa ready (3 bài theo position 1, 2, 3)
        const lessonsRes = await request(app)
            .get(`/api/v1/courses/${DEMO_SEED_DATA.courses.linkedListReady.id}/lessons`)
            .set("Authorization", `Bearer ${tokenA}`);
        expect(lessonsRes.status).toBe(200);
        const lessonsParsed = lessonListResponseSchema.parse(lessonsRes.body);
        expect(lessonsParsed.data.map((l) => l.position)).toEqual([1, 2, 3]);

        // COURSE-04: Khóa draft rỗng trả { data: [] }
        const emptyLessonsRes = await request(app)
            .get(`/api/v1/courses/${DEMO_SEED_DATA.courses.emptyDraft.id}/lessons`)
            .set("Authorization", `Bearer ${tokenA}`);
        expect(emptyLessonsRes.status).toBe(200);
        expect(lessonListResponseSchema.parse(emptyLessonsRes.body)).toEqual({ data: [] });

        // COURSE-05: Mở chi tiết bài 1 từ danh sách
        const firstLessonId = lessonsParsed.data[0].id;
        const lessonDetailRes = await request(app)
            .get(`/api/v1/lessons/${firstLessonId}`)
            .set("Authorization", `Bearer ${tokenA}`);
        expect(lessonDetailRes.status).toBe(200);
        const lessonDetail = lessonDetailResponseSchema.parse(lessonDetailRes.body).data;
        expect(lessonDetail.content).toBe(DEMO_SEED_DATA.lessons.nodeAndPointer.content);

        // KC-01: Graph kỹ năng đã duyệt
        const graphRes = await request(app)
            .get(`/api/v1/courses/${DEMO_SEED_DATA.courses.linkedListReady.id}/skills`)
            .set("Authorization", `Bearer ${tokenA}`);
        expect(graphRes.status).toBe(200);
        const graph = courseSkillGraphResponseSchema.parse(graphRes.body).data;
        expect(graph.skills).toHaveLength(3);
        expect(graph.prerequisites).toHaveLength(2);

        // QUIZ-01: Câu hỏi công khai của bài 1 (3 câu active, không lộ answerKey/explanation)
        const quizRes = await request(app)
            .get(`/api/v1/lessons/${firstLessonId}/questions`)
            .set("Authorization", `Bearer ${tokenA}`);
        expect(quizRes.status).toBe(200);
        const quiz = questionListResponseSchema.parse(quizRes.body).data;
        expect(quiz).toHaveLength(3);
        expect(JSON.stringify(quizRes.body)).not.toContain("answerKey");
        expect(JSON.stringify(quizRes.body)).not.toContain("explanation");

        // Ownership: Student A không xem được bài học của User B
        const forbiddenLessonRes = await request(app)
            .get(`/api/v1/lessons/${DEMO_SEED_DATA.lessons.otherUserLesson.id}`)
            .set("Authorization", `Bearer ${tokenA}`);
        expect(forbiddenLessonRes.status).toBe(404);
        expect(errorResponseSchema.parse(forbiddenLessonRes.body).error.code).toBe(
            "LESSON_NOT_FOUND",
        );
    });
});
