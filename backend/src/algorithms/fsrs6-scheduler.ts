export type FsrsRating = "again" | "hard" | "good" | "easy";

export interface FsrsState {
    stability: number;
    difficulty: number;
    reps: number;
    lapses: number;
}

export interface FsrsScheduleResult extends FsrsState {
    scheduledDays: number;
    nextDueAt: Date;
    retrievability: number;
}

const W20 = 0.5;
const FACTOR = Math.pow(0.9, -1 / W20) - 1;

/**
 * FSRS-6 power-law retrievability R(t, S) = (1 + factor * t / S)^(-w20).
 */
export function computeRetrievability(elapsedDays: number, stability: number): number {
    if (stability <= 0) return 0;
    const t = Math.max(0, elapsedDays);
    return Math.pow(1 + FACTOR * (t / stability), -W20);
}

export function deriveFsrsRating(isCorrect: boolean, durationMs?: number | null): FsrsRating {
    if (!isCorrect) return "again";
    if (typeof durationMs === "number" && durationMs > 0) {
        if (durationMs >= 1500 && durationMs <= 8000) return "easy";
        if (durationMs > 25000) return "hard";
    }
    return "good";
}

export function scheduleFsrs6Review(
    state: FsrsState,
    rating: FsrsRating,
    now: Date = new Date(),
    elapsedDays = 1,
): FsrsScheduleResult {
    const grade = { again: 1, hard: 2, good: 3, easy: 4 }[rating];
    const s = Math.max(0.1, state.stability);
    const d = clamp(state.difficulty, 1, 10);
    const initial = state.reps === 0;
    const forgot = rating === "again";
    const r = initial ? 1 : Math.max(0.01, computeRetrievability(elapsedDays, s));
    const initialDifficulty = (g: number) => clamp(7.1949 - Math.exp(0.5345 * (g - 1)) + 1, 1, 10);
    const adjusted = d - 1.4604 * (grade - 3) * (10 - d) / 9;
    const difficulty = initial ? initialDifficulty(grade)
        : clamp(0.0046 * initialDifficulty(4) + 0.9954 * adjusted, 1, 10);

    let stability: number;
    if (initial) {
        // Giới hạn kỳ đầu ở 8 ngày theo lịch tham chiếu.
        stability = { again: 0.40255, hard: 1.18385, good: 3.173, easy: 8 }[rating];
    } else if (elapsedDays < 1) {
        const sameDay = s * Math.exp(0.51655 * (grade - 3 + 0.6621)) * s ** -0.0658;
        stability = forgot ? Math.max(0.25, Math.min(0.6 * s, sameDay))
            : clamp(Math.max(s, sameDay), 0.4, 365);
    } else if (forgot) {
        const reduced = 1.9395 * d ** -0.11 * ((s + 1) ** 0.29605 - 1) * Math.exp(2.2698 * (1 - r));
        stability = Math.max(0.25, Math.min(s, reduced));
    } else {
        const bonus = rating === "hard" ? 0.2315 : rating === "easy" ? 2.9898 : 1;
        const gain = Math.exp(1.54575) * (11 - d) * s ** -0.1192 * Math.expm1(1.01925 * (1 - r)) * bonus;
        stability = clamp(s * (1 + gain), 0.4, 365);
    }

    // scheduledDays lưu số ngày trọn vẹn. nextDueAt giữ độ chính xác đến giờ.
    const hours = forgot
        ? (initial ? 4 : clamp(Math.round(stability * 12), 4, 24))
        : clamp(Math.round(stability * 24), 12, 365 * 24);
    return {
        stability, difficulty,
        reps: state.reps + 1,
        lapses: state.lapses + Number(forgot),
        scheduledDays: Math.floor(hours / 24),
        nextDueAt: new Date(now.getTime() + hours * 3_600_000),
        retrievability: r,
    };
}

function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}
