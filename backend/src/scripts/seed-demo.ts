import { pathToFileURL } from "node:url";
import bcrypt from "bcryptjs";

import { prisma } from "../lib/prisma.js";

/**
 * Dữ liệu demo cố định (UUID v4 hợp lệ) để cả nhóm test chung các luồng:
 * AUTH-02 -> COURSE-02/03 -> COURSE-04 -> COURSE-05 -> KC-01 -> QUIZ-01.
 *
 * Script chạy idempotent (upsert): có thể chạy lặp lại nhiều lần mà không trùng bản ghi.
 */
export const DEMO_SEED_DATA = {
    password: "DemoPassword123!",
    users: {
        student: {
            id: "11111111-1111-4111-8111-111111111101",
            email: "demo.student@sopiskill.local",
        },
        other: {
            id: "11111111-1111-4111-8111-111111111102",
            email: "demo.other@sopiskill.local",
        },
    },
    courses: {
        linkedListReady: {
            id: "22222222-2222-4222-8222-222222222201",
            title: "[DEMO] Danh sách liên kết đơn trong C++",
            description:
                "Dữ liệu demo nhóm test chung: 3 bài học, đồ thị KC đã duyệt và câu hỏi QUIZ-01.",
            status: "ready" as const,
        },
        emptyDraft: {
            id: "22222222-2222-4222-8222-222222222202",
            title: "[DEMO] Khóa học nháp chưa có bài học",
            description:
                "Dữ liệu demo kiểm tra COURSE-04 trả về danh sách rỗng { data: [] }.",
            status: "draft" as const,
        },
        otherUserPrivate: {
            id: "22222222-2222-4222-8222-222222222203",
            title: "[DEMO] Cây nhị phân tìm kiếm (Riêng tư của User B)",
            description:
                "Dữ liệu demo kiểm tra cô lập quyền sở hữu (ownership) giữa 2 tài khoản.",
            status: "ready" as const,
        },
    },
    lessons: {
        nodeAndPointer: {
            id: "33333333-3333-4333-8333-333333333301",
            courseId: "22222222-2222-4222-8222-222222222201",
            position: 1,
            title: "Bài 1: Cấu trúc Node và Con trỏ next",
            content:
                "Trong danh sách liên kết đơn, mỗi Node gồm 2 phần: dữ liệu (data) và con trỏ next trỏ tới Node kế tiếp. Node cuối cùng có next = nullptr.",
        },
        traversal: {
            id: "33333333-3333-4333-8333-333333333302",
            courseId: "22222222-2222-4222-8222-222222222201",
            position: 2,
            title: "Bài 2: Duyệt danh sách liên kết (Traversal)",
            content:
                "Để duyệt toàn bộ danh sách liên kết đơn, ta khởi tạo con trỏ current = head và lặp trong khi current != nullptr, mỗi bước cập nhật current = current->next.",
        },
        headInsertion: {
            id: "33333333-3333-4333-8333-333333333303",
            courseId: "22222222-2222-4222-8222-222222222201",
            position: 3,
            title: "Bài 3: Chèn phần tử vào đầu danh sách (Insertion)",
            content:
                "Khi chèn một Node mới X vào đầu danh sách: gán X->next = head rồi cập nhật head = X. Độ phức tạp thời gian là O(1).",
        },
        otherUserLesson: {
            id: "33333333-3333-4333-8333-333333333304",
            courseId: "22222222-2222-4222-8222-222222222203",
            position: 1,
            title: "Bài 1: Khái niệm Binary Search Tree",
            content:
                "Nội dung riêng tư của User B: Trong BST, mọi khóa ở cây con trái nhỏ hơn khóa tại nút gốc và mọi khóa ở cây con phải lớn hơn.",
        },
    },
    skills: {
        nodePointer: {
            id: "44444444-4444-4444-8444-444444444401",
            skillKey: "KC-LL-01",
            name: "Node & Pointer",
            description: "Hiểu cấu trúc Node và liên kết con trỏ next.",
        },
        traversal: {
            id: "44444444-4444-4444-8444-444444444402",
            skillKey: "KC-LL-02",
            name: "Traversal",
            description: "Duyệt danh sách liên kết đơn từ head đến nullptr.",
        },
        headInsertion: {
            id: "44444444-4444-4444-8444-444444444403",
            skillKey: "KC-LL-03",
            name: "Head Insertion",
            description: "Chèn Node mới vào đầu danh sách liên kết đơn.",
        },
    },
    mappingVersion: {
        id: "55555555-5555-4555-8555-555555555501",
        versionNumber: 1,
        approvedAt: new Date("2026-12-01T00:00:00.000Z"),
    },
    questions: {
        nodeQuestion: {
            id: "66666666-6666-4666-8666-666666666601",
            versionId: "77777777-7777-4777-8777-777777777701",
            lessonId: "33333333-3333-4333-8333-333333333301",
            skillId: "44444444-4444-4444-8444-444444444401",
            prompt: "Một Node của danh sách liên kết đơn thường chứa những thành phần nào?",
            options: [
                { id: "option-a", text: "Dữ liệu và con trỏ next trỏ tới Node kế tiếp" },
                { id: "option-b", text: "Chỉ số mảng (index) cố định" },
                { id: "option-c", text: "Kích thước toàn bộ danh sách" },
            ],
            answerKey: "option-a",
            explanation: "Mỗi Node lưu dữ liệu và con trỏ next tới Node kế tiếp.",
        },
        traversalQuestion: {
            id: "66666666-6666-4666-8666-666666666602",
            versionId: "77777777-7777-4777-8777-777777777702",
            lessonId: "33333333-3333-4333-8333-333333333302",
            skillId: "44444444-4444-4444-8444-444444444402",
            prompt: "Điều kiện dừng chuẩn khi duyệt danh sách liên kết đơn từ head là gì?",
            options: [
                { id: "option-a", text: "current == nullptr" },
                { id: "option-b", text: "current == head" },
                { id: "option-c", text: "current->data == 0" },
            ],
            answerKey: "option-a",
            explanation: "Khi con trỏ current chạm nullptr nghĩa là đã duyệt qua Node cuối cùng.",
        },
    },
} as const;

