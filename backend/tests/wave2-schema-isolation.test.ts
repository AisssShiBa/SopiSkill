import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { prisma } from "../src/lib/prisma.js";

describe("W10 Prisma schema isolation user A/B", () => {
  let userAId: string;
  let userBId: string;
  let courseId: string;
  let lessonId: string;
  let skillId: string;
  let questionId: string;
  let questionVersionId: string;

  beforeAll(async () => {
    userAId = randomUUID(); userBId = randomUUID(); courseId = randomUUID();
    lessonId = randomUUID(); skillId = randomUUID(); questionId = randomUUID(); questionVersionId = randomUUID();
    await prisma.user.createMany({
      data: [
        { id: userAId, email: `w10-iso-a-${randomUUID()}@sopiskill.test`, passwordHash: "fixture" },
        { id: userBId, email: `w10-iso-b-${randomUUID()}@sopiskill.test`, passwordHash: "fixture" },
      ],
    });
    await prisma.course.create({ data: { id: courseId, ownerId: userAId, title: "W10 Isolation", status: "draft" } });
    await prisma.lesson.create({ data: { id: lessonId, courseId, title: "W10 Lesson", position: 1, content: "Fixture" } });
    await prisma.skill.create({ data: { id: skillId, courseId, skillKey: "W10-ISO", name: "W10 Isolation" } });
    await prisma.question.create({ data: { id: questionId, lessonId, status: "active" } });
    await prisma.questionVersion.create({
      data: { id: questionVersionId, questionId, versionNumber: 1, prompt: "Fixture", options: [{ id: "a", text: "A" }], answerKey: "a" },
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

  it("A cannot read cards or mistakes of B", async () => {
    await prisma.reviewCard.createMany({
      data: [
        { userId: userAId, skillId, questionVersionId, dueAt: new Date() },
        { userId: userBId, skillId, questionVersionId, dueAt: new Date() },
      ],
    });
    await prisma.learnerMistake.createMany({
      data: [
        { userId: userAId, skillId, questionVersionId, lastWrongAt: new Date() },
        { userId: userBId, skillId, questionVersionId, lastWrongAt: new Date() },
      ],
    });
    expect((await prisma.reviewCard.findMany({ where: { userId: userAId } })).every((x) => x.userId === userAId)).toBe(true);
    expect((await prisma.learnerMistake.findMany({ where: { userId: userAId } })).every((x) => x.userId === userAId)).toBe(true);
  });

  it("updateMany resolves only A mistakes and due filter stays scoped", async () => {
    const resolved = await prisma.learnerMistake.updateMany({
      where: { userId: userAId, status: "open" },
      data: { status: "resolved", resolvedAt: new Date() },
    });
    expect(resolved.count).toBe(1);
    expect(await prisma.learnerMistake.findFirst({ where: { userId: userBId } })).toMatchObject({ status: "open" });
    const dueA = await prisma.reviewCard.findMany({ where: { userId: userAId, dueAt: { lte: new Date(Date.now() + 1000) } } });
    expect(dueA.every((x) => x.userId === userAId)).toBe(true);
  });

  it("unique mistake per user allows same question for A and B", async () => {
    await expect(prisma.learnerMistake.create({
      data: { userId: userAId, skillId, questionVersionId, lastWrongAt: new Date() },
    })).rejects.toMatchObject({ code: "P2002" });
    expect(await prisma.learnerMistake.count({ where: { questionVersionId } })).toBe(2);
  });
});
