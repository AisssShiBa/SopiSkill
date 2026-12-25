# Handover W11-WAVE3-Schema – Nguyễn

## 1. Phạm vi và trạng thái

- Branch: `nguyen`
- `origin/main` đã merge: `22c1fdeba076221085089c52d9cd843fc3427127`
- Không push.
- Chỉ chốt schema, hợp đồng, migration và test. Không bật route, SSE, Redis, MinIO, AI service hoặc frontend runtime.

## 2. Commit

| Tiêu chí | Commit |
|---|---|
| Việc 0 pgvector | `0bc5eb3 chore(infra): use pgvector image for Postgres` |
| Sửa UserStats updatedAt | `b20d226 fix(db): align user_stats.updated_at with migration` |
| Tiêu chí 1 Sources/RAG | `c9d5eae feat(db): add sources and RAG schema` |
| Tiêu chí 2 Memory/Tutor | `e51abbd feat(db): add learner memory and Tutor SSE columns` |
| Tiêu chí 3 hợp đồng/API | `e2fbc71 feat(contract): add W11 Wave 3 shared and API contracts` |
| Tiêu chí 4 contract tests | `a7b5705 test(contract): add W11 Wave 3 sentinel and strict contract cases` |
| Tiêu chí 5 DB/isolation/security | `3b49780 test(db): add W11 Wave 3 schema isolation and security frames` |
| Tương thích citation FE | `d7c4904 fix(contract): preserve verified citation field for FE compatibility` |

## 3. pgvector

- Trước: image `postgres:16`, `pg_available_extensions` không có `vector`.
- Đã đổi DUY NHẤT `compose.yaml` sang `pgvector/pgvector:pg16`.
- Sau khi recreate bằng container pgvector tạm trên volume hiện có: `vector`, default version `1.0.0`.
- Các thành viên phải chạy `docker compose pull && docker compose up -d postgres`.
- Môi trường Windows đã chặn cổng compose `127.0.0.1:55432` do Windows port exclusion; lần kiểm tra migration dùng container tạm port `56300`, không đổi compose ngoài image.

## 4. Migration

### 4.1 Sources/RAG

File: `packages/db/prisma/migrations/20261225100000_add_sources_rag_tables/migration.sql`

```sql
CREATE EXTENSION IF NOT EXISTS vector;
-- sources, source_chunks, source_figures, course_sources, lesson_citations
-- byte_size/check, source type/status/role checks
-- unique source chunk, HNSW cosine, GIN tsv
-- mọi foreign key ON DELETE RESTRICT
```

### 4.2 Learner Memory/Tutor

File: `packages/db/prisma/migrations/20261225103000_add_learner_memory_tutor_columns/migration.sql`

```sql
CREATE TABLE learner_memory_notes (...);
-- unique (user_id, dedupe_key), index (user_id, enabled)
ALTER TABLE tutor_messages
  ADD COLUMN visuals_json JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN capabilities_json JSONB NOT NULL DEFAULT '[]';
```

Prisma đã format/generate. Deploy thật:

- `sopiskill_test`: PASS, 13 migration đã áp dụng.
- `sopiskill_dev`: PASS qua container pgvector tạm trên volume hiện có.
- `seed-demo`: PASS hai lần liên tiếp, idempotent.

`prisma migrate diff` trên test và dev: đều còn diff cùng loại vì Prisma không biểu diễn trực tiếp HNSW/GIN/tsvector db-generated:

- bỏ index HNSW `embedding`;
- bỏ index GIN `tsv`;
- tsv khác nullable/default sinh `to_tsvector('simple', content)`.

`UserStats.updatedAt` đã khớp `@db.Timestamptz(3)`.

## 5. Kết quả kiểm tra

| Nhóm | Kết quả |
|---|---|
| Shared typecheck | PASS |
| DB typecheck | PASS |
| Backend typecheck | PASS |
| Shared test | PASS 66/66 |
| Backend full | PASS 222, TODO 58, 44 file PASS/7 file SKIP |
| Focused schema DB | PASS 15/15 |
| Frontend lint | PASS |
| Frontend build | PASS |
| Seed-demo hai lần | PASS |
| pgvector | PASS |

Regression chạy lại lần 2026-12-25: backend 222 PASS/58 TODO/44 file PASS/7 file SKIP; shared 66/66; DB riêng 15/15; không có chênh lệch so với handover. Chi tiết tại [regression-log.md](../evidence/w11-wave3-schema/regression-log.md).

## 6. Thử nghiệm đỏ

- Shared strict/sentinel: bỏ `strictObject` ở sự kiện SSE `delta`, chạy shared test; 1 test sentinel đỏ (field thừa được parse thành công).
- Đã hoàn tác `delta` về `strictObject`, chạy lại: 66/66 PASS.
- HMAC, zip-bomb, XML external entity: NOT_RUN do chưa có AI service/W11-WAVE3-BE.

## 7. Hợp đồng FE

| Trường/chủ đề | Shared | FE Hữu | Kết luận |
|---|---|---|---|
| source brief sections | anchor/title bắt buộc, page optional/null | shared parse tương thích | PASS |
| source item | không objectKey/sha256 | FE không dùng hai trường public | PASS |
| upload/ingest | objectKey/header optional | FE đã parse | PASS |
| memory note | strict theo mẫu FE | FE parse PASS | PASS |
| tutor visual | plot/code/diagram strict | FE union tương thích | PASS |
| citations quote | tối đa 500; verified optional | FE quote cũ tối đa 2000 nhưng sample dùng ít hơn 500 | Shared chặt nhưng không làm FE build fail; bảng FE/BE cần thống nhất 500 |
| generation source | sourceId + selected anchors có superRefine | FE gửi đúng optional | PASS |

## 8. Bất biến bảo mật

- DTO source public không chứa `objectKey`/`sha256`.
- Upload response mới được phép có `objectKey`.
- Tutor SSE không chứa đáp án qua strict union và sentinel test.
- `dedupeKey NULL` có thể lặp theo đúng unique của PostgreSQL.
- Source public có `owner_id NULL` và không bị owner A/B sửa qua điều kiện sở hữu.

## 9. Route và todo chưa làm

`backend/tests/wave3-ownership.test.ts` có todo cho:

- 401, 400 ID/query
- 404 chéo owner cho source/figure/memory/session
- owner 200 và shared schema
- ingest idempotency replay/cross-user
- 413/415
- memory PATCH/DELETE
- `/stop`
- SSE sentinel

`backend/tests/wave3-internal-security.test.ts` có todo cho HMAC sai/thiếu/lệch/replay/constant-time và zip-bomb/XML/path traversal/file size.

Vẫn còn `wave1-ownership.test.ts` và `wave2-ownership.test.ts` là todo dù route đã merge; không sửa theo phạm vi. Cần Đạt quyết định bật hoặc xóa todo trùng khi route merge.

## 10. Đề xuất cần duyệt

- Đạt: dùng `vector(384)`; nếu đổi 768 cần migration và provider tương thích.
- Đạt/Leader: quy ước `unique(owner_id, sha256)` với owner NULL.
- Đạt: hợp đồng HMAC-SHA256 và replay constant-time.
- Đạt/Hữu: thống nhất `citations.quote` tối đa 500.
- Đạt/Hữu: mã 413/415 và status source.
- Đạt: HNSW/GIN và `to_tsvector('simple')`.
- Nhóm: toàn bộ thành viên chạy `docker compose pull && docker compose up -d postgres`.

## 11. Nội dung PR dự kiến

Tiêu đề: `feat(schema): add W11 Wave 3 sources, RAG and memory schema`
