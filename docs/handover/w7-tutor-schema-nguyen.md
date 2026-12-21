# Bàn giao Tuần 7 - W7-TUTOR-SCHEMA - Nguyên

## Tổng quan

- Branch: `nguyen`
- Đã `git fetch origin`, checkout `nguyen`, merge `origin/main`.
- SHA `origin/main` đã merge: `91ffd29`.
- Không push, không tạo branch mới, không thay đổi route Tutor hoặc gọi LLM thật.

## Trạng thái 6 tiêu chí

| Tiêu chí | Trạng thái | Nội dung |
|---|---|---|
| 1 - Prisma migration | Hoàn tất | Thêm `User.displayName` và `Lesson.blocks`, migration nullable, deploy dev/test, seed idempotent |
| 2 - Shared/API contracts | Hoàn tất | Thêm tutor.ts; auth/course optional fields; API và shared docs; 37 shared tests |
| 3 - Tutor ownership | NOT_RUN | Route TUTOR-01/02/03 chưa có; đã tạo fixture và 14 ca `it.todo` trong `backend/tests/tutor-ownership.test.ts`; test route thật thuộc W7-TUTOR-LLM |
| 4 - Không lộ đáp án | Một phần | Shared Tutor strict và test answer fields đã chạy; payload sentinel/buildTutorContext và route E2E NOT_RUN, chờ W7-TUTOR-LLM |
| 5 - Validation/log/idempotency | Một phần | LLM fetch error đã sanitize; migration idempotency và test Prisma đã chạy; validation/route idempotency NOT_RUN chờ route |
| 6 - Kiểm tra cuối | Hoàn tất | Typecheck/build/lint/full backend đã chạy; handover, diff và secret grep đã thực hiện |

## Commit theo tiêu chí

| Tiêu chí | Commit |
|---|---|
| 1 | `0009a6f feat(db): add nullable tutor schema fields` |
| 2 | `6e77684 feat(shared): add tutor and backward-compatible DTO contracts` |
| 3 | `79ba785 test(tutor): add ownership cases for absent route` |
| 4 | `9131fde test(tutor): add hint safety placeholders` |
| 5 | `0437db0 fix(security): sanitize tutor key and provider errors` |
| migration 2 | Hoàn tất | `1580469 feat(db): add tutor message idempotency columns` |
| test schema | Hoàn tất | `2eeff28 test(db): cover tutor message idempotency schema` |
| API contract | Hoàn tất | `372b192 docs(api): document tutor replay fields` |

## Database và migration

- Database test: `sopiskill_test`.
- Database dev: `sopiskill_dev`.
- Migration mới: `20261221051432_add_user_display_name_lesson_blocks`.
- SQL migration chỉ chứa hai `ALTER TABLE ... ADD COLUMN` nullable: `lessons.blocks JSONB` và `users.display_name VARCHAR(80)`.
- Không default, không backfill, không đổi kiểu/xóa cột hiện có.
- `prisma migrate deploy`: test PASS (không có migration chờ); dev PASS (migration mới đã áp dụng).
- `prisma generate`: PASS.
- `seed-demo`: chạy hai lần liên tiếp trên `sopiskill_test`, cả hai PASS và idempotent.
- Dữ liệu Lesson chỉ có `content` và User không có `displayName` vẫn được đọc qua schema mới vì hai cột đều nullable.

### Migration thứ hai: TutorMessage idempotency

- Migration: `20261221060000_add_tutor_message_idempotency`.
- Schema thêm `idempotencyKey String?`, `requestHash String?`, `replyMessageId String? @unique`, unique `[sessionId, idempotencyKey]`, và quan hệ tự tham chiếu `replyMessage/repliedFrom` trên `TutorMessage`.
- Không sửa migration `20261221051432_add_user_display_name_lesson_blocks`.
- SQL:

```sql
ALTER TABLE "tutor_messages" ADD COLUMN "idempotency_key" UUID,
ADD COLUMN "reply_message_id" UUID,
ADD COLUMN "request_hash" VARCHAR(128);
CREATE UNIQUE INDEX "tutor_messages_reply_message_id_key" ON "tutor_messages"("reply_message_id");
CREATE UNIQUE INDEX "tutor_messages_session_id_idempotency_key_key" ON "tutor_messages"("session_id", "idempotency_key");
ALTER TABLE "tutor_messages" ADD CONSTRAINT "tutor_messages_reply_message_id_fkey"
FOREIGN KEY ("reply_message_id") REFERENCES "tutor_messages"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
```

