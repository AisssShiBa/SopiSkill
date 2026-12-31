import type { MasteryStatus } from "@sopiskill/shared";
import { describe, expect, it } from "vitest";

import { recommendNextAction, recommendWithMemory } from "../src/algorithms/adaptive-policy.js";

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

describe("chính sách độ nhớ ngoại tuyến", () => {
    const now = new Date(1000);
    const card = { skillId: "insertion", openMistake: true, retrievability: 0.5, dueAt: now };
    it("không vượt điều kiện tiên quyết gián tiếp", () => {
        const skills = [node("learning"), traversal("proficient"), insertion];
        expect(recommendWithMemory(skills, prerequisiteChain, [card], now)?.targetSkillId).toBe("node");
    });
    it("chỉ ưu tiên lỗi khi đến hạn, sau đó xét độ nhớ", () => {
        const skills = [node("proficient"), traversal("proficient"), insertion];
        expect(recommendWithMemory(skills, prerequisiteChain, [card], new Date(999)))
            .toEqual(recommendNextAction(skills, prerequisiteChain));
        const other = { ...card, skillId: "node", openMistake: false, retrievability: 0.1 };
        expect(recommendWithMemory(skills, prerequisiteChain, [other, card], now)?.targetSkillId).toBe("insertion");
        expect(recommendWithMemory(skills, prerequisiteChain, [other, { ...card, openMistake: false }], now)?.targetSkillId).toBe("node");
    });
    it("thiếu độ nhớ thì xét hạn rồi thứ tự skillKey đã sắp xếp", () => {
        const skills = [node("proficient"), traversal("proficient"), insertion];
        const missing = { ...card, skillId: "node", retrievability: null };
        const early = { ...card, dueAt: new Date(900) };
        expect(recommendWithMemory(skills, prerequisiteChain, [early, missing], now)?.targetSkillId).toBe("insertion");
        expect(recommendWithMemory(skills, prerequisiteChain, [card, missing], now)?.targetSkillId).toBe("node");
    });
});
