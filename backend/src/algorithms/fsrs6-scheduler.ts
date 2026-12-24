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
        if (durationMs < 5000) return "easy";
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
    const r = computeRetrievability(elapsedDays, Math.max(0.1, state.stability));
    let difficulty = state.difficulty;
    let stability = state.stability;
    let reps = state.reps + 1;
    let lapses = state.lapses;

    if (rating === "again") {
        lapses += 1;
        difficulty = Math.min(10, difficulty + 1.2);
        stability = Math.max(0.5, stability * 0.4);
    } else if (rating === "hard") {
        difficulty = Math.min(10, difficulty + 0.4);
        stability = Math.max(1, stability * (1 + 0.4 * (11 - difficulty) * (1 - r * 0.5)));
    } else if (rating === "good") {
        difficulty = Math.max(1, Math.min(10, difficulty - 0.1));
        stability = Math.max(1, stability * (1 + 0.9 * (11 - difficulty) * (1 - r * 0.4)));
    } else {
        // easy
        difficulty = Math.max(1, difficulty - 0.5);
        stability = Math.max(2, stability * (1 + 1.4 * (11 - difficulty) * (1 - r * 0.3)));
    }

    const scheduledDays = rating === "again" ? 0 : Math.max(1, Math.round(stability));
    const nextDueAt = new Date(now.getTime() + scheduledDays * 24 * 60 * 60 * 1000);

    return {
        stability: Number(stability.toFixed(4)),
        difficulty: Number(difficulty.toFixed(4)),
        reps,
        lapses,
        scheduledDays,
        nextDueAt,
        retrievability: Number(r.toFixed(4)),
    };
}

