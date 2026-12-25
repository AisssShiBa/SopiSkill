import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../src/lib/prisma.js";

describe("W11 Wave 3 Prisma ownership isolation", () => {
  let a: string, b: string, courseA: string, courseB: string, lessonA: string;
  let sourceA: string, sourcePublic: string;
  beforeAll(async () => {
    [a, b, courseA, courseB, lessonA, sourceA, sourcePublic] = Array.from({ length: 7 }, () => randomUUID());
    await prisma.user.createMany({ data: [
      { id: a, email: `w11-a-${randomUUID()}@sopiskill.test`, passwordHash: "fixture" },
      { id: b, email: `w11-b-${randomUUID()}@sopiskill.test`, passwordHash: "fixture" },
    ] });
    await prisma.course.createMany({ data: [
      { id: courseA, ownerId: a, title: "Khóa A", status: "draft" },
      { id: courseB, ownerId: b, title: "Khóa B", status: "draft" },
    ] });
    await prisma.lesson.create({ data: { id: lessonA, courseId: courseA, title: "Bài A", position: 1, content: "A" } });
  });
  afterAll(async () => {
    await prisma.lessonCitation.deleteMany({ where: { lessonId: lessonA } });
    await prisma.courseSource.deleteMany({ where: { courseId: { in: [courseA, courseB] } } });
    await prisma.sourceChunk.deleteMany({ where: { sourceId: { in: [sourceA, sourcePublic] } } });
    await prisma.source.deleteMany({ where: { id: { in: [sourceA, sourcePublic] } } });
    await prisma.learnerMemoryNote.deleteMany({ where: { userId: { in: [a, b] } } });
    await prisma.lesson.deleteMany({ where: { id: lessonA } });
    await prisma.course.deleteMany({ where: { id: { in: [courseA, courseB] } } });
    await prisma.source.deleteMany({ where: { ownerId: { in: [a, b] } } });
    await prisma.user.deleteMany({ where: { id: { in: [a, b] } } });
  });

  it("A and B cannot read each other's sources and memories", async () => {
    await prisma.source.create({ data: { id: sourceA, ownerId: a, title: "A source", sourceType: "md", objectKey: "a.md", sha256: "c".repeat(64), byteSize: 10 } });
    await prisma.learnerMemoryNote.create({ data: { userId: b, courseId: courseB, layer: "profile", origin: "system_inferred", content: "B only", dedupeKey: "isolation-b" } });
    expect(await prisma.source.findMany({ where: { ownerId: b } })).toHaveLength(0);
    expect(await prisma.learnerMemoryNote.findMany({ where: { userId: a } })).toHaveLength(0);
  });

  it("updateMany disables only A memories", async () => {
    await prisma.learnerMemoryNote.create({ data: { userId: a, courseId: courseA, layer: "profile", origin: "system_inferred", content: "A only", dedupeKey: "isolation-a" } });
    await prisma.learnerMemoryNote.updateMany({ where: { userId: a, enabled: true }, data: { enabled: false } });
    expect((await prisma.learnerMemoryNote.findMany({ where: { userId: b } })).every((row) => row.enabled)).toBe(true);
  });

  it("public ownerless source is readable but not owned by A or B", async () => {
    await prisma.source.create({ data: { id: sourcePublic, ownerId: null, title: "Public", sourceType: "txt", objectKey: "public.txt", sha256: "d".repeat(64), byteSize: 10, isPublic: true } });
    expect(await prisma.source.findMany({ where: { isPublic: true } })).toHaveLength(1);
    expect(await prisma.source.findMany({ where: { id: sourcePublic, ownerId: a } })).toHaveLength(0);
  });

  it("course_sources and lesson_citations stay in A course scope", async () => {
    await prisma.courseSource.create({ data: { courseId: courseA, sourceId: sourceA, role: "primary" } });
    const chunkId = randomUUID();
    await prisma.$executeRaw`
      INSERT INTO "source_chunks" ("id","source_id","chunk_index","section_anchor","content")
      VALUES (${chunkId}::uuid, ${sourceA}::uuid, 0, 'a', 'A citation')`;
    await prisma.lessonCitation.create({ data: { lessonId: lessonA, sourceId: sourceA, chunkId, quote: "A" } });
    expect(await prisma.courseSource.findMany({ where: { courseId: courseB } })).toHaveLength(0);
    expect(await prisma.lessonCitation.findMany({ where: { lessonId: lessonA, sourceId: sourceA } })).toHaveLength(1);
  });

  it("unique owner and sha allows the same file for two users", async () => {
    await prisma.source.create({ data: { id: randomUUID(), ownerId: b, title: "B copy", sourceType: "md", objectKey: "b.md", sha256: "c".repeat(64), byteSize: 10 } });
  });
});