- `prisma migrate deploy`: PASS trên `sopiskill_test` và `sopiskill_dev`.
- `prisma generate`: PASS; đã chạy build `@sopiskill/db` sau generate để backend nhận field mới.
- Seed demo chạy hai lần trên `sopiskill_test`: PASS/idempotent.
- Test trực tiếp `backend/tests/tutor-message-schema.test.ts`: 4/4 PASS trên `sopiskill_test`, gồm P2002 duplicate, cross-session, NULL và reply unique.

## Kiểm tra thực tế

| Lệnh | Kết quả |
|---|---|
| `npm test -w @sopiskill/shared` | PASS: 1 file, 37 tests |
| `npm run typecheck -w @sopiskill/shared` | PASS |
| `npm run typecheck -w @sopiskill/db` | PASS |
| `npm run typecheck -w backend` | PASS |
| `npm run build -w frontend` | PASS |
| `npm run lint -w frontend` | PASS |
| `npm test -w backend -- --no-file-parallelism` trên `sopiskill_test` | PASS: 25 files passed, 3 files skipped, 155 tests passed, 20 todo |
| `npm run seed:demo -w backend` chạy hai lần trên `sopiskill_test` | PASS/idempotent |

## Thử nghiệm đỏ

- Shared strict đã từ chối field đáp án `answerKey`/`correctOptionId` và `role: system`.
- `buildTutorContext`/hàm context Tutor không tồn tại nên chưa có fixture sentinel và chưa chạy thử nghiệm đỏ ngữ cảnh LLM.
- Adapter provider trước sửa có thể truyền exception fetch nguyên bản ra ngoài; đã thuần hóa thành `LLM_PROVIDER_ERROR` với message không chứa key. Test security log thêm ca `LLM_API_KEY` sentinel và chạy trong backend suite.
- Thử nghiệm đỏ migration: tạm bỏ unique index `[sessionId, idempotencyKey]` trên `sopiskill_test`, test duplicate cùng session thất bại vì không còn P2002 (1 test fail, 3 test pass); đã hoàn tác bằng `CREATE UNIQUE INDEX` và rerun 4/4 PASS.

## Cần Hữu và Đạt biết

- Thay đổi Prisma cần Hữu và Đạt duyệt.
- Các field mới trong shared contract là optional để giữ tương thích; sau khi W7-TUTOR-LLM merge cần siết thành bắt buộc:
  - `displayName`
  - `progress`
  - `resumeLessonId`
- Đề xuất TUTOR-01..03 và policy hint-first nằm trong `docs/API_CONTRACTS.md`; route chưa triển khai.
- Migration idempotency riêng đã được thêm và deploy sau khi Đạt đồng ý: `idempotencyKey`, `requestHash`, `replyMessageId` và unique `[sessionId, idempotencyKey]`.
- Route-level ownership, hint LLM, route validation và idempotency đang NOT_RUN chờ W7-TUTOR-LLM.
- W7-TUTOR-LLM cần bật các `it.todo` sau khi route merge: ownership TUTOR-01/02/03, sentinel answer-key, thiếu/sai Idempotency-Key, retry conflict và validation; đồng thời thêm ba route TUTOR vào `security-route-matrix.test.ts`.

## Chưa làm

- Không cài route Tutor.
- Không cài LLM adapter Tutor/`buildTutorContext`.
- Không đổi response AUTH/COURSE/LESSON runtime.
- Không thêm cột idempotency Prisma.
- Không push hoặc merge nhánh.

## Diff và secret

- `git diff origin/main --` đã kiểm tra; phạm vi diff nằm trong schema/migration/generated client/shared/backend test/docs.
- Grep `password|secret|token|key|apikey` trong các file nguồn/doc/migration mới không tìm thấy kết quả ngoài pattern test có tên trường chung hoặc sentinel.
- Không commit `.env`, JWT, mật khẩu thật, cookie hoặc LLM key thật.

## Nội dung PR dự kiến

- Tiêu đề: `feat(tutor): add W7 Tutor schema and shared contracts`
- Mô tả: thêm hai cột nullable, migration deploy cho dev/test, shared DTO strict và optional tương thích, tài liệu TUTOR-01..03, test NOT_RUN cho route chưa có, và an toàn log provider key.
- Reviewer đề xuất: Hữu hoặc Đạt.
