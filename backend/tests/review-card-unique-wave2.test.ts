import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { prisma } from "../src/lib/prisma.js";

describe("W10 review card skill-level unique index", () => {
  let userAId: string;
  let userBId: string;
  let courseId: string;
  let lessonId: string;
  let skillAId: string;
  let skillBId: string;
  let questionId: string;
  let questionVersionId: string;
  let otherQuestionVersionId: string;

  beforeAll(async () => {
    userAId = randomUUID();
    userBId = randomUUID();
    courseId = randomUUID();
    lessonId = randomUUID();
    skillAId = randomUUID();
    skillBId = randomUUID();
    questionId = randomUUID();
    questionVersionId = randomUUID();
    otherQuestionVersionId = randomUUID();

    await prisma.user.createMany({
      data: [
        { id: userAId, email: `w10-card-a-${randomUUID()}@sopiskill.test`, passwordHash: "fixture" },
        { id: userBId, email: `w10-card-b-${randomUUID()}@sopiskill.test`, passwordHash: "fixture" },
      ],
    });
    await prisma.course.create({
      data: { id: courseId, ownerId: userAId, title: "W10 Card Unique", status: "draft" },
    });
    await prisma.lesson.create({
      data: { id: lessonId, courseId, title: "W10 Lesson", position: 1, content: "Fixture" },
    });
    await prisma.skill.createMany({
      data: [
        { id: skillAId, courseId, skillKey: "W10-CARD-A", name: "W10 Card Skill A" },
        { id: skillBId, courseId, skillKey: "W10-CARD-B", name: "W10 Card Skill B" },
      ],
    });
    await prisma.question.create({
      data: { id: questionId, lessonId, status: "active" },
    });
    await prisma.questionVersion.createMany({
      data: [
        {
          id: questionVersionId,
          questionId,
          versionNumber: 1,
          prompt: "W10 card fixture",
          options: [{ id: "a", text: "A" }, { id: "b", text: "B" }],
          answerKey: "a",
        },
        {
          id: otherQuestionVersionId,
          questionId,
          versionNumber: 2,
          prompt: "W10 card fixture version 2",
          options: [{ id: "a", text: "A" }, { id: "b", text: "B" }],
          answerKey: "a",
        },
      ],
    });
  });

  afterAll(async () => {
    await prisma.reviewCard.deleteMany({ where: { userId: { in: [userAId, userBId] } } });
    await prisma.questionVersion.deleteMany({ where: { id: { in: [questionVersionId, otherQuestionVersionId] } } });
    await prisma.question.deleteMany({ where: { id: questionId } });
    await prisma.skill.deleteMany({ where: { id: { in: [skillAId, skillBId] } } });
    await prisma.lesson.deleteMany({ where: { id: lessonId } });
    await prisma.course.deleteMany({ where: { id: courseId } });
    await prisma.user.deleteMany({ where: { id: { in: [userAId, userBId] } } });
  });

  it("rejects a second skill-level card for the same user and skill", async () => {
    await prisma.reviewCard.create({
      data: { userId: userAId, skillId: skillAId, questionVersionId: null, dueAt: new Date() },
    });
    await expect(prisma.reviewCard.create({
      data: { userId: userAId, skillId: skillAId, questionVersionId: null, dueAt: new Date() },
    })).rejects.toMatchObject({ code: "P2002" });
  });

  it("allows another user to have a skill-level card for the same skill", async () => {
    await expect(prisma.reviewCard.create({
      data: { userId: userBId, skillId: skillAId, questionVersionId: null, dueAt: new Date() },
    })).resolves.toBeTruthy();
  });

  it("allows one skill-level card for each of two skills", async () => {
    await expect(prisma.reviewCard.create({
      data: { userId: userAId, skillId: skillBId, questionVersionId: null, dueAt: new Date() },
    })).resolves.toBeTruthy();
  });

  it("allows question-specific and skill-level cards to coexist", async () => {
    await expect(prisma.reviewCard.create({
      data: { userId: userAId, skillId: skillAId, questionVersionId, dueAt: new Date() },
    })).resolves.toBeTruthy();
  });

  it("retains the existing unique constraint for question-specific cards", async () => {
    await prisma.reviewCard.create({
      data: { userId: userAId, skillId: skillBId, questionVersionId: otherQuestionVersionId, dueAt: new Date() },
    });
    await expect(prisma.reviewCard.create({
      data: { userId: userAId, skillId: skillBId, questionVersionId: otherQuestionVersionId, dueAt: new Date() },
    })).rejects.toMatchObject({ code: "P2002" });
  });

  it("allows recreating a skill-level card after deleting the prior card", async () => {
    await prisma.reviewCard.deleteMany({
      where: { userId: userAId, skillId: skillAId, questionVersionId: null },
    });
    await expect(prisma.reviewCard.create({
      data: { userId: userAId, skillId: skillAId, questionVersionId: null, dueAt: new Date() },
    })).resolves.toBeTruthy();
  });
});
