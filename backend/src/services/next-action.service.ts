import type { PolicyDecisionDTO } from "@sopiskill/shared";

import { adaptivePolicyVersion, recommendNextAction } from "../algorithms/adaptive-policy.js";
import { validateSkillDag } from "../algorithms/skill-dag.js";
import { AppError } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";
import { readCourseLearnerState } from "./learner-state.service.js";

const newestDecision = [{ createdAt: "desc" }, { id: "desc" }] as const;

export async function saveNextAction(
    db: Pick<typeof prisma, "course" | "skillPrerequisite" | "policyDecision">,
    userId: string,
    courseId: string,
    mappingVersionId: string,
): Promise<void> {
    const { skills } = await readCourseLearnerState(db, userId, courseId);
    const prerequisites = await db.skillPrerequisite.findMany({
        where: { mappingVersionId },
        select: { skillId: true, prerequisiteSkillId: true },
    });
    const graph = validateSkillDag(skills.map(({ skillId }) => skillId), prerequisites);
    if (!graph.valid) {
        throw new Error(`Invalid approved skill mapping ${mappingVersionId}: ${graph.reason}`);
    }

    const recommendation = recommendNextAction(skills, prerequisites);
    if (!recommendation) return;

    const previous = await db.policyDecision.findFirst({
        where: { userId, courseId },
        orderBy: [...newestDecision],
        select: { createdAt: true },
    });
    // Giữ thứ tự quyết định nhất quán kể cả khi hai lượt nộp có cùng mili-giây.
    const createdAt = new Date(Math.max(Date.now(), (previous?.createdAt.getTime() ?? 0) + 1));
    await db.policyDecision.create({
        data: { ...recommendation, userId, courseId, policyVersion: adaptivePolicyVersion, createdAt },
    });
}

export async function getNextAction(userId: string, courseId: string): Promise<PolicyDecisionDTO | null> {
    const course = await prisma.$transaction((tx) => tx.course.findFirst({
        where: { id: courseId, ownerId: userId },
        select: {
            id: true,
            policyDecisions: {
                where: { userId },
                orderBy: [...newestDecision],
                take: 1,
                select: {
                    id: true, action: true, targetSkillId: true, reasonCode: true,
                    message: true, policyVersion: true, createdAt: true,
                },
            },
        },
    }), { isolationLevel: "RepeatableRead" });

    if (!course) {
        throw new AppError(404, "COURSE_NOT_FOUND", "Không tìm thấy khóa học");
    }

    const [decision] = course.policyDecisions;
    if (!decision) return null;

    return {
        ...decision,
        courseId: course.id,
        message: decision.message ?? "",
        createdAt: decision.createdAt.toISOString(),
    };
}
