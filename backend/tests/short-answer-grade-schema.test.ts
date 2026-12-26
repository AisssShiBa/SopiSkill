import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { prisma } from "../src/lib/prisma.js";

describe("W12 Wave 4 short answer grade schema", () => {
  let userAId: string;
  let userBId: string;
  let courseAId: string;
  let courseBId: string;
  let lessonId: string;
  let questionId: string;
  let questionVersionId: string;
  let mappingId: string;
  let attemptAId: string;
  let attemptBId: string;

  beforeAll(async () => {
    userAId = randomUUID();
    userBId = randomUUID();
    courseAId = randomUUID();
    courseBId = randomUUID();
    lessonId = randomUUID();
    questionId = randomUUID();
    questionVersionId = randomUUID();
    mappingId = randomUUID();
    attemptAId = randomUUID();
    attemptBId = randomUUID();

    await prisma.user.createMany({
      data: [
        { id: userAId, email: `w12-grade-a-${randomUUID()}@sopiskill.test`, passwordHash: "fixture" },
        { id: userBId, email: `w12-grade-b-${randomUUID()}@sopiskill.test`, passwordHash: "fixture" },
      ],
    });
    await prisma.course.createMany({
      data: [
        { id: courseAId, ownerId: userAId, title: "W12 Grade A", status: "draft" },
        { id: courseBId, ownerId: userBId, title: "W12 Grade B", status: "draft" },
      ],
    });
    await prisma.lesson.create({
      data: { id: lessonId, courseId: courseAId, title: "W12 Grade Lesson", position: 1, content: "Fixture" },
    });
    await prisma.question.create({
      data: { id: questionId, lessonId, status: "active" },
    });
    await prisma.questionVersion.create({
      data: {
        id: questionVersionId,
        questionId,
        versionNumber: 1,
        type: "short",
        prompt: "Giải thích short answer",
        options: [],
        answerKey: "",
        promptPayload: { maxLength: 500 },
        answerPayload: { accepted: ["node"], normalize: "trim_lower" },
      },
    });
    await prisma.skillMappingVersion.create({
      data: { id: mappingId, courseId: courseAId, versionNumber: 1, status: "approved" },
    });
    await prisma.quizAttempt.createMany({
      data: [
        {
          id: attemptAId,
          userId: userAId,
          questionVersionId,
          mappingVersionId: mappingId,
          idempotencyKey: randomUUID(),
          selectedOptionId: "",
          isCorrect: false,
          misconceptionCode: null,
        },
        {
          id: attemptBId,
          userId: userBId,
          questionVersionId,
          mappingVersionId: mappingId,
          idempotencyKey: randomUUID(),
          selectedOptionId: "",
          isCorrect: false,
          misconceptionCode: "mis-w12-b",
        },
      ],
    });
  });

  afterAll(async () => {
    await prisma.shortAnswerGrade.deleteMany({ where: { attemptId: { in: [attemptAId, attemptBId] } } });
    await prisma.quizAttempt.deleteMany({ where: { id: { in: [attemptAId, attemptBId] } } });
    await prisma.skillMappingVersion.deleteMany({ where: { id: mappingId } });
    await prisma.questionVersion.deleteMany({ where: { id: questionVersionId } });
    await prisma.question.deleteMany({ where: { id: questionId } });
    await prisma.lesson.deleteMany({ where: { id: lessonId } });
    await prisma.course.deleteMany({ where: { id: { in: [courseAId, courseBId] } } });
    await prisma.user.deleteMany({ where: { id: { in: [userAId, userBId] } } });
  });

  it("unique attempt_id reports P2002", async () => {
    await prisma.shortAnswerGrade.create({ data: { attemptId: attemptAId, grader: "rule" } });
    await expect(prisma.shortAnswerGrade.create({ data: { attemptId: attemptAId, grader: "llm" } }))
      .rejects.toMatchObject({ code: "P2002" });
  });

  it("grader and score checks reject invalid values", async () => {
    await expect(prisma.shortAnswerGrade.create({
      data: { attemptId: attemptBId, grader: "human" },
    })).rejects.toBeTruthy();
    await expect(prisma.shortAnswerGrade.create({
      data: { attemptId: attemptBId, grader: "cascade", calibratedScore: 1.01 },
    })).rejects.toBeTruthy();
  });

  it("all three score checks reject negative values", async () => {
    await expect(prisma.shortAnswerGrade.create({
      data: { attemptId: attemptBId, grader: "rule", sensorConfidence: -0.1 },
    })).rejects.toBeTruthy();
    await expect(prisma.shortAnswerGrade.create({
      data: { attemptId: attemptBId, grader: "rule", contradictionProb: -0.1 },
    })).rejects.toBeTruthy();
  });

  it("attempt FK RESTRICT blocks deleting an attempted row with grade", async () => {
    await expect(prisma.quizAttempt.delete({ where: { id: attemptAId } }))
      .rejects.toBeTruthy();
  });

  it("old attempts keep misconception_code NULL and accept valid code", async () => {
    const oldAttempt = await prisma.quizAttempt.findUnique({ where: { id: attemptAId } });
    const validAttempt = await prisma.quizAttempt.findUnique({ where: { id: attemptBId } });
    expect(oldAttempt?.misconceptionCode).toBeNull();
    expect(validAttempt?.misconceptionCode).toBe("mis-w12-b");
  });

  it("isolates User A/B short answer grade queries", async () => {
    await prisma.shortAnswerGrade.upsert({
      where: { attemptId: attemptBId },
      create: { attemptId: attemptBId, grader: "llm" },
      update: { grader: "llm" },
    });
    const visibleToA = await prisma.shortAnswerGrade.findMany({
      where: { attempt: { userId: userAId } },
      select: { attemptId: true },
    });
    const visibleToB = await prisma.shortAnswerGrade.findMany({
      where: { attempt: { userId: userBId } },
      select: { attemptId: true },
    });
    expect(visibleToA.map((row) => row.attemptId)).not.toContain(attemptBId);
    expect(visibleToB.map((row) => row.attemptId)).toContain(attemptBId);
  });
});
