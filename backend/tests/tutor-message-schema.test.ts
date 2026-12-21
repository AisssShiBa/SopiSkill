import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { prisma } from "../src/lib/prisma.js";

describe("TutorMessage Prisma idempotency schema", () => {
  let userId: string;
  let courseId: string;
  let sessionId: string;
  let secondSessionId: string;

  beforeAll(async () => {
    userId = randomUUID();
    courseId = randomUUID();
    sessionId = randomUUID();
    secondSessionId = randomUUID();

    await prisma.user.create({
      data: {
        id: userId,
        email: `tutor-schema-${randomUUID()}@sopiskill.test`,
        passwordHash: "$2a$10$fixtureHashNotForRealLogin000000000000000000000000000",
      },
    });
    await prisma.course.create({
      data: {
        id: courseId,
        ownerId: userId,
        title: "Tutor schema fixture",
        status: "draft",
      },
    });
    await prisma.tutorSession.create({
      data: { id: sessionId, userId, courseId },
    });
    await prisma.tutorSession.create({
      data: { id: secondSessionId, userId, courseId },
    });
  });

  afterAll(async () => {
    await prisma.tutorMessage.deleteMany({
      where: { sessionId: { in: [sessionId, secondSessionId] } },
    });
    await prisma.tutorSession.deleteMany({
      where: { id: { in: [sessionId, secondSessionId] } },
    });
    await prisma.course.deleteMany({ where: { id: courseId } });
    await prisma.user.deleteMany({ where: { id: userId } });
  });

  it("cùng session và cùng idempotencyKey bị P2002", async () => {
    const key = randomUUID();
    await prisma.tutorMessage.create({
      data: {
        sessionId,
        role: "user",
        kind: "chat",
        content: "Câu hỏi A",
        idempotencyKey: key,
        requestHash: "hash-a",
      },
    });

    await expect(prisma.tutorMessage.create({
      data: {
        sessionId,
        role: "user",
        kind: "chat",
        content: "Câu hỏi A",
        idempotencyKey: key,
        requestHash: "hash-a",
      },
    })).rejects.toMatchObject({ code: "P2002" });
  });

  it("cùng idempotencyKey ở hai session khác nhau vẫn hợp lệ", async () => {
    const key = randomUUID();
    await prisma.tutorMessage.create({
      data: { sessionId, role: "user", kind: "chat", content: "Phiên 1", idempotencyKey: key },
    });
    await prisma.tutorMessage.create({
      data: { sessionId: secondSessionId, role: "user", kind: "chat", content: "Phiên 2", idempotencyKey: key },
    });
  });

  it("nhiều dòng idempotencyKey NULL trong cùng phiên vẫn hợp lệ", async () => {
    await prisma.tutorMessage.create({
      data: { sessionId, role: "assistant", kind: "chat", content: "Chat cũ 1", idempotencyKey: null },
    });
    await prisma.tutorMessage.create({
      data: { sessionId, role: "assistant", kind: "chat", content: "Chat cũ 2", idempotencyKey: null },
    });
  });

  it("replyMessageId trùng cho hai tin nhắn bị P2002", async () => {
    const assistant = await prisma.tutorMessage.create({
      data: { sessionId, role: "assistant", kind: "chat", content: "Phản hồi dùng chung" },
    });

    await prisma.tutorMessage.create({
      data: { sessionId, role: "user", kind: "chat", content: "Tin 1", replyMessageId: assistant.id },
    });
    await expect(prisma.tutorMessage.create({
      data: { sessionId, role: "user", kind: "chat", content: "Tin 2", replyMessageId: assistant.id },
    })).rejects.toMatchObject({ code: "P2002" });
  });
});
