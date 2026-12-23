import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { prisma } from "../src/lib/prisma.js";

describe("W10 review_cards and learner_mistakes schema", () => {
  let userAId: string;
  let userBId: string;
  let courseId: string;
  let lessonId: string;
  let skillId: string;
  let questionId: string;
  let questionVersionId: string;

  beforeAll(async () => {
    userAId = randomUUID();
    userBId = randomUUID();
    courseId = randomUUID();
    lessonId = randomUUID();
    skillId = randomUUID();
    questionId = randomUUID();
    questionVersionId = randomUUID();
    await prisma.user.createMany({
      data: [
        { id: userAId, email: `w10-a-${randomUUID()}@sopiskill.test`, passwordHash: "fixture" },
        { id: userBId, email: `w10-b-${randomUUID()}@sopiskill.test`, passwordHash: "fixture" },
      ],
    });
    await prisma.course.create({
      data: { id: courseId, ownerId: userAId, title: "W10 Review", status: "draft" },
    });
    await prisma.lesson.create({
      data: { id: lessonId, courseId, title: "W10 Lesson", position: 1, content: "Fixture" },
    });
    await prisma.skill.create({
      data: { id: skillId, courseId, skillKey: "W10-REVIEW", name: "W10 Review Skill" },
    });
    await prisma.question.create({
      data: { id: questionId, lessonId, status: "active" },
    });
    await prisma.questionVersion.create({
      data: {
        id: questionVersionId,
        questionId,
        versionNumber: 1,
        prompt: "W10 fixture",
        options: [{ id: "a", text: "A" }, { id: "b", text: "B" }],
        answerKey: "a",
      },
    });
  });

  afterAll(async () => {
    await prisma.learnerMistake.deleteMany({ where: { userId: { in: [userAId, userBId] } } });
    await prisma.reviewCard.deleteMany({ where: { userId: { in: [userAId, userBId] } } });
    await prisma.questionVersion.deleteMany({ where: { id: questionVersionId } });
    await prisma.question.deleteMany({ where: { id: questionId } });
    await prisma.skill.deleteMany({ where: { id: skillId } });
    await prisma.lesson.deleteMany({ where: { id: lessonId } });
    await prisma.course.deleteMany({ where: { id: courseId } });
    await prisma.user.deleteMany({ where: { id: { in: [userAId, userBId] } } });
  });

  it("learner_mistakes unique per user and question allows another user", async () => {
    const a = await prisma.learnerMistake.create({
      data: { userId: userAId, skillId, questionVersionId, lastWrongAt: new Date() },
    });
    await expect(prisma.learnerMistake.create({
      data: { userId: userAId, skillId, questionVersionId, lastWrongAt: new Date() },
    })).rejects.toMatchObject({ code: "P2002" });
    await expect(prisma.learnerMistake.create({
      data: { userId: userBId, skillId, questionVersionId, lastWrongAt: new Date() },
    })).resolves.toBeTruthy();
    expect(a.occurrenceCount).toBe(1);
  });

  it("review_cards due_at filter is scoped to user", async () => {
    await prisma.reviewCard.createMany({
      data: [
        { userId: userAId, skillId, questionVersionId, dueAt: new Date(Date.now() - 1000) },
        { userId: userBId, skillId, questionVersionId: null, dueAt: new Date(Date.now() - 1000) },
      ],
    });
    const dueA = await prisma.reviewCard.findMany({
      where: { userId: userAId, dueAt: { lte: new Date() } },
    });
    expect(dueA).toHaveLength(1);
    expect(dueA.every((card) => card.userId === userAId)).toBe(true);
  });

  it("FK Restrict blocks deleting a user who has review cards", async () => {
    await expect(prisma.user.delete({ where: { id: userAId } })).rejects.toMatchObject({ code: "P2003" });
  });
});
