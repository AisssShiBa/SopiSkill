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
| 3 - Tutor ownership | NOT_RUN | Route Tutor chưa có; đã tạo fixture và 14 ca `it.todo` trong `backend/tests/tutor-ownership.test.ts` |
| 4 - Không lộ đáp án | Một phần | Shared Tutor strict và test answer fields đã chạy; route/E2E và `buildTutorContext` NOT_RUN vì chưa có |
| 5 - Validation/log/idempotency | Một phần | LLM fetch error đã sanitize; security test đã thêm; route validation/idempotency NOT_RUN chờ route |
| 6 - Kiểm tra cuối | Hoàn tất | Typecheck/build/lint/full backend đã chạy; handover, diff và secret grep đã thực hiện |

## Commit theo tiêu chí

| Tiêu chí | Commit |
|---|---|
| 1 | `0009a6f feat(db): add nullable tutor schema fields` |
| 2 | `6e77684 feat(shared): add tutor and backward-compatible DTO contracts` |
| 3 | `79ba785 test(tutor): add ownership cases for absent route` |
| 4 | `9131fde test(tutor): add hint safety placeholders` |
| 5 | `0437db0 fix(security): sanitize tutor key and provider errors` |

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

## Kiểm tra thực tế

| Lệnh | Kết quả |
|---|---|
| `npm test -w @sopiskill/shared` | PASS: 1 file, 37 tests |
| `npm run typecheck -w @sopiskill/shared` | PASS |
| `npm run typecheck -w @sopiskill/db` | PASS |
| `npm run typecheck -w backend` | PASS |
| `npm run build -w frontend` | PASS |
| `npm run lint -w frontend` | PASS |
| `npm test -w backend -- --no-file-parallelism` trên `sopiskill_test` | PASS: 24 files passed, 3 files skipped, 151 tests passed, 20 todo |
| `npm run seed:demo -w backend` chạy hai lần trên `sopiskill_test` | PASS/idempotent |

## Thử nghiệm đỏ

- Shared strict đã từ chối field đáp án `answerKey`/`correctOptionId` và `role: system`.
- `buildTutorContext`/hàm context Tutor không tồn tại nên chưa có fixture sentinel và chưa chạy thử nghiệm đỏ ngữ cảnh LLM.
- Adapter provider trước sửa có thể truyền exception fetch nguyên bản ra ngoài; đã thuần hóa thành `LLM_PROVIDER_ERROR` với message không chứa key. Test security log thêm ca `LLM_API_KEY` sentinel và chạy trong backend suite.

## Cần Hữu và Đạt biết

- Thay đổi Prisma cần Hữu và Đạt duyệt.
- Các field mới trong shared contract là optional để giữ tương thích; sau khi W7-TUTOR-LLM merge cần siết thành bắt buộc:
  - `displayName`
  - `progress`
  - `resumeLessonId`
- Đề xuất TUTOR-01..03 và policy hint-first nằm trong `docs/API_CONTRACTS.md`; route chưa triển khai.
- Không cài migration idempotency riêng trong lần này. Nếu nhóm đồng ý, Hữu/Đạt cần duyệt riêng cột `idempotencyKey`, `requestHash` và unique `[sessionId, idempotencyKey]` cho `TutorMessage`.
- Route-level ownership, hint LLM, route validation và idempotency đang NOT_RUN chờ W7-TUTOR-LLM.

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
