import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { prisma } from "../src/lib/prisma.js";

describe("QuestionVersion W8 payload schema", () => {
  let userId: string;
  let courseId: string;
  let lessonId: string;
  let questionId: string;

  beforeAll(async () => {
    userId = randomUUID();
    courseId = randomUUID();
    lessonId = randomUUID();
    questionId = randomUUID();

    await prisma.user.create({
      data: {
        id: userId,
        email: `w8-question-${randomUUID()}@sopiskill.test`,
        passwordHash: "$2a$10$fixtureHashNotForRealLogin000000000000000000000000000",
      },
    });
    await prisma.course.create({
      data: { id: courseId, ownerId: userId, title: "W8 Question fixture", status: "draft" },
    });
    await prisma.lesson.create({
      data: { id: lessonId, courseId, title: "W8 Lesson", position: 1, content: "Fixture" },
    });
    await prisma.question.create({
      data: { id: questionId, lessonId, status: "active" },
    });
  });

  afterAll(async () => {
    await prisma.questionVersion.deleteMany({ where: { questionId } });
    await prisma.question.deleteMany({ where: { id: questionId } });
    await prisma.lesson.deleteMany({ where: { id: lessonId } });
    await prisma.course.deleteMany({ where: { id: courseId } });
    await prisma.user.deleteMany({ where: { id: userId } });
  });

  it("mặc định tạo single_choice và payload NULL", async () => {
    const version = await prisma.questionVersion.create({
      data: {
        questionId,
        versionNumber: 1,
        prompt: "Chọn đáp án",
        options: [{ id: "a", text: "A" }, { id: "b", text: "B" }],
        answerKey: "a",
      },
    });
    expect(version.type).toBe("single_choice");
    expect(version.promptPayload).toBeNull();
    expect(version.answerPayload).toBeNull();
  });

  it("tạo được blank, short và match với payload mẫu", async () => {
    const [blank, short, match] = await Promise.all([
      prisma.questionVersion.create({
        data: {
          questionId, versionNumber: 2, type: "blank", prompt: "Điền chỗ trống",
          options: [], answerKey: "",
          promptPayload: { template: "Node có ___", blankCount: 1 },
          answerPayload: { answers: [["con trỏ"]], caseSensitive: false },
        },
      }),
      prisma.questionVersion.create({
        data: {
          questionId, versionNumber: 3, type: "short", prompt: "Trả lời ngắn",
          options: [], answerKey: "",
          promptPayload: { maxLength: 500 },
          answerPayload: { accepted: ["node"], normalize: "trim_lower" },
        },
      }),
      prisma.questionVersion.create({
        data: {
          questionId, versionNumber: 4, type: "match", prompt: "Nối cột",
          options: [], answerKey: "",
          promptPayload: {
            left: [{ id: "l1", text: "Node" }, { id: "l2", text: "Head" }],
            right: [{ id: "r1", text: "Dữ liệu" }, { id: "r2", text: "Đầu" }],
          },
          answerPayload: { pairs: [{ leftId: "l1", rightId: "r1" }, { leftId: "l2", rightId: "r2" }] },
        },
      }),
    ]);
    expect(blank.type).toBe("blank");
    expect(short.type).toBe("short");
    expect(match.type).toBe("match");
  });

  it("seed-demo cũ còn đọc được dưới type single_choice và payload NULL", async () => {
    const seeds = await prisma.questionVersion.findMany({
      where: { question: { lesson: { courseId: "22222222-2222-4222-8222-222222222201" } } },
      take: 1,
    });
    if (seeds.length > 0) {
      expect(seeds[0].type).toBe("single_choice");
      expect(seeds[0].promptPayload).toBeNull();
      expect(seeds[0].answerPayload).toBeNull();
    }
  });
});
