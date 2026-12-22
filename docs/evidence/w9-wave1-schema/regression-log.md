# Nhật ký hồi quy W9-WAVE1-SCHEMA

Ngày chạy: 22/12/2026, khoảng 19:02–19:05.

## Chuẩn bị

- SHA nhánh `nguyen`: `86fbbd2`
- SHA `origin/main`: `b3bafe3`
- PostgreSQL: `16.15 (Debian 16.15-1.pgdg13+2)`
- Database: `sopiskill_test`
- Không có commit mới trên `origin/main` ngoài SHA đã merge.
- Docker PostgreSQL: container `sopiskill-postgres-1` đang chạy.
- `npm ci`: không cần chạy; không phát hiện thiếu dependency.
- Migration deploy: không có migration chờ áp dụng.

Các migration đã áp dụng:

1. `20261121151212_init`
2. `20261221051432_add_user_display_name_lesson_blocks`
3. `20261221060000_add_tutor_message_idempotency`
4. `20261222090000_add_shared_idempotency_keys`
5. `20261222090100_add_question_types`
6. `20261222090200_add_question_payloads`
7. `20261222090300_add_generation_quiz_wave1`
8. `20261222090400_add_user_stats_milestones_notifications`

## Kết quả lệnh

| Lệnh | Mã thoát | Dòng tổng kết thật | Kết quả |
|---|---:|---|---|
| `npm run typecheck -w @sopiskill/shared` | 0 | Không có dòng test; TypeScript kết thúc sạch | PASS |
| `npm run typecheck -w @sopiskill/db` | 0 | Không có dòng test; TypeScript kết thúc sạch | PASS |
| `npm run typecheck -w backend` | 0 | Không có dòng test; TypeScript kết thúc sạch | PASS |
| `npm test -w @sopiskill/shared` | 0 | `Test Files 1 passed (1)`; `Tests 52 passed (52)` | PASS |
| `npm test -w backend -- --no-file-parallelism` | 0 | `Test Files 33 passed \| 4 skipped (37)`; `Tests 182 passed \| 30 todo (212)`; `Duration 54.28s` | PASS |
| `npm run lint -w frontend` | 0 | Không có dòng tổng kết; ESLint kết thúc sạch | PASS |
| `npm run build -w frontend` | 0 | `✓ 164 modules transformed`; `built in 557ms`; có cảnh báo chunk lớn >500 KB | PASS |
| `backend/tests/wave1-schema-isolation.test.ts` | 0 | `Test Files 1 passed (1)`; `Tests 4 passed (4)` | PASS |
| `backend/tests/wave1-ownership.test.ts` | 0 | `Test Files 1 skipped (1)`; `Tests 10 todo (10)` | PASS với todo |
| `seed-demo` lần 1 trên `sopiskill_test` | 0 | `SopiSkill Demo Seed hoàn tất (idempotent)` | PASS |
| `seed-demo` lần 2 trên `sopiskill_test` | 0 | `SopiSkill Demo Seed hoàn tất (idempotent)` | PASS |

Build shared và generate Prisma client cũng chạy trước suite: đều thoát mã 0.

Một lần chạy JSON báo cáo chi tiết đã được thực hiện sau suite chính để phân loại file:

- `182 passed`
- `30 todo`
- `0 failed`
- `0 pending`

## Hồi quy W1–W8

| Nhóm | File | Test PASS | Todo |
|---|---|---:|---:|
| Auth W2–W4 | `auth-login.test.ts`, `auth-logout.test.ts`, `auth-me.test.ts`, `auth-refresh.test.ts`, `auth-register.test.ts`, `auth-session.test.ts`, `auth-learning-access.test.ts`, `frontend-auth-client.test.ts`, `frontend-auth-validation.test.ts` | 51 | 0 |
| Quiz và adaptive W3 | `knowledge-quiz.test.ts`, `quiz-attempt.test.ts`, `rule-mastery.test.ts`, `adaptive-demo.test.ts`, `adaptive-policy.test.ts`, `w4-adaptive-verification.test.ts`, `frontend-adaptive-client.test.ts` | 48 | 0 |
| Course/Lesson | `courses.test.ts`, `lessons.test.ts`, `skill-dag.test.ts` | 25 | 0 |
| Generation W6/W8 | `generation-adapter.test.ts`, `generation-ownership.test.ts`, `generation.test.ts`, `w8-multi-gen.test.ts`, `frontend-w8-multi-gen.test.ts` | 18 | 0 |
| Tutor W7 | `tutor-and-w7.test.ts`, `tutor-message-schema.test.ts`, `frontend-tutor-review-client.test.ts`, `tutor-hint-safety.test.ts`, `tutor-idempotency.test.ts`, `tutor-ownership.test.ts` | 9 | 20 |
| Idempotency và multi-type W8 | `idempotency-keys-schema.test.ts`, `question-version-schema.test.ts`, `w8-multi-gen.test.ts`, `frontend-w8-multi-gen.test.ts` | 14 | 0 |
| Security route matrix | `security-route-matrix.test.ts` | 10 | 0 |
| Security log | `security-log.test.ts` | 3 | 0 |
| W9 schema/ownership | `wave1-schema-isolation.test.ts`, `frontend-w9-wave1.test.ts`, `wave1-ownership.test.ts` | 8 | 10 |

Ghi chú: file nằm trong nhiều phạm vi chỉ được liệt kê theo nhóm ưu tiên để tránh cộng trùng.

## File skip/todo

Các file todo-only hiện có:

- `tutor-hint-safety.test.ts`: 2 todo
- `tutor-idempotency.test.ts`: 4 todo
- `tutor-ownership.test.ts`: 14 todo
- `wave1-ownership.test.ts`: 10 todo

Không phát hiện file bị skip ngoài 4 file todo-only này.

## Chênh lệch so với handover

- Không có chênh lệch số liệu: shared `52/52`, backend `33 passed + 4 skipped`, `182 passed + 30 todo`.
- Không phát hiện test thất bại.
- Build frontend có cảnh báo bundle lớn >500 KB nhưng lệnh thoát mã 0.

## Quét an toàn

Quét `git diff origin/main -- . ':!packages/db/generated'` với các mẫu `password`, `secret`, `token`, `apikey`, `api_key`, `DATABASE_URL`, `BEGIN .*PRIVATE`:

- `passwordHash`: tên trường hợp lệ trong Prisma/schema và tài liệu; không có giá trị thật.
- `Refresh Token`/`refreshToken`: tên hợp đồng/chỗ trống; không có token thật.
- `password fixture` trong test: chuỗi fixture giả, không phải mật khẩu thật.
- Không phát hiện `.env`, JWT, cookie, khóa riêng hoặc `DATABASE_URL` đầy đủ trong diff.
- `git status --porcelain` sạch trước khi tạo tài liệu chứng cứ và commit hồi quy.

## Chưa chạy được

Không có lệnh bắt buộc nào chưa chạy được.
