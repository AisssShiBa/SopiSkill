import { pathToFileURL } from "node:url";
import bcrypt from "bcryptjs";

import { prisma } from "../lib/prisma.js";

/**
 * Dữ liệu demo cố định (UUID v4 hợp lệ) để cả nhóm test chung các luồng:
 * AUTH-02 -> COURSE-02/03 -> COURSE-04 -> COURSE-05 -> KC-01 -> QUIZ-01 -> QUIZ-02
 * và các kịch bản demo học thích ứng (LEARN-01 / ADAPT-01).
 *
 * Script chạy idempotent (upsert): có thể chạy lặp lại nhiều lần mà không trùng bản ghi.
 * KHÔNG gán sẵn LearnerSkillState hoặc PolicyDecision; bằng chứng học tập phải được
 * tạo qua QUIZ-02 thật (QuizAttempt + LearningEvent).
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
                "Dữ liệu demo nhóm test chung: 3 bài học theo thứ tự, đồ thị KC có quan hệ tiên quyết đã duyệt và 9 câu hỏi QUIZ-01/QUIZ-02 (3 câu/KC).",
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
        // Lesson 1 -> KC-LL-01 (Node & Pointer): 3 câu hỏi active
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
            wrongOptionId: "option-b",
            explanation: "Mỗi Node lưu dữ liệu và con trỏ next tới Node kế tiếp.",
        },
        nodeNullTailQuestion: {
            id: "66666666-6666-4666-8666-666666666603",
            versionId: "77777777-7777-4777-8777-777777777703",
            lessonId: "33333333-3333-4333-8333-333333333301",
            skillId: "44444444-4444-4444-8444-444444444401",
            prompt: "Trong danh sách liên kết đơn chuẩn, con trỏ next của Node cuối cùng có giá trị nào?",
            options: [
                { id: "option-a", text: "nullptr" },
                { id: "option-b", text: "Trỏ về chính Node đó" },
                { id: "option-c", text: "Địa chỉ của Node đầu tiên (head)" },
            ],
            answerKey: "option-a",
            wrongOptionId: "option-b",
            explanation: "Node cuối cùng không có phần tử kế tiếp nên next = nullptr.",
        },
        nodeHeadEmptyQuestion: {
            id: "66666666-6666-4666-8666-666666666604",
            versionId: "77777777-7777-4777-8777-777777777704",
            lessonId: "33333333-3333-4333-8333-333333333301",
            skillId: "44444444-4444-4444-8444-444444444401",
            prompt: "Khi danh sách liên kết đơn đang rỗng, con trỏ head trỏ tới đâu?",
            options: [
                { id: "option-a", text: "Một Node mặc định có data = 0" },
                { id: "option-b", text: "nullptr" },
                { id: "option-c", text: "Vùng nhớ chưa khởi tạo trên stack" },
            ],
            answerKey: "option-b",
            wrongOptionId: "option-a",
            explanation: "Danh sách rỗng chưa có Node nào nên head == nullptr.",
        },

        // Lesson 2 -> KC-LL-02 (Traversal): 3 câu hỏi active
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
            wrongOptionId: "option-b",
            explanation: "Khi con trỏ current chạm nullptr nghĩa là đã duyệt qua Node cuối cùng.",
        },
        traversalStepQuestion: {
            id: "66666666-6666-4666-8666-666666666605",
            versionId: "77777777-7777-4777-8777-777777777705",
            lessonId: "33333333-3333-4333-8333-333333333302",
            skillId: "44444444-4444-4444-8444-444444444402",
            prompt: "Trong vòng lặp duyệt danh sách liên kết đơn, câu lệnh nào di chuyển con trỏ current sang Node kế tiếp?",
            options: [
                { id: "option-a", text: "current = current + 1" },
                { id: "option-b", text: "current = current->next" },
                { id: "option-c", text: "head = current->next" },
            ],
            answerKey: "option-b",
            wrongOptionId: "option-a",
            explanation: "Các Node không nằm liên tiếp trong bộ nhớ nên phải đi theo con trỏ current->next.",
        },
        traversalComplexityQuestion: {
            id: "66666666-6666-4666-8666-666666666606",
            versionId: "77777777-7777-4777-8777-777777777706",
            lessonId: "33333333-3333-4333-8333-333333333302",
            skillId: "44444444-4444-4444-8444-444444444402",
            prompt: "Độ phức tạp thời gian để duyệt toàn bộ danh sách liên kết đơn gồm n phần tử là bao nhiêu?",
            options: [
                { id: "option-a", text: "O(1)" },
                { id: "option-b", text: "O(log n)" },
                { id: "option-c", text: "O(n)" },
            ],
            answerKey: "option-c",
            wrongOptionId: "option-a",
            explanation: "Ta phải đi qua từng Node một lần nên độ phức tạp thời gian là O(n).",
        },

        // Lesson 3 -> KC-LL-03 (Head Insertion): 3 câu hỏi active
        headInsertionOrderQuestion: {
            id: "66666666-6666-4666-8666-666666666607",
            versionId: "77777777-7777-4777-8777-777777777707",
            lessonId: "33333333-3333-4333-8333-333333333303",
            skillId: "44444444-4444-4444-8444-444444444403",
            prompt: "Thứ tự đúng khi chèn Node mới X vào đầu danh sách liên kết đơn là gì?",
            options: [
                { id: "option-a", text: "X->next = head; head = X;" },
                { id: "option-b", text: "head = X; X->next = head;" },
                { id: "option-c", text: "head->next = X; X->next = nullptr;" },
            ],
            answerKey: "option-a",
            wrongOptionId: "option-b",
            explanation: "Phải nối X->next tới head cũ trước khi cập nhật head = X để không làm mất phần còn lại của danh sách.",
        },
        headInsertionComplexityQuestion: {
            id: "66666666-6666-4666-8666-666666666608",
            versionId: "77777777-7777-4777-8777-777777777708",
            lessonId: "33333333-3333-4333-8333-333333333303",
            skillId: "44444444-4444-4444-8444-444444444403",
            prompt: "Độ phức tạp thời gian của thao tác chèn một Node mới vào đầu danh sách liên kết đơn là bao nhiêu?",
            options: [
                { id: "option-a", text: "O(n)" },
                { id: "option-b", text: "O(1)" },
                { id: "option-c", text: "O(n log n)" },
            ],
            answerKey: "option-b",
            wrongOptionId: "option-a",
            explanation: "Chèn đầu chỉ thay đổi 2 con trỏ mà không cần duyệt danh sách nên tốn O(1).",
        },
        headInsertionEmptyListQuestion: {
            id: "66666666-6666-4666-8666-666666666609",
            versionId: "77777777-7777-4777-8777-777777777709",
            lessonId: "33333333-3333-4333-8333-333333333303",
            skillId: "44444444-4444-4444-8444-444444444403",
            prompt: "Khi chèn Node X vào đầu danh sách đang rỗng (head == nullptr), sau thao tác chèn thì X->next có giá trị nào?",
            options: [
                { id: "option-a", text: "Trỏ tới chính X" },
                { id: "option-b", text: "Không xác định" },
                { id: "option-c", text: "nullptr" },
            ],
            answerKey: "option-c",
            wrongOptionId: "option-a",
            explanation: "Do head cũ là nullptr nên sau khi gán X->next = head, X trở thành Node duy nhất và X->next == nullptr.",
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

        // 5. Demo Questions + QuestionVersions + primary QuestionSkill (cho QUIZ-01 & QUIZ-02)
        const allQuestions = Object.values(DEMO_SEED_DATA.questions);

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
    console.log("Tài khoản demo: mật khẩu fixture không được in ra console");
    console.log("  - Student A:", data.users.student.email, "| id:", data.users.student.id);
    console.log("  - Other   B:", data.users.other.email, "| id:", data.users.other.id);
    console.log("Khóa học demo:");
    console.log("  - Ready (3 bài + 3 KC + 9 câu QUIZ-01/02):", data.courses.linkedListReady.id);
    console.log("  - Empty draft (0 bài):                    ", data.courses.emptyDraft.id);
    console.log("  - Private của User B (1 bài):             ", data.courses.otherUserPrivate.id);
    console.log("Bài học demo (thứ tự cố định 1 -> 2 -> 3):");
    console.log("  - Lesson 1 (KC-LL-01, 3 câu):", data.lessons.nodeAndPointer.id);
    console.log("  - Lesson 2 (KC-LL-02, 3 câu):", data.lessons.traversal.id);
    console.log("  - Lesson 3 (KC-LL-03, 3 câu):", data.lessons.headInsertion.id);
    console.log("  - Lesson User B:             ", data.lessons.otherUserLesson.id);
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
