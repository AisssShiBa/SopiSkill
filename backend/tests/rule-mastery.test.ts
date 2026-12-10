import { describe, expect, it } from "vitest";

import { calculateMastery } from "../src/algorithms/rule-mastery.js";

describe("rule-v1 với lượt mới nhất đứng đầu", () => {
    it.each([
        ["chưa làm", [], "insufficient_data"],
        ["dưới ngưỡng tối thiểu", [false, false], "insufficient_data"],
        ["đúng cả ba lượt", [true, true, true], "proficient"],
        ["dưới ngưỡng thành thạo", [true, true, true, false], "learning"],
        ["đúng 80%", [true, true, true, true, false], "proficient"],
        ["hai lượt mới nhất sai", [false, false, true, true, true], "needs_review"],
        ["bỏ qua lượt ngoài năm lượt mới nhất", [true, true, true, true, false, false], "proficient"],
    ])("%s", (_label, answers, status) => {
        expect(calculateMastery(answers.map((isCorrect) => ({ isCorrect })))).toBe(status);
    });
});
