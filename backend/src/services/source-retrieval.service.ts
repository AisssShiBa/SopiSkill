import { rankExcerpts } from "./semantic-ranking.js";
import { createHash } from "node:crypto";
import { prisma } from "../lib/prisma.js";

// Cùng phép chiếu hashing 384 chiều với ai-service /embed. Đây là mốc từ vựng.
export function hashingVector(text: string): string {
    const vector = Array<number>(384).fill(0);
    for (const token of text.toLowerCase().split(/\s+/u)) {
        if (!token) continue;
        const digest = createHash("sha256").update(token).digest();
        vector[digest.readUInt32BE(0) % vector.length] += digest[4] & 1 ? -1 : 1;
    }
    const norm = Math.hypot(...vector) || 1;
    return JSON.stringify(vector.map(value => Number((value / norm).toFixed(6))));
}

export interface SourceExcerpt {
    anchor: string;
    content: string;
}

// Lọc quyền và chương trước cả hai phép xếp hạng. Tài liệu cũ chưa có vector
// vẫn có thể khớp theo từ khóa. Không sử dụng nội dung ngoài phạm vi đã chọn.
export async function retrieveSource(
    userId: string, sourceId: string, anchors: string[], query: string, forGeneration = false,
): Promise<SourceExcerpt[]> {
    const terms = [...new Set(query.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])].slice(0, 64);
    const search = terms.join(" | ");
    const vector = hashingVector(query);
    const candidates = await prisma.$queryRaw<SourceExcerpt[]>`
        WITH allowed AS (
            SELECT c.chunk_index, c.section_anchor, left(c.content, 1200) AS excerpt,
                ts_rank_cd(c.tsv, to_tsquery('simple', ${search})) AS lexical,
                1 - (c.embedding <=> ${vector}::vector) AS similarity
            FROM source_chunks c JOIN sources s ON s.id = c.source_id
            WHERE s.id = ${sourceId}::uuid AND (s.owner_id = ${userId}::uuid OR s.is_public)
              AND s.status = 'ready'
              AND (${anchors.length} = 0 OR c.section_anchor = ANY(${anchors}::text[]))
        ), ranked AS (
            SELECT *,
                CASE WHEN lexical > 0 THEN 1.0 / (60 + row_number() OVER (ORDER BY lexical DESC, chunk_index)) ELSE 0 END
              + CASE WHEN similarity > 0 THEN 1.0 / (60 + row_number() OVER (ORDER BY similarity DESC NULLS LAST, chunk_index)) ELSE 0 END AS score
            FROM allowed
        )
        SELECT section_anchor AS anchor, excerpt AS content FROM ranked
        WHERE ${forGeneration} OR lexical > 0
        ORDER BY score DESC, chunk_index LIMIT ${process.env.RAG_RERANKER === "e5" ? 12 : 5}
    `;
    return (await rankExcerpts(query, candidates)).slice(0, 5);
}
