import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../src/lib/prisma.js";

// HNSW cosine skips zero vectors. Use two orthogonal unit vectors.
const vector384 = (first: 0 | 1) =>
  `[${[first, 1 - first, ...Array(382).fill(0)].join(",")}]`;

describe("W11 Wave 3 sources RAG schema", () => {
  let userId: string;
  let sourceId: string;
  const chunkIds = [randomUUID(), randomUUID()];

  beforeAll(async () => {
    userId = randomUUID();
    sourceId = randomUUID();
    await prisma.user.create({
      data: { id: userId, email: `w11-source-${randomUUID()}@sopiskill.test`, passwordHash: "fixture" },
    });
    await prisma.source.create({
      data: {
        id: sourceId, ownerId: userId, title: "Nguồn test",
        sourceType: "pdf", objectKey: "sources/test.pdf",
        sha256: "a".repeat(64), byteSize: 1024,
      },
    });
    await prisma.$executeRaw`
      INSERT INTO "source_chunks" ("id","source_id","chunk_index","section_anchor","content","embedding")
      VALUES (${chunkIds[0]}::uuid, ${sourceId}::uuid, 0, 'chuong-1', 'vector PostgreSQL',
              ${vector384(1)}::vector(384))`;
  });

  afterAll(async () => {
    await prisma.sourceChunk.deleteMany({ where: { sourceId } });
    await prisma.source.deleteMany({ where: { id: sourceId } });
    await prisma.user.deleteMany({ where: { id: userId } });
  });

  it("source chunk unique rejects duplicate sourceId and chunkIndex", async () => {
    await expect(prisma.$executeRaw`
      INSERT INTO "source_chunks" ("id","source_id","chunk_index","section_anchor","content")
      VALUES (${chunkIds[1]}::uuid, ${sourceId}::uuid, 0, 'chuong-1', 'trùng chunk')`)
      .rejects.toBeTruthy();
  });

  it("byteSize over 25 MB is rejected by database", async () => {
    await expect(prisma.source.create({
      data: {
        id: randomUUID(), ownerId: userId, title: "Quá lớn",
        sourceType: "pdf", objectKey: "sources/large.pdf",
        sha256: "b".repeat(64), byteSize: 26_214_401,
      },
    })).rejects.toBeTruthy();
  });

  it("cosine vector query returns ordered nearest chunks", async () => {
    await prisma.sourceChunk.deleteMany({ where: { sourceId, chunkIndex: 1 } });
    await prisma.$executeRaw`INSERT INTO "source_chunks" ("id","source_id","chunk_index","section_anchor","content","embedding")
      VALUES (${chunkIds[1]}::uuid, ${sourceId}::uuid, 1, 'chuong-2', 'vector thứ hai',
              ${vector384(0)}::vector(384))`;
    await prisma.$executeRaw`UPDATE "source_chunks" SET "embedding" = ${vector384(1)}::vector(384)
      WHERE "id" = ${chunkIds[0]}::uuid`;
    const rows = await prisma.$queryRaw<Array<{ id: string; distance: number }>>`
      SELECT "id", "embedding" <=> ${vector384(1)}::vector(384) AS "distance"
      FROM "source_chunks" WHERE "source_id" = ${sourceId}::uuid
      ORDER BY "embedding" <=> ${vector384(1)}::vector(384) LIMIT 2`;
    expect(rows.map((row) => row.id)).toEqual([chunkIds[0], chunkIds[1]]);
    expect(rows.map((row) => row.distance)).toEqual([0, 1]);
  });

  it("tsvector full-text query finds the matching chunk", async () => {
    const rows = await prisma.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "source_chunks"
      WHERE "source_id" = ${sourceId}::uuid
        AND "tsv" @@ plainto_tsquery('simple', 'PostgreSQL')
      LIMIT 1`;
    expect(rows[0]?.id).toBe(chunkIds[0]);
  });

  it("RESTRICT foreign key blocks deleting source with chunks", async () => {
    await expect(prisma.source.delete({ where: { id: sourceId } })).rejects.toBeTruthy();
  });
});
