# W10-WAVE2-SCHEMA Regression Log

- Ngày giờ chạy: `2026-12-23`
- SHA `nguyen`: `a10c068`
- SHA `origin/main` merge: `83a64e5f07c93e99522b56eac4df9e319aebfa02`
- Nhánh: `nguyen`
- PostgreSQL: `16.15 (Debian 16.15-1.pgdg13+2)`
- PostgreSQL cấu hình: `127.0.0.1:55432`
- DB dev: `sopiskill_dev`
- DB test: `sopiskill_test`

| Lệnh | DB | Kết quả |
|---|---|---|
| `npx prisma format --schema=packages/db/prisma/schema.prisma` | không DB | PASS |
| `npx prisma generate --schema=packages/db/prisma/schema.prisma` | không DB | PASS |
| `npx prisma migrate deploy --config prisma7.config.ts` | test | PASS, cả hai migration Wave 2 đã áp dụng |
| `npx prisma migrate deploy --config prisma7.config.ts` | dev | PASS, cả hai migration Wave 2 đã áp dụng |
| `npm run typecheck -w @sopiskill/shared` | không DB | PASS |
| `npm run typecheck -w @sopiskill/db` | không DB | PASS |
| `npm run typecheck -w backend` | không DB | PASS |
| `npm test -w @sopiskill/shared` | không DB | PASS, 57 test |
| `npm run lint -w frontend` | không DB | PASS |
| `npm run build -w frontend` | không DB | PASS |
| `npm run build -w @sopiskill/db` | không DB | PASS, rebuild Prisma client |
| `npm test -w backend -- --no-file-parallelism` | test cố định | PASS, 37 file pass/5 skip; 193 test pass/40 todo; 69.04 giây |
| `npm run seed:demo -w backend` lần 1 | test | PASS, seed demo idempotent |
| `npm run seed:demo -w backend` lần 2 | test | PASS, seed demo idempotent |

## Đối soát hồi quy W1-W8

| Nhóm | File | Test PASS | Todo/skip |
|---|---|---:|---:|
| Auth W2-W4 | auth-login, auth-logout, auth-me, auth-refresh, auth-register, auth-session, auth-learning-access | 37 | 0 |
| Quiz và adaptive W3 | quiz-attempt, knowledge-quiz, rule-mastery, adaptive-policy, adaptive-demo, w4-adaptive-verification, skill-dag | 51 | 0 |
| Generation W6 | generation, generation-adapter, generation-ownership | 14 | 0 |
| Tutor W7 | tutor-and-w7, tutor-message-schema | 6 | 20 todo |
| Idempotency và multi-type W8 | idempotency-keys-schema, question-version-schema, w8-multi-gen | 11 | 0 |
| Security | security-route-matrix, security-log | 13 | 0 |
| Wave 1 | w9-wave1-be, wave1-schema-isolation, frontend-w9-wave1, wave1-ownership | 11 | 10 todo |
| Wave 2 | learner-skill-state-wave2, review-mistake-schema, wave2-schema-isolation, wave2-ownership | 8 | 10 todo |

Nhóm `todo-only`/skip chủ đích: `tutor-hint-safety.test.ts` (2 todo), `tutor-idempotency.test.ts` (4 todo), `tutor-ownership.test.ts` (14 todo), `wave1-ownership.test.ts` (10 todo), `wave2-ownership.test.ts` (10 todo). Không phát hiện file skip ngoài các file todo này.

## Chênh lệch so với handover

Không chênh lệch: Shared 57/57 PASS; backend 37 file PASS, 5 file todo-only/skip, 193 test PASS, 40 todo.

## Chẩn đoán unique NULL

- Hai `review_cards` trong cùng transaction được chèn thành công với `(user_id, skill_id)` trùng và `question_version_id = NULL` lần thứ hai.
- Kết luận: unique standard không chặn hai dòng khi `question_version_id` là NULL.
- Hai `learner_mistakes` trùng `(user_id, question_version_id)` bị DB báo duplicate key trên unique `learner_mistakes_user_id_question_version_id_key`; kiểm thử Prisma cũng báo `P2002` trong `review-mistake-schema.test.ts`.
- Transaction đã rollback/đóng trước khi kết thúc, không để fixture trong `sopiskill_test`.
- Đạt cần quyết định: thẻ theo câu hỏi với `questionVersionId NOT NULL`, hoặc partial unique index khi giữ thẻ theo kỹ năng.

## Migration bổ sung partial unique – 2026-12-23

- SHA trước sửa: `6dae12f`; SHA `origin/main`: `546bdae`.
- Commit migration/schema: `1397117`; commit DB tests: `eff07af`.
- PostgreSQL `16.15 (Debian 16.15-1.pgdg13+2)`; chỉ test trên `sopiskill_test`. Partial unique migration cũng được deploy lên `sopiskill_dev` theo yêu cầu.
- Trước migration, truy vấn đếm nhóm trùng NULL trả `0` trên test và dev; không có dữ liệu phải dọn.
- Migration `20261223180000_add_review_cards_skill_level_unique` đã được deploy cả test/dev. Sau khi hoàn tất, kiểm tra `pg_indexes` trả 1 index ở cả hai DB; kiểm tra trùng sau test vẫn là 0 nhóm.