export async function seedDemoData() {
    const passwordHash = await bcrypt.hash(DEMO_SEED_DATA.password, 10);

    return prisma.$transaction(async (tx) => {
        // 1. Demo users (dùng được ngay với AUTH-02 POST /api/v1/auth/login)
        await tx.user.upsert({
            where: { id: DEMO_SEED_DATA.users.student.id },
            update: {
                email: DEMO_SEED_DATA.users.student.email,
                passwordHash,
            },
            create: {
                id: DEMO_SEED_DATA.users.student.id,
                email: DEMO_SEED_DATA.users.student.email,
                passwordHash,
            },
        });

        await tx.user.upsert({
            where: { id: DEMO_SEED_DATA.users.other.id },
            update: {
                email: DEMO_SEED_DATA.users.other.email,
                passwordHash,
            },
            create: {
                id: DEMO_SEED_DATA.users.other.id,
                email: DEMO_SEED_DATA.users.other.email,
                passwordHash,
            },
        });

        // 2. Demo courses
        const { linkedListReady, emptyDraft, otherUserPrivate } =
            DEMO_SEED_DATA.courses;

        await tx.course.upsert({
            where: { id: linkedListReady.id },
            update: {
                ownerId: DEMO_SEED_DATA.users.student.id,
                title: linkedListReady.title,
                description: linkedListReady.description,
                status: linkedListReady.status,
            },
            create: {
                id: linkedListReady.id,
                ownerId: DEMO_SEED_DATA.users.student.id,
                title: linkedListReady.title,
                description: linkedListReady.description,
                status: linkedListReady.status,
            },
        });

        await tx.course.upsert({
            where: { id: emptyDraft.id },
            update: {
                ownerId: DEMO_SEED_DATA.users.student.id,
                title: emptyDraft.title,
                description: emptyDraft.description,
                status: emptyDraft.status,
            },
            create: {
                id: emptyDraft.id,
                ownerId: DEMO_SEED_DATA.users.student.id,
                title: emptyDraft.title,
                description: emptyDraft.description,
                status: emptyDraft.status,
            },
        });

        await tx.course.upsert({
            where: { id: otherUserPrivate.id },
            update: {
                ownerId: DEMO_SEED_DATA.users.other.id,
                title: otherUserPrivate.title,
                description: otherUserPrivate.description,
                status: otherUserPrivate.status,
            },
            create: {
                id: otherUserPrivate.id,
                ownerId: DEMO_SEED_DATA.users.other.id,
                title: otherUserPrivate.title,
                description: otherUserPrivate.description,
                status: otherUserPrivate.status,
            },
        });

        // 3. Demo lessons (content luôn là string)
        const allLessons = [
            DEMO_SEED_DATA.lessons.nodeAndPointer,
            DEMO_SEED_DATA.lessons.traversal,
            DEMO_SEED_DATA.lessons.headInsertion,
            DEMO_SEED_DATA.lessons.otherUserLesson,
        ];

        for (const lesson of allLessons) {
            await tx.lesson.upsert({
                where: { id: lesson.id },
                update: {
                    courseId: lesson.courseId,
                    title: lesson.title,
                    position: lesson.position,
                    content: lesson.content,
                },
                create: {
                    id: lesson.id,
                    courseId: lesson.courseId,
                    title: lesson.title,
                    position: lesson.position,
                    content: lesson.content,
                },
            });
        }

        // 4. Demo KC graph + approved SkillMappingVersion (cho KC-01 & QUIZ-01)
        const allSkills = [
            DEMO_SEED_DATA.skills.nodePointer,
            DEMO_SEED_DATA.skills.traversal,
            DEMO_SEED_DATA.skills.headInsertion,
        ];

        for (const skill of allSkills) {
            await tx.skill.upsert({
                where: { id: skill.id },
                update: {
                    courseId: linkedListReady.id,
                    skillKey: skill.skillKey,
                    name: skill.name,
                    description: skill.description,
                },
                create: {
                    id: skill.id,
                    courseId: linkedListReady.id,
                    skillKey: skill.skillKey,
                    name: skill.name,
                    description: skill.description,
                },
            });
        }

        await tx.skillMappingVersion.upsert({
            where: { id: DEMO_SEED_DATA.mappingVersion.id },
            update: {
                courseId: linkedListReady.id,
                versionNumber: DEMO_SEED_DATA.mappingVersion.versionNumber,
                status: "approved",
                approvedAt: DEMO_SEED_DATA.mappingVersion.approvedAt,
            },
            create: {
                id: DEMO_SEED_DATA.mappingVersion.id,
                courseId: linkedListReady.id,
                versionNumber: DEMO_SEED_DATA.mappingVersion.versionNumber,
                status: "approved",
                approvedAt: DEMO_SEED_DATA.mappingVersion.approvedAt,
            },
        });

        const prerequisites = [
            {
                skillId: DEMO_SEED_DATA.skills.traversal.id,
                prerequisiteSkillId: DEMO_SEED_DATA.skills.nodePointer.id,
            },
            {
                skillId: DEMO_SEED_DATA.skills.headInsertion.id,
                prerequisiteSkillId: DEMO_SEED_DATA.skills.traversal.id,
            },
        ];

        for (const edge of prerequisites) {
            await tx.skillPrerequisite.upsert({
                where: {
                    mappingVersionId_skillId_prerequisiteSkillId: {
                        mappingVersionId: DEMO_SEED_DATA.mappingVersion.id,
                        skillId: edge.skillId,
                        prerequisiteSkillId: edge.prerequisiteSkillId,
                    },
                },
                update: {},
                create: {
                    mappingVersionId: DEMO_SEED_DATA.mappingVersion.id,
                    skillId: edge.skillId,
                    prerequisiteSkillId: edge.prerequisiteSkillId,
                },
            });
        }

        // 5. Demo Questions + QuestionVersions + primary QuestionSkill (cho QUIZ-01)
        const allQuestions = [
            DEMO_SEED_DATA.questions.nodeQuestion,
            DEMO_SEED_DATA.questions.traversalQuestion,
        ];

        for (const q of allQuestions) {
            await tx.question.upsert({
                where: { id: q.id },
                update: {
                    lessonId: q.lessonId,
                    status: "active",
                },
                create: {
                    id: q.id,
                    lessonId: q.lessonId,
                    status: "active",
                },
            });

            await tx.questionVersion.upsert({
                where: { id: q.versionId },
                update: {
                    questionId: q.id,
                    versionNumber: 1,
                    type: "single_choice",
                    prompt: q.prompt,
                    options: [...q.options],
                    answerKey: q.answerKey,
                    explanation: q.explanation,
                },
                create: {
                    id: q.versionId,
                    questionId: q.id,
                    versionNumber: 1,
                    type: "single_choice",
                    prompt: q.prompt,
                    options: [...q.options],
                    answerKey: q.answerKey,
                    explanation: q.explanation,
                },
            });

            await tx.questionSkill.upsert({
                where: {
                    mappingVersionId_questionVersionId_skillId: {
                        mappingVersionId: DEMO_SEED_DATA.mappingVersion.id,
                        questionVersionId: q.versionId,
                        skillId: q.skillId,
                    },
                },
                update: { isPrimary: true },
                create: {
                    mappingVersionId: DEMO_SEED_DATA.mappingVersion.id,
                    questionVersionId: q.versionId,
                    skillId: q.skillId,
                    isPrimary: true,
                },
            });
        }

        return DEMO_SEED_DATA;
    });
}

