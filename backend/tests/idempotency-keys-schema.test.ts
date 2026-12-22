import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { prisma } from "../src/lib/prisma.js";

describe("IdempotencyKey shared-table schema", () => {
  let userAId: string;
  let userBId: string;

  beforeAll(async () => {
    userAId = randomUUID();
    userBId = randomUUID();
    await prisma.user.createMany({
      data: [
        { id: userAId, email: `w8-a-${randomUUID()}@sopiskill.test`, passwordHash: "fixture" },
        { id: userBId, email: `w8-b-${randomUUID()}@sopiskill.test`, passwordHash: "fixture" },
      ],
    });
  });

  afterAll(async () => {
    await prisma.idempotencyKey.deleteMany({ where: { userId: { in: [userAId, userBId] } } });
    await prisma.user.deleteMany({ where: { id: { in: [userAId, userBId] } } });
  });

  it("cùng user, scope, key lần hai bị P2002", async () => {
    const key = randomUUID();
    await prisma.idempotencyKey.create({
      data: {
        userId: userAId,
        scope: "quiz_submit",
        key,
        requestHash: "hash-a",
        expiresAt: new Date(Date.now() + 86400000),
      },
    });
    await expect(prisma.idempotencyKey.create({
      data: {
        userId: userAId,
        scope: "quiz_submit",
        key,
        requestHash: "hash-a",
        expiresAt: new Date(Date.now() + 86400000),
      },
    })).rejects.toMatchObject({ code: "P2002" });
  });

  it("cùng key khác scope hợp lệ", async () => {
    const key = randomUUID();
    await prisma.idempotencyKey.create({
      data: { userId: userAId, scope: "quiz_submit", key, requestHash: "hash-quiz", expiresAt: new Date(Date.now() + 86400000) },
    });
    await prisma.idempotencyKey.create({
      data: { userId: userAId, scope: "generation_create", key, requestHash: "hash-gen", expiresAt: new Date(Date.now() + 86400000) },
    });
  });

  it("cùng key/ scope khác user độc lập và truy vấn không lẫn responseBody", async () => {
    const key = randomUUID();
    await prisma.idempotencyKey.create({
      data: {
        userId: userAId, scope: "tutor_message", key, requestHash: "hash-a",
        statusCode: 200, responseBody: { owner: "A" },
        expiresAt: new Date(Date.now() + 86400000),
      },
    });
    await prisma.idempotencyKey.create({
      data: {
        userId: userBId, scope: "tutor_message", key, requestHash: "hash-b",
        statusCode: 200, responseBody: { owner: "B" },
        expiresAt: new Date(Date.now() + 86400000),
      },
    });
    const a = await prisma.idempotencyKey.findUnique({
      where: { userId_scope_key: { userId: userAId, scope: "tutor_message", key } },
    });
    const b = await prisma.idempotencyKey.findUnique({
      where: { userId_scope_key: { userId: userBId, scope: "tutor_message", key } },
    });
    expect(a?.responseBody).toEqual({ owner: "A" });
    expect(b?.responseBody).toEqual({ owner: "B" });
  });

  it("requestHash khác nhau được phát hiện để service sau này trả 409", async () => {
    const key = randomUUID();
    await prisma.idempotencyKey.create({
      data: { userId: userAId, scope: "generation_create", key, requestHash: "hash-a", expiresAt: new Date(Date.now() + 86400000) },
    });
    await prisma.idempotencyKey.create({
      data: { userId: userBId, scope: "generation_create", key, requestHash: "hash-b", expiresAt: new Date(Date.now() + 86400000) },
    });
    const rows = await prisma.idempotencyKey.findMany({ where: { scope: "generation_create", key } });
    expect(rows).toHaveLength(2);
    expect(rows.find((row) => row.userId === userAId)?.requestHash).not.toBe(
      rows.find((row) => row.userId === userBId)?.requestHash,
    );
  });

  it("dòng đang xử lý hợp lệ rồi có thể update thành hoàn tất", async () => {
    const key = randomUUID();
    const pending = await prisma.idempotencyKey.create({
      data: { userId: userAId, scope: "tutor_message", key, requestHash: "hash-pending", expiresAt: new Date(Date.now() + 86400000) },
    });
    expect(pending.statusCode).toBeNull();
    expect(pending.responseBody).toBeNull();
    const completed = await prisma.idempotencyKey.update({
      where: { id: pending.id },
      data: { statusCode: 200, responseBody: { data: "ok" } },
    });
    expect(completed.statusCode).toBe(200);
  });

  it("dọn hàng hết hạn chỉ xóa dòng hết hạn", async () => {
    await prisma.idempotencyKey.deleteMany({ where: { userId: userAId } });
    await prisma.idempotencyKey.create({
      data: { userId: userAId, scope: "quiz_submit", key: randomUUID(), requestHash: "expired", expiresAt: new Date(Date.now() - 1000) },
    });
    await prisma.idempotencyKey.create({
      data: { userId: userAId, scope: "quiz_submit", key: randomUUID(), requestHash: "active", expiresAt: new Date(Date.now() + 86400000) },
    });
    await prisma.idempotencyKey.deleteMany({ where: { expiresAt: { lt: new Date() } } });
    const remaining = await prisma.idempotencyKey.findMany({ where: { userId: userAId } });
    expect(remaining).toHaveLength(1);
    expect(remaining[0].requestHash).toBe("active");
  });

  it("không route nào đọc bảng idempotency_keys trong inventory hiện tại", () => {
    const backendRoot = resolve(import.meta.dirname, "../src");
    const routeFiles = readdirSync(resolve(backendRoot, "routes"), { withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => resolve(backendRoot, "routes", entry.name));
    const routeText = routeFiles.map((file) => readFileSync(file, "utf8")).join("\n");
    expect(routeText).not.toContain("prisma.idempotencyKey");
    expect(routeText).not.toContain("idempotency_keys");
  });
});
