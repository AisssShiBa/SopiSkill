import { calculateMastery, masteryModelVersion } from "../algorithms/rule-mastery.js";
import { updateBayesianMastery, type BayesianPrior } from "../algorithms/bayesian-mastery.js";
import { computeRetrievability } from "../algorithms/fsrs6-scheduler.js";

// Mặc định chỉ mô phỏng. --history đọc lịch sử, không ghi trạng thái hoặc in ID.
const scenarios = [
    { name: "beginner", probability: 0.4 },
    { name: "experienced", probability: 0.9 },
    { name: "fast", probability: 0.9, durationMs: 1000 },
    { name: "assisted", probability: 0.9, hintsUsed: 2 },
    { name: "errors", probability: 0 },
    { name: "after30days", probability: 0.9, delayDays: 30 },
];

function simulate(scenario: typeof scenarios[number], seed: number) {
    const history: { isCorrect: boolean }[] = [];
    let prior: BayesianPrior = { alpha: 1, beta: 1.5, effectiveEvidence: 0 };
    let changes = 0;
    let state = seed;
    for (let i = 0; i < 20; i++) {
        // Giữ cùng chuỗi số để cô lập tác động của tốc độ, gợi ý và độ trễ.
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        const isCorrect = state / 2 ** 32 < scenario.probability;
        const before = calculateMastery(history);
        history.unshift({ isCorrect });
        if (calculateMastery(history) !== before) changes++;
        prior = updateBayesianMastery(prior, {
            isCorrect, hintsUsed: scenario.hintsUsed ?? 0, durationMs: scenario.durationMs ?? 10000,
        });
    }
    return {
        seed, name: scenario.name, correct: history.filter(e => e.isCorrect).length,
        rule: calculateMastery(history), changes,
        pHat: Number((prior.alpha / (prior.alpha + prior.beta)).toFixed(4)),
        recall: Number(computeRetrievability(scenario.delayDays ?? 0, 5).toFixed(4)),
    };
}

const initial = { alpha: 1, beta: 1.5, effectiveEvidence: 0 };
function isolate(correct: boolean[], decay = 1, hintsUsed = 0, durationMs = 10000) {
    let prior = initial;
    for (const isCorrect of correct) {
        prior = updateBayesianMastery({
            alpha: initial.alpha + (prior.alpha - initial.alpha) * decay,
            beta: initial.beta + (prior.beta - initial.beta) * decay,
            effectiveEvidence: prior.effectiveEvidence * decay,
        }, { isCorrect, hintsUsed, durationMs });
    }
    return Number((prior.alpha / (prior.alpha + prior.beta)).toFixed(4));
}

async function replayHistory() {
    const { prisma } = await import("../lib/prisma.js");
    try {
        const events = await prisma.learningEvent.findMany({
            where: { user: { email: { not: { endsWith: "@sopiskill.local" } } } },
            orderBy: [{ occurredAt: "asc" }, { id: "asc" }],
            select: {
                userId: true, skillId: true, mappingVersionId: true, isCorrect: true,
                hintsUsed: true, attempt: { select: { durationMs: true } },
            },
        });
        const groups = new Map<string, { prior: BayesianPrior; recent: boolean[] }>();
        const states = new Map<string, number>();
        let comparisons = 0;
        let squaredError = 0;
        for (const event of events) {
            const key = [event.userId, event.skillId, event.mappingVersionId].join("/");
            const group = groups.get(key) ?? { prior: initial, recent: [] as boolean[] };
            // Predict before looking at this answer and keep rule-v1 categorical.
            if (group.recent.length >= 3) {
                const prediction = group.prior.alpha / (group.prior.alpha + group.prior.beta);
                squaredError += (prediction - Number(event.isCorrect)) ** 2;
                comparisons++;
            }
            group.prior = updateBayesianMastery(group.prior, {
                isCorrect: event.isCorrect, hintsUsed: event.hintsUsed, durationMs: event.attempt.durationMs,
            });
            group.recent = [event.isCorrect, ...group.recent.slice(0, 4)];
            groups.set(key, group);
        }
        for (const { recent } of groups.values()) {
            const status = calculateMastery(recent.map(isCorrect => ({ isCorrect })));
            states.set(status, (states.get(status) ?? 0) + 1);
        }
        return {
            simulated: false, excludedDemoDomain: "sopiskill.local", events: events.length,
            missingDuration: events.filter(e => e.attempt.durationMs === null).length,
            ruleStates: Object.fromEntries(states), comparisons,
            bayesianBrier: comparisons ? squaredError / comparisons : null,
        };
    } finally {
        await prisma.$disconnect();
    }
}

const sequence = [true, true, true, false];
console.log(JSON.stringify(process.argv.includes("--history") ? await replayHistory() : {
    simulated: true, baseline: masteryModelVersion, attemptsPerScenario: 20, assumedStabilityDays: 5,
    isolated: {
        baseline: isolate(sequence), decay: isolate(sequence, 0.92),
        extraError: isolate([...sequence, false]), twoHints: isolate(sequence, 1, 2),
        fast: isolate(sequence, 1, 0, 1000),
    },
    results: [17, 42, 2026].flatMap(seed => scenarios.map(scenario => simulate(scenario, seed))),
}, null, 2));