async function main() {
    const data = await seedDemoData();
    console.log("=== SopiSkill Demo Seed hoàn tất (idempotent) ===");
    console.log("Tài khoản demo (mật khẩu chung:", data.password, "):");
    console.log("  - Student A:", data.users.student.email, "| id:", data.users.student.id);
    console.log("  - Other   B:", data.users.other.email, "| id:", data.users.other.id);
    console.log("Khóa học demo:");
    console.log("  - Ready (3 bài + KC + QUIZ-01):", data.courses.linkedListReady.id);
    console.log("  - Empty draft (0 bài):         ", data.courses.emptyDraft.id);
    console.log("  - Private của User B (1 bài):  ", data.courses.otherUserPrivate.id);
    console.log("Bài học demo:");
    console.log("  - Lesson 1 (có QUIZ-01):", data.lessons.nodeAndPointer.id);
    console.log("  - Lesson 2 (có QUIZ-01):", data.lessons.traversal.id);
    console.log("  - Lesson 3 (chưa có quiz):", data.lessons.headInsertion.id);
    console.log("  - Lesson User B:         ", data.lessons.otherUserLesson.id);
}

const isDirectExecution =
    process.argv[1] !== undefined &&
    import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
    main()
        .catch((error) => {
            console.error("Seed demo thất bại:", error);
            process.exitCode = 1;
        })
        .finally(async () => {
            await prisma.$disconnect();
        });
}
