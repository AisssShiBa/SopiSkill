import type { MasteryStatus } from "@sopiskill/shared";

export const masteryModelType = "rule_based";
export const masteryModelVersion = "rule-v1";
export const masteryWindowSize = 5;

export function calculateMastery(
    eventsNewestFirst: readonly { isCorrect: boolean }[],
): MasteryStatus {
    const recent = eventsNewestFirst.slice(0, masteryWindowSize);
    if (recent.length < 3) {
        return "insufficient_data";
    }
    if (!recent[0].isCorrect && !recent[1].isCorrect) {
        return "needs_review";
    }

    const correct = recent.filter((event) => event.isCorrect).length;
    return correct * 5 >= recent.length * 4 ? "proficient" : "learning";
}
