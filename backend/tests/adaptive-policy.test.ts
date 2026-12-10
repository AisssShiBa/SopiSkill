import type { MasteryStatus } from "@sopiskill/shared";
import { describe, expect, it } from "vitest";

import { recommendNextAction } from "../src/algorithms/adaptive-policy.js";

const node = (status: MasteryStatus) => ({ skillId: "node", name: "Hiểu Node", status });
const traversal = (status: MasteryStatus) => ({ skillId: "traversal", name: "Duyệt danh sách", status });
const prerequisite = { skillId: "traversal", prerequisiteSkillId: "node" };
const insertion = { skillId: "insertion", name: "Chèn phần tử", status: "insufficient_data" } as const;
const prerequisiteChain = [
    prerequisite,
    { skillId: insertion.skillId, prerequisiteSkillId: "traversal" },
];

describe("adaptive-v1", () => {
    it("cần ôn nền tảng trước khi luyện kỹ năng đang bị chặn", () => {
        expect(recommendNextAction([node("needs_review"), traversal("learning")], [prerequisite]))
            .toMatchObject({ action: "review_skill", targetSkillId: "node", reasonCode: "RECENT_ERRORS" });
    });

    it("luyện kỹ năng sau khi đã đủ điều kiện tiên quyết", () => {
        expect(recommendNextAction([node("proficient"), traversal("learning")], [prerequisite]))
            .toMatchObject({ action: "practice_skill", targetSkillId: "traversal" });
    });

    it("chỉ gợi ý chuyển sang kỹ năng mới khi kỹ năng tiên quyết đã thành thạo", () => {
        expect(recommendNextAction([node("insufficient_data"), traversal("insufficient_data")], [prerequisite]))
            .toMatchObject({ action: "mini_pretest", targetSkillId: "node" });
        expect(recommendNextAction([node("proficient"), traversal("insufficient_data")], [prerequisite]))
            .toMatchObject({ action: "next_lesson", targetSkillId: "traversal", reasonCode: "PREREQUISITES_MASTERED" });
    });

    it("quay lại kỹ năng nền thiếu dữ liệu dù kỹ năng ở giữa đã thành thạo", () => {
        expect(recommendNextAction(
            [node("insufficient_data"), traversal("proficient"), insertion],
            prerequisiteChain,
        )).toMatchObject({ action: "mini_pretest", targetSkillId: "node" });
    });

    it("gợi ý chèn phần tử khi cả hai kỹ năng tiên quyết đều thành thạo", () => {
        expect(recommendNextAction(
            [node("proficient"), traversal("proficient"), insertion],
            prerequisiteChain,
        )).toMatchObject({
            action: "next_lesson", targetSkillId: insertion.skillId, reasonCode: "PREREQUISITES_MASTERED",
        });
    });

    it("ưu tiên ôn hơn luyện và giữ thứ tự skillKey khi hòa", () => {
        expect(recommendNextAction([node("learning"), traversal("needs_review")], []))
            .toMatchObject({ action: "review_skill", targetSkillId: "traversal" });
        expect(recommendNextAction([node("needs_review"), traversal("needs_review")], []))
            .toMatchObject({ action: "review_skill", targetSkillId: "node" });
    });

    it("khóa không có kỹ năng chưa có gợi ý", () => {
        expect(recommendNextAction([], [])).toBeNull();
    });

    it("cho phép học tiếp sau khi thành thạo cả khóa", () => {
        expect(recommendNextAction([node("proficient"), traversal("proficient")], [prerequisite]))
            .toMatchObject({ action: "continue_learning", targetSkillId: null });
    });
});
