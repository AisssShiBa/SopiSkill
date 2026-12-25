import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../src/lib/prisma.js";

describe("W11 Wave 3 learner memory and Tutor message schema", () => {
  let userAId: string;
  let userBId: string;
  let courseId: string;
  let sessionId: string;

  beforeAll(async () => {
    userAId = randomUUID();
    userBId = randomUUID();
    courseId = randomUUID();
    sessionId = randomUUID();
    await prisma.user.createMany({
      data: [
        { id: userAId, email: `w11-memory-a-${randomUUID()}@sopiskill.test`, passwordHash: "fixture" },
        { id: userBId, email: `w11-memory-b-${randomUUID()}@sopiskill.test`, passwordHash: "fixture" },
      ],
    });
    await prisma.course.create({ data: { id: courseId, ownerId: userAId, title: "Memory fixture", status: "draft" } });
  });

  afterAll(async () => {
    await prisma.tutorMessage.deleteMany({ where: { sessionId } });
    await prisma.tutorSession.deleteMany({ where: { id: sessionId } });
    await prisma.learnerMemoryNote.deleteMany({ where: { userId: { in: [userAId, userBId] } } });
    await prisma.course.deleteMany({ where: { id: courseId } });
    await prisma.user.deleteMany({ where: { id: { in: [userAId, userBId] } } });
  });

  it("duplicate non-null dedupeKey reports P2002", async () => {
    const key = "dedupe-wave3-a";
    await prisma.learnerMemoryNote.create({
      data: { userId: userAId, courseId, layer: "profile", origin: "system_inferred", content: "Một ghi chú", dedupeKey: key },
    });
    await expect(prisma.learnerMemoryNote.create({
      data: { userId: userAId, courseId, layer: "profile", origin: "system_inferred", content: "Trùng", dedupeKey: key },
    })).rejects.toMatchObject({ code: "P2002" });
  });

  it("multiple NULL dedupeKey rows are valid", async () => {
    await prisma.learnerMemoryNote.createMany({
      data: [
        { userId: userAId, layer: "profile", origin: "system_inferred", content: "Không dedupe 1", dedupeKey: null },
        { userId: userAId, layer: "profile", origin: "user_edited", content: "Không dedupe 2", dedupeKey: null },
      ],
    });
  });

  it("same dedupeKey is allowed for different users", async () => {
    await expect(prisma.learnerMemoryNote.create({
      data: { userId: userBId, courseId, layer: "course_pattern", origin: "system_inferred", content: "Ghi chú B", dedupeKey: "dedupe-wave3-a" },
    })).resolves.toBeTruthy();
  });

  it("old TutorMessage rows receive [] visuals and capabilities", async () => {
    await prisma.tutorSession.create({
      data: { id: sessionId, userId: userAId, courseId, title: "Memory session" },
    });
    const message = await prisma.tutorMessage.create({
      data: { sessionId, role: "assistant", kind: "chat", content: "Tin nhắn cũ" },
    });
    expect(message.visualsJson).toEqual([]);
    expect(message.capabilitiesJson).toEqual([]);
  });

  it("Tutor visualsJson can be written and read back", async () => {
    const visual = [{ type: "plot", title: "Đồ thị", expression: "x", xRange: [-1, 1] }];
    const message = await prisma.tutorMessage.create({
      data: { sessionId, role: "assistant", kind: "chat", content: "Có hình", visualsJson: visual },
    });
    const reloaded = await prisma.tutorMessage.findUnique({ where: { id: message.id } });
    expect(reloaded?.visualsJson).toEqual(visual);
  });
});
