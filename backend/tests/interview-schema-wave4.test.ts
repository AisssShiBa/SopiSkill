import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { prisma } from "../src/lib/prisma.js";

describe("W12 Wave 4 course interview schema", () => {
  let userAId: string;
  let userBId: string;
  let courseAId: string;
  let courseBId: string;

  beforeAll(async () => {
    userAId = randomUUID();
    userBId = randomUUID();
    courseAId = randomUUID();
    courseBId = randomUUID();
    await prisma.user.createMany({
      data: [
        { id: userAId, email: `w12-interview-a-${randomUUID()}@sopiskill.test`, passwordHash: "fixture" },
        { id: userBId, email: `w12-interview-b-${randomUUID()}@sopiskill.test`, passwordHash: "fixture" },
      ],
    });
    await prisma.course.createMany({
      data: [
        { id: courseAId, ownerId: userAId, title: "W12 Interview A", status: "draft" },
        { id: courseBId, ownerId: userBId, title: "W12 Interview B", status: "draft" },
      ],
    });
  });

  afterAll(async () => {
    await prisma.courseInterview.deleteMany({ where: { courseId: { in: [courseAId, courseBId] } } });
    await prisma.course.deleteMany({ where: { id: { in: [courseAId, courseBId] } } });
    await prisma.user.deleteMany({ where: { id: { in: [userAId, userBId] } } });
  });

  it("course_id unique reports P2002", async () => {
    await prisma.courseInterview.create({ data: { courseId: courseAId } });
    await expect(prisma.courseInterview.create({ data: { courseId: courseAId } }))
      .rejects.toMatchObject({ code: "P2002" });
  });

  it("status check rejects unknown value", async () => {
    await expect(prisma.courseInterview.create({
      data: { courseId: courseBId, status: "unknown" },
    })).rejects.toBeTruthy();
    await prisma.courseInterview.create({
      data: { courseId: courseBId, status: "pending" },
    });
  });

  it("course FK RESTRICT blocks deleting a course with interview", async () => {
    await expect(prisma.course.delete({ where: { id: courseAId } }))
      .rejects.toBeTruthy();
  });

  it("old interview row keeps [] JSON defaults", async () => {
    const interview = await prisma.courseInterview.findUnique({ where: { courseId: courseBId } });
    expect(interview?.questionsJson).toEqual([]);
    expect(interview?.answersJson).toEqual([]);
  });

  it("isolates User A/B interview queries by course owner", async () => {
    await prisma.courseInterview.upsert({
      where: { courseId: courseBId },
      create: { courseId: courseBId, status: "pending" },
      update: { status: "pending" },
    });
    const visibleToA = await prisma.courseInterview.findMany({
      where: { course: { ownerId: userAId } },
      select: { courseId: true },
    });
    const visibleToB = await prisma.courseInterview.findMany({
      where: { course: { ownerId: userBId } },
      select: { courseId: true },
    });
    expect(visibleToA.map((row) => row.courseId)).toContain(courseAId);
    expect(visibleToA.map((row) => row.courseId)).not.toContain(courseBId);
    expect(visibleToB.map((row) => row.courseId)).toContain(courseBId);
    expect(visibleToB.map((row) => row.courseId)).not.toContain(courseAId);
  });
});
