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

## Quét an toàn

- `git diff origin/main -- . ':!packages/db/generated'` quét được các từ khóa `password`, `secret`, `token`, `apikey`, `api_key`, `DATABASE_URL`, private key.
- Các khớp là tên trường fixture hợp lệ (`passwordHash`) hoặc sentinel test (`__SECRET_ANSWER__`, `secret`) và không chứa giá trị mật khẩu/JWT/API key/`DATABASE_URL` thật.
- `git status --porcelain` sạch; không có file `.env` hoặc file lạ được phát hiện trong thay đổi.

## Đỏ tạm thời

- Thay `reviewCardSchema` thành schema không strict và `question` thành object rỗng.
- Kết quả: 1 test đỏ, 56 test xanh.
- Sau hoàn tác: 57 test xanh.
