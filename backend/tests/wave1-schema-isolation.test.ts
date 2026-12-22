import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { prisma } from "../src/lib/prisma.js";

describe("W9 Wave 1 Prisma schema isolation", () => {
  let userAId: string;
  let userBId: string;
  let courseId: string;
  let lessonId: string;
  let questionId: string;
  let questionVersionId: string;
  let mappingVersionId: string;
  let skillId: string;

  beforeAll(async () => {
    userAId = randomUUID();
    userBId = randomUUID();
    courseId = randomUUID();
    lessonId = randomUUID();
    questionId = randomUUID();
    questionVersionId = randomUUID();
    mappingVersionId = randomUUID();
    skillId = randomUUID();

    await prisma.user.createMany({
      data: [
        { id: userAId, email: `w9-a-${randomUUID()}@sopiskill.test`, passwordHash: "fixture" },
        { id: userBId, email: `w9-b-${randomUUID()}@sopiskill.test`, passwordHash: "fixture" },
      ],
    });
    await prisma.course.create({
      data: { id: courseId, ownerId: userAId, title: "W9 fixture", status: "draft" },
    });
    await prisma.lesson.create({
      data: { id: lessonId, courseId, title: "W9 lesson", position: 1, content: "Fixture" },
    });
    await prisma.skill.create({
      data: { id: skillId, courseId, skillKey: "W9-KC", name: "W9 skill" },
    });
    await prisma.skillMappingVersion.create({
      data: { id: mappingVersionId, courseId, versionNumber: 1, status: "approved", approvedAt: new Date() },
    });
    await prisma.question.create({
      data: { id: questionId, lessonId, status: "active" },
    });
    await prisma.questionVersion.create({
      data: {
        id: questionVersionId,
        questionId,
        versionNumber: 1,
        prompt: "W9 fixture",
        options: [{ id: "a", text: "A" }, { id: "b", text: "B" }],
        answerKey: "a",
      },
    });
  });

  afterAll(async () => {
    await prisma.notification.deleteMany({ where: { userId: { in: [userAId, userBId] } } });
    await prisma.userMilestone.deleteMany({ where: { userId: { in: [userAId, userBId] } } });
    await prisma.userStats.deleteMany({ where: { userId: { in: [userAId, userBId] } } });
    await prisma.quizAttempt.deleteMany({ where: { userId: { in: [userAId, userBId] } } });
    await prisma.generationJob.deleteMany({ where: { userId: { in: [userAId, userBId] } } });
    await prisma.questionSkill.deleteMany({ where: { questionVersionId } });
    await prisma.questionVersion.deleteMany({ where: { id: questionVersionId } });
    await prisma.question.deleteMany({ where: { id: questionId } });
    await prisma.lesson.deleteMany({ where: { id: lessonId } });
    await prisma.skillPrerequisite.deleteMany({ where: { mappingVersionId } });
    await prisma.skill.deleteMany({ where: { id: skillId } });
    await prisma.skillMappingVersion.deleteMany({ where: { id: mappingVersionId } });
    await prisma.course.deleteMany({ where: { id: courseId } });
    await prisma.user.deleteMany({ where: { id: { in: [userAId, userBId] } } });
  });

  it("user_stats has one row per user and is isolated by userId", async () => {
    await prisma.userStats.create({ data: { userId: userAId, totalXp: 10, streakDays: 2 } });
    await prisma.userStats.create({ data: { userId: userBId, totalXp: 20, streakDays: 4 } });

    const a = await prisma.userStats.findUnique({ where: { userId: userAId } });
    const b = await prisma.userStats.findUnique({ where: { userId: userBId } });
    expect(a?.totalXp).toBe(10);
    expect(b?.totalXp).toBe(20);
  });

  it("user_milestones enforces unique (userId, milestoneCode) and allows it across users", async () => {
    await prisma.userMilestone.create({ data: { userId: userAId, milestoneCode: "first_lesson" } });
    await expect(prisma.userMilestone.create({
      data: { userId: userAId, milestoneCode: "first_lesson" },
    })).rejects.toMatchObject({ code: "P2002" });
    await expect(prisma.userMilestone.create({
      data: { userId: userBId, milestoneCode: "first_lesson" },
    })).resolves.toBeTruthy();
  });

  it("notifications list, updateMany, and unread count stay inside A", async () => {
    const now = new Date();
    await prisma.notification.createMany({
      data: [
        { id: randomUUID(), userId: userAId, kind: "review_due", title: "A1", body: "A", createdAt: new Date(now.getTime() - 1000) },
        { id: randomUUID(), userId: userAId, kind: "course_ready", title: "A2", body: "A", createdAt: now },
        { id: randomUUID(), userId: userBId, kind: "milestone", title: "B", body: "B", createdAt: new Date(now.getTime() + 1000) },
      ],
    });

    const aPage = await prisma.notification.findMany({
      where: { userId: userAId },
      orderBy: { createdAt: "desc" },
      take: 20,
      skip: 0,
    });
    expect(aPage).toHaveLength(2);
    expect(aPage.every((item) => item.userId === userAId)).toBe(true);

    const marked = await prisma.notification.updateMany({
      where: { userId: userAId, readAt: null },
      data: { readAt: new Date() },
    });
    expect(marked.count).toBe(2);

    const bUnread = await prisma.notification.count({
      where: { userId: userBId, readAt: null },
    });
    const aUnread = await prisma.notification.count({
      where: { userId: userAId, readAt: null },
    });
    expect(aUnread).toBe(0);
    expect(bUnread).toBe(1);

    const bStillUnread = await prisma.notification.findFirst({ where: { userId: userBId } });
    expect(bStillUnread?.readAt).toBeNull();
  });

  it("old quiz and generation rows receive documented defaults", async () => {
    await prisma.questionSkill.create({
      data: { mappingVersionId, questionVersionId, skillId, isPrimary: true },
    });
    const attempt = await prisma.quizAttempt.create({
      data: {
        userId: userAId,
        questionVersionId,
        mappingVersionId,
        idempotencyKey: randomUUID(),
        selectedOptionId: "a",
        isCorrect: true,
      },
    });
    expect(attempt.attemptNumber).toBe(1);
    expect(attempt.solutionRevealed).toBe(false);
    expect(attempt.durationMs).toBeNull();

    const job = await prisma.generationJob.create({
      data: {
        courseId,
        userId: userAId,
        idempotencyKey: randomUUID(),
        learningGoal: "W9 fixture",
        targetLevel: "beginner",
        lessonCount: 3,
      },
    });
    expect(job.proposal).toBeNull();
    expect(job.phase).toBe("proposal");
    expect(job.readyLessonCount).toBe(0);
  });
});
