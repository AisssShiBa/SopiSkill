import type { MasteryStatus, PolicyAction } from "@sopiskill/shared";

import { DEMO_SEED_DATA } from "./seed-demo.js";

export interface DemoAttemptInput {
    lessonId: string;
    questionId: string;
    questionVersionId: string;
    skillId: string;
    skillKey: string;
    selectedOptionId: string;
    expectedIsCorrect: boolean;
}

export interface FixedOrderBaselineComparison {
    currentLessonPosition: number;
    fixedOrderNextLessonPosition: number | null;
    fixedOrderNextLessonId: string | null;
    fixedOrderSummary: string;
    adaptiveSummary: string;
    differsFromFixedOrder: boolean;
}

export interface AdaptiveDemoScenario {
    id:
        | "S1_INSUFFICIENT_DATA"
        | "S2_PROFICIENT_ADVANCE"
        | "S3_NEEDS_REVIEW"
        | "S4_PREREQUISITE_GATE_BLOCK";
    title: string;
    description: string;
    attempts: readonly DemoAttemptInput[];
    expectedEvidenceBySkill: Record<
        string,
        { total: number; correct: number; incorrect: number }
    >;
    /**
     * Kết quả mong đợi dùng để phối hợp chốt với Đạt khi tích hợp LEARN-01 & ADAPT-01.
     */
    expectedMasteryBySkill: Record<string, MasteryStatus>;
    expectedAdaptiveDecision: {
        allowedActions: readonly PolicyAction[];
        targetSkillId: string | null;
        blocksNextLesson: boolean;
        rationale: string;
    };
    baselineComparison: FixedOrderBaselineComparison;
}

const { lessons, skills, questions } = DEMO_SEED_DATA;

/**
 * Baseline thứ tự bài học cố định (position 1 -> 2 -> 3):
 * luôn gợi ý bài kế tiếp theo position tăng dần, bỏ qua kết quả đúng/sai và đồ thị tiên quyết.
 */
export function getFixedOrderNextLesson(
    orderedLessons: ReadonlyArray<{ id: string; position: number }>,
    currentPosition: number,
): { id: string; position: number } | null {
    const sorted = [...orderedLessons].sort((a, b) => a.position - b.position);
    return sorted.find((lesson) => lesson.position > currentPosition) ?? null;
}

function makeAttempt(
    q: (typeof questions)[keyof typeof questions],
    skillKey: string,
    chooseCorrect: boolean,
): DemoAttemptInput {
    return {
        lessonId: q.lessonId,
        questionId: q.id,
        questionVersionId: q.versionId,
        skillId: q.skillId,
        skillKey,
        selectedOptionId: chooseCorrect ? q.answerKey : q.wrongOptionId,
        expectedIsCorrect: chooseCorrect,
    };
}

