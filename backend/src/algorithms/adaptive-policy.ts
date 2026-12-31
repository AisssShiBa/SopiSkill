import type { LearnerSkillItemDTO, PolicyDecisionDTO, PrerequisiteEdgeDTO } from "@sopiskill/shared";

type SkillStatus = Pick<LearnerSkillItemDTO, "skillId" | "name" | "status">;
type Recommendation = Pick<PolicyDecisionDTO, "action" | "targetSkillId" | "reasonCode" | "message">;

export const adaptivePolicyVersion = "adaptive-memory-v1";

function prerequisiteStatus(skillsByKey: readonly SkillStatus[], prerequisites: readonly PrerequisiteEdgeDTO[]) {
    const statusBySkill = new Map(skillsByKey.map(({ skillId, status }) => [skillId, status]));
    const blocked = new Set<string>();
    const hasPrerequisites = new Set<string>();
    const dependentsBySkill = new Map<string, string[]>();
    for (const { skillId, prerequisiteSkillId } of prerequisites) {
        hasPrerequisites.add(skillId);
        const dependents = dependentsBySkill.get(prerequisiteSkillId) ?? [];
        dependents.push(skillId);
        dependentsBySkill.set(prerequisiteSkillId, dependents);
        if (statusBySkill.get(prerequisiteSkillId) !== "proficient") {
            blocked.add(skillId);
        }
    }

    // Một kỹ năng bị chặn cũng chặn các kỹ năng phụ thuộc vào nó.
    const blockedQueue = [...blocked];
    for (let index = 0; index < blockedQueue.length; index++) {
        for (const dependent of dependentsBySkill.get(blockedQueue[index]) ?? []) {
            if (!blocked.has(dependent)) {
                blocked.add(dependent);
                blockedQueue.push(dependent);
            }
        }
    }

    return { blocked, hasPrerequisites };
}

export function recommendNextAction(
    skillsByKey: readonly SkillStatus[],
    prerequisites: readonly PrerequisiteEdgeDTO[],
): Recommendation | null {
    if (skillsByKey.length === 0) return null;

    const { blocked, hasPrerequisites } = prerequisiteStatus(skillsByKey, prerequisites);
    const eligible = skillsByKey.filter(({ skillId }) => !blocked.has(skillId));
    const review = eligible.find(({ status }) => status === "needs_review");
    if (review) {
        return {
            action: "review_skill", targetSkillId: review.skillId, reasonCode: "RECENT_ERRORS",
            message: `Nên ôn lại ${review.name} vì hai lượt làm gần nhất đều sai.`,
        };
    }

    const practice = eligible.find(({ status }) => status === "learning");
    if (practice) {
        return {
            action: "practice_skill", targetSkillId: practice.skillId, reasonCode: "WEAK_SKILL_PREREQUISITES_MET",
            message: `Bạn đã đủ điều kiện để luyện thêm ${practice.name}.`,
        };
    }

    const next = eligible.find(({ skillId, status }) =>
        status === "insufficient_data" && hasPrerequisites.has(skillId),
    );
    if (next) {
        return {
            action: "next_lesson", targetSkillId: next.skillId, reasonCode: "PREREQUISITES_MASTERED",
            message: `Bạn đã thành thạo các kỹ năng cần học trước ${next.name}.`,
        };
    }

    const pretest = eligible.find(({ status }) => status === "insufficient_data");
    if (pretest) {
        return {
            action: "mini_pretest", targetSkillId: pretest.skillId, reasonCode: "SKILL_EVIDENCE_NEEDED",
            message: `Hãy làm thêm câu hỏi về ${pretest.name} để có đủ dữ liệu đánh giá.`,
        };
    }

    if (skillsByKey.every(({ status }) => status === "proficient")) {
        return {
            action: "continue_learning", targetSkillId: null, reasonCode: "ALL_SKILLS_PROFICIENT",
            message: "Bạn đã thành thạo các kỹ năng trong khóa học. Có thể tiếp tục học.",
        };
    }

    return null;
}

interface ReviewEvidence {
    skillId: string;
    dueAt: Date;
    openMistake: boolean;
    retrievability: number | null;
}

// Sau khi lọc tiên quyết, ưu tiên ôn thẻ đến hạn rồi mới dùng thứ tự adaptive-v1.
export function recommendWithMemory(
    skillsByKey: readonly SkillStatus[],
    prerequisites: readonly PrerequisiteEdgeDTO[],
    cards: readonly ReviewEvidence[],
    now: Date,
) {
    const { blocked } = prerequisiteStatus(skillsByKey, prerequisites);
    const order = new Map(skillsByKey.map(({ skillId }, index) => [skillId, index]));
    const due = cards.filter(card =>
        card.dueAt <= now && order.has(card.skillId) && !blocked.has(card.skillId));
    const mistakes = due.filter(card => card.openMistake);
    const candidates = mistakes.length ? mistakes : due;
    if (!candidates.length) return recommendNextAction(skillsByKey, prerequisites);

    // Khi thiếu độ nhớ, dùng cùng tiêu chí thời hạn cho toàn bộ nhóm để giữ thứ tự nhất quán.
    const known = candidates.every(card => card.retrievability !== null);
    candidates.sort((a, b) =>
        (known ? a.retrievability! - b.retrievability! : 0)
        || a.dueAt.getTime() - b.dueAt.getTime()
        || order.get(a.skillId)! - order.get(b.skillId)!);
    const first = candidates[0];
    return {
        action: "review_skill" as const,
        targetSkillId: first.skillId,
        reasonCode: first.openMistake ? "OPEN_MISTAKE_DUE" : "REVIEW_DUE",
        message: first.openMistake ? "Đã đến lúc ôn lại câu từng làm sai." : "Thẻ ôn tập đã đến hạn.",
    };
}
