export interface BayesianObservationInput {
    isCorrect: boolean;
    durationMs?: number | null;
    hintsUsed?: number;
    solutionRevealed?: boolean;
}

export interface BayesianPrior {
    alpha: number;
    beta: number;
    effectiveEvidence: number;
}

export interface BayesianPosterior extends BayesianPrior {
    pHat: number;
    yEff: number;
    weight: number;
}

/**
 * Computes effective observation y_eff in [0, 1] and weight w,
 * filtering out rapid guessing (<2000ms) and discounting hints/revealed solutions.
 */
export function computeEffectiveObservation(input: BayesianObservationInput): {
    yEff: number;
    weight: number;
} {
    if (input.solutionRevealed) {
        return { yEff: 0, weight: input.isCorrect ? 0.2 : 1.0 };
    }

    const hints = Math.max(0, input.hintsUsed ?? 0);
    const hintDiscount = Math.pow(0.8, hints);
    const isRapidGuess =
        input.isCorrect &&
        typeof input.durationMs === "number" &&
        input.durationMs >= 0 &&
        input.durationMs < 2000;

    const weight = isRapidGuess ? Math.min(0.25, hintDiscount) : hintDiscount;
    const yEff = input.isCorrect ? 1.0 : 0.0;
    return { yEff, weight };
}

/**
 * Updates Beta-Binomial posterior (alpha, beta) and returns estimated mastery p_hat.
 */
export function updateBayesianMastery(
    prior: BayesianPrior,
    observation: BayesianObservationInput,
): BayesianPosterior {
    const { yEff, weight } = computeEffectiveObservation(observation);
    const alpha = prior.alpha + weight * yEff;
    const beta = prior.beta + weight * (1 - yEff);
    const effectiveEvidence = prior.effectiveEvidence + weight;
    const pHat = alpha / (alpha + beta);
    return {
        alpha,
        beta,
        effectiveEvidence,
        pHat,
        yEff,
        weight,
    };
}

