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

const INTERNAL_STOPWORDS = new Set([
    "the", "and", "for", "with", "from", "that", "this", "into", "about", "learn", "course", "basics",
    "học", "khóa", "môn", "cách", "của", "cho", "với", "trong", "các", "một", "những", "cơ", "bản", "nâng", "cao",
    "từ", "đến", "về", "là", "và", "để", "người", "mới", "bắt", "đầu", "mục", "tiêu", "bài",
]);

/**
 * Silent internal RAG lookup across the curated public library (`is_public = true`, `owner_id IS NULL`).
 * Never exposes book titles, source IDs, or catalog metadata to users — returns only anonymous excerpts
 * (`lib-1`, `lib-2`, ...) to ground topic-only course generation.
 */
export async function retrieveInternalLibrary(query: string, limit = 5): Promise<SourceExcerpt[]> {
    const rawTerms = [...new Set(query.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? [])];
    const terms = rawTerms
        .filter((t) => !INTERNAL_STOPWORDS.has(t))
        .sort((a, b) => b.length - a.length)
        .slice(0, 8);
    if (terms.length === 0) return [];

    const orQuery = terms.join(" | ");
    const andQuery = terms.slice(0, 3).join(" & ");
    const vector = hashingVector(query);

    const runQuery = async (tsExpr: string): Promise<SourceExcerpt[]> => {
        const rows = await prisma.$queryRaw<Array<{ content: string }>>`
            WITH matched AS (
                SELECT left(c.content, 1100) AS content,
                    ts_rank_cd(c.tsv, to_tsquery('simple', ${tsExpr})) AS lexical,
                    1 - (c.embedding <=> ${vector}::vector) AS similarity
                FROM source_chunks c
                JOIN sources s ON s.id = c.source_id
                WHERE s.is_public = true
                  AND s.owner_id IS NULL
                  AND s.status = 'ready'
                  AND c.tsv @@ to_tsquery('simple', ${tsExpr})
                ORDER BY lexical DESC
                LIMIT 30
            )
            SELECT content FROM matched
            ORDER BY (lexical * 0.7 + COALESCE(similarity, 0) * 0.3) DESC
            LIMIT ${process.env.RAG_RERANKER === "e5" ? 12 : Math.max(limit, 5)}
        `;
        return rows.map((row, idx) => ({ anchor: `lib-${idx + 1}`, content: row.content }));
    };

    try {
        let candidates = terms.length >= 2 ? await runQuery(andQuery) : [];
        if (candidates.length < 2) {
            candidates = await runQuery(orQuery);
        }
        if (candidates.length === 0) return [];
        const ranked = await rankExcerpts(query, candidates);
        return ranked.slice(0, limit).map((item, idx) => ({
            anchor: `lib-${idx + 1}`,
            // Strip internal "[Book: ... | Section: ...]" header so generated lessons never leak catalog book titles.
            content: item.content.replace(/^\[Book:[^\]]*\]\s*/i, "").trim(),
        }));
    } catch {
        return [];
    }
}
