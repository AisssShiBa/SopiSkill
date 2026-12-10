import type { LearnerStateDTO } from "@sopiskill/shared";

import {
    calculateMastery,
    masteryModelType,
    masteryModelVersion,
    masteryWindowSize,
} from "../algorithms/rule-mastery.js";
import { AppError } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";

function recentEvidence(userId: string) {
    return {
        where: { userId },
        orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
        take: masteryWindowSize,
        select: { isCorrect: true, occurredAt: true },
    } as const satisfies Parameters<typeof prisma.learningEvent.findMany>[0];
}

export async function updateLearnerSkillState(
    db: Pick<typeof prisma, "learningEvent" | "learnerSkillState">,
    userId: string,
    skillId: string,
): Promise<void> {
    const evidence = recentEvidence(userId);
    const events = await db.learningEvent.findMany({
        ...evidence,
        where: { ...evidence.where, skillId },
    });
    const state = {
        status: calculateMastery(events),
        modelType: masteryModelType,
        modelVersion: masteryModelVersion,
    };
    await db.learnerSkillState.upsert({
        where: { userId_skillId: { userId, skillId } },
        create: { userId, skillId, ...state },
        update: state,
    });
}

export async function getCourseLearnerState(userId: string, courseId: string): Promise<LearnerStateDTO> {
    return prisma.$transaction(
        (tx) => readCourseLearnerState(tx, userId, courseId),
        { isolationLevel: "RepeatableRead" },
    );
}

export async function readCourseLearnerState(
    db: Pick<typeof prisma, "course">,
    userId: string,
    courseId: string,
): Promise<LearnerStateDTO> {
    const course = await db.course.findFirst({
        where: { id: courseId, ownerId: userId },
        select: {
            id: true,
            createdAt: true,
            skills: {
                orderBy: { skillKey: "asc" },
                select: {
                    id: true,
                    skillKey: true,
                    name: true,
                    learnerSkillStates: {
                        where: { userId, modelType: masteryModelType, modelVersion: masteryModelVersion },
                        select: { status: true, updatedAt: true },
                    },
                    learningEvents: recentEvidence(userId),
                },
            },
        },
    });

    if (!course) {
        throw new AppError(404, "COURSE_NOT_FOUND", "Không tìm thấy khóa học");
    }

    return {
        courseId: course.id,
        modelType: masteryModelType,
        modelVersion: masteryModelVersion,
        skills: course.skills.map(({ id, skillKey, name, learnerSkillStates, learningEvents }) => {
            const [state] = learnerSkillStates;
            return {
                skillId: id,
                skillKey,
                name,
                status: state?.status ?? calculateMastery(learningEvents),
                updatedAt: (state?.updatedAt ?? learningEvents[0]?.occurredAt ?? course.createdAt).toISOString(),
            };
        }),
    };
}