export const DEMO_ADAPTIVE_SCENARIOS: readonly AdaptiveDemoScenario[] = [
    {
        id: "S1_INSUFFICIENT_DATA",
        title: "Kỹ năng chưa đủ dữ liệu (insufficient_data)",
        description:
            "Người học mở Bài 1 và chỉ nộp 1 lượt trả lời đúng ở KC-LL-01 qua QUIZ-02; các kỹ năng khác chưa có lượt nào.",
        attempts: [makeAttempt(questions.nodeQuestion, skills.nodePointer.skillKey, true)],
        expectedEvidenceBySkill: {
            [skills.nodePointer.id]: { total: 1, correct: 1, incorrect: 0 },
            [skills.traversal.id]: { total: 0, correct: 0, incorrect: 0 },
            [skills.headInsertion.id]: { total: 0, correct: 0, incorrect: 0 },
        },
        expectedMasteryBySkill: {
            [skills.nodePointer.id]: "insufficient_data",
            [skills.traversal.id]: "insufficient_data",
            [skills.headInsertion.id]: "insufficient_data",
        },
        expectedAdaptiveDecision: {
            allowedActions: ["practice_skill", "continue_learning"],
            targetSkillId: skills.nodePointer.id,
            blocksNextLesson: true,
            rationale:
                "KC-LL-01 mới có 1 LearningEvent, chưa đủ bằng chứng để kết luận proficient nên cần luyện thêm KC-LL-01 trước khi sang Bài 2.",
        },
        baselineComparison: {
            currentLessonPosition: 1,
            fixedOrderNextLessonPosition: 2,
            fixedOrderNextLessonId: lessons.traversal.id,
            fixedOrderSummary:
                "Thứ tự cố định chuyển thẳng từ Bài 1 sang Bài 2 dù mới có 1 bằng chứng.",
            adaptiveSummary:
                "Học thích ứng giữ người học luyện thêm KC-LL-01 để thu thập đủ dữ liệu trước khi mở Bài 2.",
            differsFromFixedOrder: true,
        },
    },
    {
        id: "S2_PROFICIENT_ADVANCE",
        title: "Kỹ năng học đủ (proficient) và được phép chuyển bài",
        description:
            "Người học nộp đúng toàn bộ 3 câu hỏi của Bài 1 (KC-LL-01) qua QUIZ-02 để đạt đủ bằng chứng nắm vững kỹ năng tiên quyết.",
        attempts: [
            makeAttempt(questions.nodeQuestion, skills.nodePointer.skillKey, true),
            makeAttempt(questions.nodeNullTailQuestion, skills.nodePointer.skillKey, true),
            makeAttempt(questions.nodeHeadEmptyQuestion, skills.nodePointer.skillKey, true),
        ],
        expectedEvidenceBySkill: {
            [skills.nodePointer.id]: { total: 3, correct: 3, incorrect: 0 },
            [skills.traversal.id]: { total: 0, correct: 0, incorrect: 0 },
            [skills.headInsertion.id]: { total: 0, correct: 0, incorrect: 0 },
        },
        expectedMasteryBySkill: {
            [skills.nodePointer.id]: "proficient",
            [skills.traversal.id]: "insufficient_data",
            [skills.headInsertion.id]: "insufficient_data",
        },
        expectedAdaptiveDecision: {
            allowedActions: ["next_lesson", "continue_learning", "practice_skill"],
            targetSkillId: skills.traversal.id,
            blocksNextLesson: false,
            rationale:
                "KC-LL-01 đã đạt proficient nên điều kiện tiên quyết của KC-LL-02 được thỏa mãn; hệ thống cho phép chuyển sang Bài 2 (Traversal).",
        },
        baselineComparison: {
            currentLessonPosition: 1,
            fixedOrderNextLessonPosition: 2,
            fixedOrderNextLessonId: lessons.traversal.id,
            fixedOrderSummary: "Thứ tự cố định chuyển từ Bài 1 sang Bài 2.",
            adaptiveSummary:
                "Học thích ứng cũng cho phép chuyển sang Bài 2 (KC-LL-02) vì tiên quyết KC-LL-01 đã đạt proficient.",
            differsFromFixedOrder: false,
        },
    },
    {
        id: "S3_NEEDS_REVIEW",
        title: "Kỹ năng cần ôn (needs_review) sau khi đã vững tiên quyết",
        description:
            "Người học đã vững KC-LL-01 (3/3 đúng), chuyển sang Bài 2 nhưng trả lời sai cả 3 câu của KC-LL-02 qua QUIZ-02.",
        attempts: [
            makeAttempt(questions.nodeQuestion, skills.nodePointer.skillKey, true),
            makeAttempt(questions.nodeNullTailQuestion, skills.nodePointer.skillKey, true),
            makeAttempt(questions.nodeHeadEmptyQuestion, skills.nodePointer.skillKey, true),
            makeAttempt(questions.traversalQuestion, skills.traversal.skillKey, false),
            makeAttempt(questions.traversalStepQuestion, skills.traversal.skillKey, false),
            makeAttempt(questions.traversalComplexityQuestion, skills.traversal.skillKey, false),
        ],
        expectedEvidenceBySkill: {
            [skills.nodePointer.id]: { total: 3, correct: 3, incorrect: 0 },
            [skills.traversal.id]: { total: 3, correct: 0, incorrect: 3 },
            [skills.headInsertion.id]: { total: 0, correct: 0, incorrect: 0 },
        },
        expectedMasteryBySkill: {
            [skills.nodePointer.id]: "proficient",
            [skills.traversal.id]: "needs_review",
            [skills.headInsertion.id]: "insufficient_data",
        },
        expectedAdaptiveDecision: {
            allowedActions: ["review_skill", "practice_skill"],
            targetSkillId: skills.traversal.id,
            blocksNextLesson: true,
            rationale:
                "KC-LL-01 đã vững nhưng KC-LL-02 rơi vào trạng thái needs_review (0/3 đúng), nên chặn chuyển sang Bài 3 (KC-LL-03) và đề xuất ôn/luyện KC-LL-02.",
        },
        baselineComparison: {
            currentLessonPosition: 2,
            fixedOrderNextLessonPosition: 3,
            fixedOrderNextLessonId: lessons.headInsertion.id,
            fixedOrderSummary:
                "Thứ tự cố định vẫn đẩy người học sang Bài 3 (Head Insertion) dù sai 0/3 ở Bài 2.",
            adaptiveSummary:
                "Học thích ứng chặn sang Bài 3 và đề xuất ôn/luyện đúng kỹ năng KC-LL-02 (Traversal).",
            differsFromFixedOrder: true,
        },
    },
    {
        id: "S4_PREREQUISITE_GATE_BLOCK",
        title: "Chặn bài tiếp theo khi còn thiếu kỹ năng tiên quyết gốc",
        description:
            "Người học làm sai 3/3 câu của kỹ năng nền KC-LL-01 và tiếp tục làm sai ở Bài 2 (KC-LL-02). Hệ thống phải chặn tiến tiếp và đưa về ôn đúng kỹ năng tiên quyết KC-LL-01.",
        attempts: [
            makeAttempt(questions.nodeQuestion, skills.nodePointer.skillKey, false),
            makeAttempt(questions.nodeNullTailQuestion, skills.nodePointer.skillKey, false),
            makeAttempt(questions.nodeHeadEmptyQuestion, skills.nodePointer.skillKey, false),
            makeAttempt(questions.traversalQuestion, skills.traversal.skillKey, false),
        ],
        expectedEvidenceBySkill: {
            [skills.nodePointer.id]: { total: 3, correct: 0, incorrect: 3 },
            [skills.traversal.id]: { total: 1, correct: 0, incorrect: 1 },
            [skills.headInsertion.id]: { total: 0, correct: 0, incorrect: 0 },
        },
        expectedMasteryBySkill: {
            [skills.nodePointer.id]: "needs_review",
            [skills.traversal.id]: "insufficient_data",
            [skills.headInsertion.id]: "insufficient_data",
        },
        expectedAdaptiveDecision: {
            allowedActions: ["review_skill", "practice_skill"],
            targetSkillId: skills.nodePointer.id,
            blocksNextLesson: true,
            rationale:
                "KC-LL-01 là kỹ năng tiên quyết của KC-LL-02 (và gián tiếp của KC-LL-03) nhưng đang needs_review. Hệ thống chặn chuyển bài và yêu cầu ôn/luyện KC-LL-01 trước.",
        },
        baselineComparison: {
            currentLessonPosition: 2,
            fixedOrderNextLessonPosition: 3,
            fixedOrderNextLessonId: lessons.headInsertion.id,
            fixedOrderSummary:
                "Thứ tự cố định tiếp tục gợi ý Bài 3 (Head Insertion) bất chấp lỗ hổng từ Bài 1.",
            adaptiveSummary:
                "Học thích ứng chặn bài tiếp theo và kéo người học về ôn đúng kỹ năng tiên quyết gốc KC-LL-01 (Node & Pointer).",
            differsFromFixedOrder: true,
        },
    },
] as const;