| Lệnh | Mã thoát | Kết quả thật | Thời gian |
|---|---:|---|---:|
| `npx prisma format --schema=packages/db/prisma/schema.prisma` | 0 | Formatted schema | 0.06 giây |
| `npx prisma generate --schema=packages/db/prisma/schema.prisma` | 0 | Prisma Client generated | 0.41 giây |
| `npx prisma migrate deploy --config prisma7.config.ts` (test, ban đầu) | 0 | Applied `20261223180000_add_review_cards_skill_level_unique` | CLI không in tổng thời gian |
| `npx prisma migrate deploy --config prisma7.config.ts` (dev, ban đầu) | 0 | Applied `20261223180000_add_review_cards_skill_level_unique` | CLI không in tổng thời gian |
| `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script --config prisma7.config.ts` | 0 | Chỉ output `ALTER TABLE "user_stats" ALTER COLUMN "updated_at" SET DATA TYPE TIMESTAMP(3);`; không output drop partial index | CLI không in tổng thời gian |
| `npm run typecheck -w @sopiskill/db` | 0 | typecheck hoàn tất | 6.03 giây |
| `npm run typecheck -w backend` | 0 | typecheck hoàn tất | 9.57 giây |
| `npm test -w @sopiskill/shared` | 0 | 1 file passed; 57 tests passed | 1.39 giây |
| `npm test -w backend -- tests/review-card-unique-wave2.test.ts --no-file-parallelism` | 0 | 1 file passed; 6 tests passed | 1.06 giây |
| `npm test -w backend -- --no-file-parallelism` (sau sửa) | 0 | 39 files passed, 5 skipped; 202 tests passed, 40 todo | 84.57 giây |
| `npm run lint -w frontend` | 0 | eslint hoàn tất | 15.67 giây |
| `npm run build -w frontend` | 0 | Build thành công; cảnh báo bundle >500 kB | 15.61 giây |
| `npm run seed:demo -w backend` lần 1 | 0 | Seed hoàn tất/idempotent | 1.97 giây |
| `npm run seed:demo -w backend` lần 2 | 0 | Seed hoàn tất/idempotent | 1.94 giây |

### Thử nghiệm đỏ bắt buộc và phục hồi

- Tạm `DROP INDEX "review_cards_user_id_skill_id_null_question_key"` chỉ trên `sopiskill_test`.
- Lệnh `npm test -w backend -- tests/review-card-unique-wave2.test.ts -t 'rejects a second skill-level card' --no-file-parallelism`: exit 1, 1 test failed/5 skipped; lần insert thứ hai thành công ngoài ý muốn khi thiếu partial index.
- `prisma migrate deploy` tiếp theo báo `No pending migrations to apply` và không tái tạo index đã được ghi nhận. Tạo lại bằng đúng SQL migration; xác nhận index hiện hữu (`pg_indexes` count 1).
- Chạy lại file DB test: exit 0, 1 file/6 tests passed. Không còn fixture test và duplicate-group count sau khi test = 0.

### Chênh lệch so với mốc regression trước

- Shared giữ nguyên 57 PASS.
- Backend: 37 file/193 PASS thành 39 file/202 PASS, 5 skipped, 40 todo. Mức tăng 9 test: 6 ca mới của partial unique và 3 test W10 FE đã được merge từ `origin/main` SHA `546bdae` trước lượt chạy này.
- Không có test ngoài nhóm todo chủ đích bị skip; test lỗi duy nhất là thử nghiệm đỏ có chủ ý ở trên.

### Quét an toàn

- Quét diff tới `origin/main`, bỏ qua `packages/db/generated`: các khớp chỉ là tên fixture `passwordHash`, sentinel/field nhạy cảm trong unit test và tên trường hợp lệ; không thấy giá trị bí mật thật.
- Không có `.env` trong thay đổi hoặc file không thuộc phạm vi. Repo status được kiểm tra trước commit.

## Quét an toàn

- `git diff origin/main -- . ':!packages/db/generated'` quét được các từ khóa `password`, `secret`, `token`, `apikey`, `api_key`, `DATABASE_URL`, private key.
- Các khớp là tên trường fixture hợp lệ (`passwordHash`) hoặc sentinel test (`__SECRET_ANSWER__`, `secret`) và không chứa giá trị mật khẩu/JWT/API key/`DATABASE_URL` thật.
- `git status --porcelain` sạch; không có file `.env` hoặc file lạ được phát hiện trong thay đổi.

## Đỏ tạm thời

- Thay `reviewCardSchema` thành schema không strict và `question` thành object rỗng.
- Kết quả: 1 test đỏ, 56 test xanh.
- Sau hoàn tác: 57 test xanh.
