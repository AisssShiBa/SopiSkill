# W11-WAVE3-SCHEMA – Regression Log

| Thuộc tính | Giá trị |
|---|---|
| SHA nguyen trước commit log | `3ec933f` |
| SHA origin/main đã merge | `22c1fdeba076221085089c52d9cd843fc3427127` |
| PostgreSQL | 16.16; pgvector 1.0.0 |
| DB test | `sopiskill_test` |
| Ngày giờ chạy | 2026-12-25T10:49–10:53+07:00 |

## Lệnh và kết quả

| Lệnh | Kết quả |
|---|---|
| `npm run typecheck -w @sopiskill/shared` | PASS |
| `npm run typecheck -w @sopiskill/db` | PASS |
| `npm run typecheck -w backend` | PASS |
| `npm test -w @sopiskill/shared` | PASS 66/66 |
| `npm test -w backend -- --no-file-parallelism` trên test | PASS 222, 58 TODO, 44 file PASS, 7 file SKIP; 41.92s |
| `npm run lint -w frontend` | PASS |
| `npm run build -w frontend` | PASS |
| `npm run seed:demo -w backend` hai lần | PASS/PASS |
| `prisma migrate deploy` test | PASS, 13 migrations |
| `prisma migrate deploy` test_fresh | PASS, 13 migrations |
| `seed-demo` hai lần trên test | PASS/PASS |
| Nguồn Wave 3 riêng | PASS 5/5 |
| Learner memory riêng | PASS 5/5 |
| Isolation Wave 3 riêng | PASS 5/5 |
| Ownership Wave 3 TODO | PASS runner; 9 TODO |
| Internal security TODO | PASS runner; 9 TODO |
| Review Card/Wave2/Wave1 riêng | PASS 13/13 |
| `prisma migrate diff` test | NOT_EMPTY do HNSW/GIN/tsvector |

## Baseline hồi quy

- Trước task theo `origin/main`: 46 backend test files (đo bằng inventory).
- Sau task: 51 backend test files.
- Không có test production fail trong full backend suite.

## Hồi quy theo nhóm

| Nhóm | File PASS | Test PASS | TODO |
|---|---:|---:|---:|
| Auth W2–W4 | 9 | 51 | 0 |
| Quiz và adaptive W3 | 6 | 41 | 0 |
| Generation W6 | 3 | 14 | 0 |
| Tutor W7 | 6 | 9 | 20 |
| Idempotency/multi-type W8 | 4 | 11 | 4 |
| Security route matrix/log | 2 | 13 | 0 |
| Wave 1 | 4 | 11 | 10 |
| Wave 2 (incl. route W10) | 7 | 19 | 10 |
| Wave 3 | 6 | 18 | 18 |

Độ lệch với handover trước: không có. Handover ghi 66 shared, 222 backend PASS, 58 TODO, 44 file PASS/7 file SKIP; kết quả regression này khớp hoàn toàn.

## File TODO/SKIP có chủ đích

- `tutor-hint-safety.test.ts`: 2 TODO.
- `tutor-idempotency.test.ts`: 4 TODO.
- `tutor-ownership.test.ts`: 14 TODO.
- `wave1-ownership.test.ts`: 10 TODO.
- `wave2-ownership.test.ts`: 10 TODO.
- `wave3-internal-security.test.ts`: 9 TODO.
- `wave3-ownership.test.ts`: 9 TODO.

## Chẩn đoán hạ tầng và migration

- Container đang chạy: `sopiskill-pgvector-temp`, image `pgvector/pgvector:pg16`.
- PostgreSQL: `16.16`.
- `sopiskill_test_fresh` đã tạo riêng, deploy 13 migration thành công, có extension `vector`.
- `DROP DATABASE sopiskill_test_fresh` đã thực hiện.
- Hai index thực tế trên `sopiskill_test`:
  - `source_chunks_embedding_hnsw_idx`: HNSW cosine.
  - `source_chunks_tsv_gin_idx`: GIN.
- Với fixture tạm trong transaction và `SET enable_seqscan=off`, truy vấn cosine dùng `source_chunks_embedding_hnsw_idx`; truy vấn FTS dùng bitmap scan trên `source_chunks_tsv_gin_idx`. Rollback đã hoàn tác fixture.
- `prisma migrate diff` output nguyên văn:

```text
[*] Changed the `source_chunks` table
  [-] Removed index on columns (embedding)
  [-] Removed index on columns (tsv)
  [*] Altered column `tsv` (changed from Nullable to Required, default changed from `Some(DbGenerated(Some("to_tsvector('simple'::regconfig, content)")))` to `None`)
```

Không phát hiện DROP index partial unique `review_cards_user_id_skill_id_null_question_key`.

- Sau cleanup: `sources=0`, `learner_memory_notes=0`, `review_cards=0`, `learner_mistakes=0`.

## Quét an toàn

- Không có giá trị JWT, mật khẩu thật, cookie, LLM key, private key hoặc `DATABASE_URL` đầy đủ trong diff.
- Các dòng khớp là tên trường fixture hợp lệ: `passwordHash`, `secret` trong mô tả HMAC, sentinel `__SECRET_ANSWER__`, và label `token` cho test TODO.
- Không phát hiện file `.env` hoặc file lạ được thêm; generated Prisma hiện là thay đổi workspace trước regression và không thuộc commit docs.

## Thử nghiệm bảo mật

- Sentinel strict: có đỏ tạm rồi xanh sau hoàn tác.
- Route/HMAC/zip-bomb: NOT_RUN, thuộc W11-WAVE3-BE.
