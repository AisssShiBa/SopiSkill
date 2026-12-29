import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../src/lib/prisma.js";

describe("W13 Wave 5 Prisma schema & ownership isolation", () => {
  let userA: string;
  let userB: string;
  let courseA: string;
  let courseB: string;
  let lessonA: string;
  let lessonB: string;

  beforeEach(async () => {
    [userA, userB, courseA, courseB, lessonA, lessonB] = Array.from(
      { length: 6 },
      () => randomUUID(),
    );

    await prisma.user.createMany({
      data: [
        { id: userA, email: `w13-a-${randomUUID()}@sopiskill.test`, passwordHash: "fixture" },
        { id: userB, email: `w13-b-${randomUUID()}@sopiskill.test`, passwordHash: "fixture" },
      ],
    });
    await prisma.course.createMany({
      data: [
        { id: courseA, ownerId: userA, title: "Khóa A", status: "ready" },
        { id: courseB, ownerId: userB, title: "Khóa B", status: "ready" },
      ],
    });
    await prisma.lesson.createMany({
      data: [
        { id: lessonA, courseId: courseA, title: "Bài A", position: 1, content: "Nội dung A" },
        { id: lessonB, courseId: courseB, title: "Bài B", position: 1, content: "Nội dung B" },
      ],
    });
  });

  afterEach(async () => {
    await prisma.mediaCall.deleteMany({ where: { lessonId: { in: [lessonA, lessonB] } } });
    await prisma.lessonReel.deleteMany({ where: { lessonId: { in: [lessonA, lessonB] } } });
    await prisma.lesson.deleteMany({ where: { id: { in: [lessonA, lessonB] } } });
    await prisma.course.deleteMany({ where: { id: { in: [courseA, courseB] } } });
    await prisma.user.deleteMany({ where: { id: { in: [userA, userB] } } });

    expect(await prisma.mediaCall.count({ where: { lessonId: { in: [lessonA, lessonB] } } })).toBe(0);
    expect(await prisma.lessonReel.count({ where: { lessonId: { in: [lessonA, lessonB] } } })).toBe(0);
    expect(await prisma.lesson.count({ where: { id: { in: [lessonA, lessonB] } } })).toBe(0);
    expect(await prisma.course.count({ where: { id: { in: [courseA, courseB] } } })).toBe(0);
    expect(await prisma.user.count({ where: { id: { in: [userA, userB] } } })).toBe(0);
  });

  it("truy vấn lesson_reels theo chủ khóa học cô lập hoàn toàn giữa A và B", async () => {
    const reelA = randomUUID();
    const reelB = randomUUID();

    await prisma.lessonReel.createMany({
      data: [
        { id: reelA, lessonId: lessonA, courseId: courseA, contentVersion: 1, language: "vi", status: "ready", durationMs: 3000 },
        { id: reelB, lessonId: lessonB, courseId: courseB, contentVersion: 1, language: "vi", status: "ready", durationMs: 4000 },
      ],
    });

    const aReels = await prisma.lessonReel.findMany({
      where: { lesson: { course: { ownerId: userA } } },
    });
    const bReels = await prisma.lessonReel.findMany({
      where: { lesson: { course: { ownerId: userB } } },
    });

    expect(aReels.map((r) => r.id)).toEqual([reelA]);
    expect(bReels.map((r) => r.id)).toEqual([reelB]);
    expect(
      await prisma.lessonReel.findFirst({
        where: { id: reelB, lesson: { course: { ownerId: userA } } },
      }),
    ).toBeNull();
    expect(
      await prisma.lessonReel.findFirst({
        where: { id: reelA, lesson: { course: { ownerId: userB } } },
      }),
    ).toBeNull();
  });

  it("media_calls của A không đọc được bằng điều kiện sở hữu của B", async () => {
    const reelA = randomUUID();
    await prisma.lessonReel.create({
      data: { id: reelA, lessonId: lessonA, courseId: courseA, contentVersion: 1, language: "vi", status: "synthesizing" },
    });
    const callA = await prisma.mediaCall.create({
      data: {
        lessonId: lessonA,
        reelId: reelA,
        provider: "mock",
        voice: "vi-default",
        clipId: "clip_01",
        objectKey: `reels/${lessonA}/${reelA}/clip_01.wav`,
        contentType: "audio/wav",
        byteSize: 1024,
        durationMs: 1200,
        status: "ready",
      },
    });

    const readableByA = await prisma.mediaCall.findMany({
      where: { lesson: { course: { ownerId: userA } } },
    });
    const readableByB = await prisma.mediaCall.findMany({
      where: { lesson: { course: { ownerId: userB } } },
    });

    expect(readableByA.map((c) => c.id)).toEqual([callA.id]);
    expect(readableByB).toHaveLength(0);
  });

  it("unique (lesson_id, content_version, language) báo P2002 khi trùng, cho phép khác language hoặc version", async () => {
    await prisma.lessonReel.create({
      data: { lessonId: lessonA, courseId: courseA, contentVersion: 1, language: "vi" },
    });

    await expect(
      prisma.lessonReel.create({
        data: { lessonId: lessonA, courseId: courseA, contentVersion: 1, language: "vi" },
      }),
    ).rejects.toMatchObject({ code: "P2002" });

    const enReel = await prisma.lessonReel.create({
      data: { lessonId: lessonA, courseId: courseA, contentVersion: 1, language: "en" },
    });
    const v2Reel = await prisma.lessonReel.create({
      data: { lessonId: lessonA, courseId: courseA, contentVersion: 2, language: "vi" },
    });

    expect(enReel.language).toBe("en");
    expect(v2Reel.contentVersion).toBe(2);
  });

  it("unique (reel_id, clip_id) báo P2002 khi trùng", async () => {
    const reelA = await prisma.lessonReel.create({
      data: { lessonId: lessonA, courseId: courseA, contentVersion: 1, language: "vi" },
    });

    await prisma.mediaCall.create({
      data: { lessonId: lessonA, reelId: reelA.id, provider: "mock", clipId: "clip_01" },
    });

    await expect(
      prisma.mediaCall.create({
        data: { lessonId: lessonA, reelId: reelA.id, provider: "mock", clipId: "clip_01" },
      }),
    ).rejects.toMatchObject({ code: "P2002" });
  });

  it("CHECK status và duration_ms/byte_size âm bị từ chối trên cả 3 bảng", async () => {
    await expect(
      prisma.lessonReel.create({
        data: { lessonId: lessonA, courseId: courseA, contentVersion: 1, language: "vi", status: "bogus" },
      }),
    ).rejects.toThrow();

    await expect(
      prisma.lessonReel.create({
        data: { lessonId: lessonA, courseId: courseA, contentVersion: 1, language: "vi", durationMs: -1 },
      }),
    ).rejects.toThrow();

    const reelA = await prisma.lessonReel.create({
      data: { lessonId: lessonA, courseId: courseA, contentVersion: 1, language: "vi" },
    });

    await expect(
      prisma.mediaCall.create({
        data: { lessonId: lessonA, reelId: reelA.id, provider: "mock", clipId: "c1", status: "bogus" },
      }),
    ).rejects.toThrow();

    await expect(
      prisma.mediaCall.create({
        data: { lessonId: lessonA, reelId: reelA.id, provider: "mock", clipId: "c2", byteSize: -10 },
      }),
    ).rejects.toThrow();

    await expect(
      prisma.mediaCall.create({
        data: { lessonId: lessonA, reelId: reelA.id, provider: "mock", clipId: "c3", durationMs: -5 },
      }),
    ).rejects.toThrow();

    await expect(
      prisma.lesson.update({
        where: { id: lessonA },
        data: { reelStatus: "bogus" },
      }),
    ).rejects.toThrow();
  });

  it("FK RESTRICT chặn xóa lesson còn reel và xóa reel còn media_call (P2003)", async () => {
    const reelA = await prisma.lessonReel.create({
      data: { lessonId: lessonA, courseId: courseA, contentVersion: 1, language: "vi" },
    });
    await prisma.mediaCall.create({
      data: { lessonId: lessonA, reelId: reelA.id, provider: "mock", clipId: "clip_01" },
    });

    await expect(
      prisma.lessonReel.delete({ where: { id: reelA.id } }),
    ).rejects.toMatchObject({ code: "P2003" });

    await expect(
      prisma.lesson.delete({ where: { id: lessonA } }),
    ).rejects.toMatchObject({ code: "P2003" });
  });

  it("dòng lessons cũ không truyền cột reel nhận mặc định reel_status = none và reel_version = 0", async () => {
    const lesson = await prisma.lesson.findUniqueOrThrow({ where: { id: lessonA } });
    expect(lesson.reelStatus).toBe("none");
    expect(lesson.reelVersion).toBe(0);
  });
});
