# Bàn giao Tuần 9 – W9-WAVE1-SCHEMA – Nguyễn

## Tổng quan

- Branch: `nguyen`
- Đã `git fetch origin`, checkout `nguyen`, merge `origin/main`.
- SHA `origin/main` đã merge: `b3bafe3`.
- Không push, không tạo branch mới, không reset DB, không dùng `db push`.
- PostgreSQL: `16.15 (Debian 16.15-1.pgdg13+2)`.

## Trạng thái sáu tiêu chí

| Tiêu chí | Trạng thái | Nội dung |
|---|---|---|
| 1 - GenerationJob và QuizAttempt | Hoàn tất | Đã thêm `proposal`, `phase`, `readyLessonCount`, `durationMs`, `attemptNumber`, `solutionRevealed` và migration riêng |
| 2 - UserStats/UserMilestone/Notification | Hoàn tất | Đã thêm model, quan hệ User, FK Restrict, index/unique và migration riêng |
| 3 - Shared và API contracts | Hoàn tất | Đã mở rộng Quiz/Auth/Course/Generation/Learning, cập nhật API/Shared contracts |
| 4 - Contract tests | Hoàn tất | Đã thêm các ca W9 vào shared contract tests |
| 5 - Ownership ma trận A/B | Hoàn tất cho Prisma; NOT_RUN cho route | Test trực tiếp DB đã chạy; route chưa có nên khung route dùng `it.todo` |
| 6 - Kiểm tra cuối | Hoàn tất | Build/typecheck/lint/test/backend và diff scan đã chạy |

## Commit theo tiêu chí

| Tiêu chí | Commit |
|---|---|
| 1 | `9d0b89c feat(db): add W9 generation and quiz telemetry schema` |
| 2 | `d21f722 feat(db): add W9 stats milestones and notifications tables` |
| 3 | `a463e7e feat(schema): add W9 shared and API contracts` |
| 4 | `47e26f6 test(shared): cover W9 contract invariants` |
| 5 | `228a673 test(security): add W9 schema isolation and route todo frames` |
| 6 | Commit bàn giao này |

## SQL migration

### `20261222090300_add_generation_quiz_wave1`

```sql
ALTER TABLE "generation_jobs"
ADD COLUMN "proposal" JSONB,
ADD COLUMN "phase" VARCHAR(24) NOT NULL DEFAULT 'proposal',
ADD COLUMN "ready_lesson_count" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "quiz_attempts"
ADD COLUMN "duration_ms" INTEGER,
ADD COLUMN "attempt_number" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN "solution_revealed" BOOLEAN NOT NULL DEFAULT false;
```

### `20261222090400_add_user_stats_milestones_notifications`

```sql
CREATE TABLE "user_stats" (
  "user_id" UUID NOT NULL,
  "total_xp" INTEGER NOT NULL DEFAULT 0,
  "streak_days" INTEGER NOT NULL DEFAULT 0,
  "last_active_date" DATE,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "user_stats_pkey" PRIMARY KEY ("user_id")
);

CREATE TABLE "user_milestones" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "milestone_code" VARCHAR(64) NOT NULL,
  "earned_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "user_milestones_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "notifications" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "kind" VARCHAR(32) NOT NULL,
  "title" VARCHAR(200) NOT NULL,
  "body" TEXT NOT NULL,
  "action_url" VARCHAR(500),
  "read_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "user_milestones_user_id_milestone_code_key"
ON "user_milestones"("user_id", "milestone_code");
CREATE INDEX "user_milestones_user_id_idx" ON "user_milestones"("user_id");
CREATE INDEX "notifications_user_id_created_at_idx"
ON "notifications"("user_id", "created_at" DESC);
CREATE INDEX "notifications_user_id_read_at_idx"
ON "notifications"("user_id", "read_at");

ALTER TABLE "user_stats"
ADD CONSTRAINT "user_stats_user_id_fkey"
FOREIGN KEY ("user_id") REFERENCES "users"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "user_milestones"
ADD CONSTRAINT "user_milestones_user_id_fkey"
FOREIGN KEY ("user_id") REFERENCES "users"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "notifications"
ADD CONSTRAINT "notifications_user_id_fkey"
FOREIGN KEY ("user_id") REFERENCES "users"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
```

## Database và lệnh đã chạy

- `sopiskill_test`: migration deploy PASS.
- `sopiskill_dev`: migration deploy PASS.
- `prisma format`: PASS.
- `prisma generate`: PASS.
- `seed-demo`: chạy hai lần liên tiếp trên `sopiskill_test`, PASS và idempotent.
- Dữ liệu cũ: `QuizAttempt.attemptNumber=1`, `solutionRevealed=false`, `durationMs=NULL`, `GenerationJob.proposal=NULL`, `phase="proposal"`, `readyLessonCount=0`.

## Kết quả kiểm tra

| Lệnh | Kết quả |
|---|---|
| `npm test -w @sopiskill/shared` | PASS, 1 file, 52 test |
| `npm run typecheck -w @sopiskill/shared` | PASS |
| `npm run typecheck -w @sopiskill/db` | PASS |
| `npm run typecheck -w backend` | PASS |
| `npm run build -w frontend` | PASS |
| `npm run lint -w frontend` | PASS |
| `npm test -w backend -- --no-file-parallelism` trên `sopiskill_test` | PASS, 33 file, 182 test; 4 file skipped, 30 todo |
| Test Prisma W9 isolation | PASS, 1 file, 4 test |
| Nhật ký full regression | [regression-log.md](../evidence/w9-wave1-schema/regression-log.md) |

## Thử nghiệm đỏ

- Bỏ tạm `superRefine` bất biến `solutionRevealed=false`, build shared rồi chạy đúng test bảo mật: test phát hiện `correctOptionId` sai khác null được parse thành hợp lệ (1 test fail, 51 test skip).
- Hoàn tác ngay `superRefine`; rerun shared: 52/52 PASS.
- Route chưa có nên không có thử nghiệm đỏ runtime service; không tự sửa production.

## Danh sách thay đổi code chạy ngoài schema/contract/test

- Không thêm route, controller hoặc service runtime.
- Không sửa logic frontend.
- Không thay đổi package dependency.
- Không đổi seed script.
- Chỉ sinh lại client Prisma trong `packages/db/generated`.

## Đối chiếu schema FE cục bộ ↔ shared

| FE cục bộ | Shared mới | Trạng thái |
|---|---|---|
| `wave1SubmitAttemptResultSchema` trong `frontend/src/features/learning/api.ts` | `submitAttemptResultSchema` + field W9 | Cùng tên field và kiểu; FE dùng `safeExtend`, giữ tương thích |
| `meStatsSchema`, notification lỏng trong `frontend/src/features/profile/api.ts` | `meStatsSchema`, `notificationItemSchema`, `notificationListResponseSchema` trong `learning.ts` | Shared chặt hơn; FE vẫn parse được |
| `wave1CodeExampleSchema`/`wave1PlotSchema` trong FE | `lessonBlocksSchema.codeExamples/plots` trong `course.ts` | Cùng field, giới hạn shared không mâu thuẫn |
| `updateMe` trong `frontend/src/shared/api/client.ts` | `updateMeRequestSchema.displayName` trong `auth.ts` | Cùng rule 1–80 ký tự sau trim |
| Generation proposal trong FE course | `generationJobPublicSchema.phase/lessonProgress/proposal` | Shared tương thích response cũ |

## Route hiện có và trạng thái ownership

- Trước bước 0.3, `backend/src/routes` không có `PATCH /auth/me`, `GET /me/stats`, `GET /notifications`, `POST /notifications/read-all`.
- Nhánh `dat`/route BE Wave 1 chưa merge vào `main`.
- `backend/tests/wave1-ownership.test.ts` dùng `it.todo` cho 10 ca route và kiểm tra mã `401/400/204/ownership`.
- Khi route merge, cần chuyển todo sang Supertest thật và thêm route mới vào `security-route-matrix.test.ts`.

## Cần Hữu và Đạt biết

- Quy ước `phase` job cũ: `phase="proposal"` là mặc định DB, nhưng `status` là nguồn sự thật cho job cũ. Consumer chỉ dùng `phase` khi `proposal !== NULL`.
- Cần Đạt quyết định có cần migration UPDATE dữ liệu job cũ hay không.
- `notification.kind` là `VARCHAR(32)` thay enum Postgres để dễ mở rộng.
- Bất biến bắt buộc: `solutionRevealed=false` không được lộ `correctOptionId`, `correctAnswer` hay `explanation`.
- `expression` được allowlist ký tự và từ khóa cấm; parser FE zero-`eval` vẫn là nguồn quyết định khi vẽ.
- `actionUrl` chỉ nhận đường dẫn nội bộ bắt đầu `/`, không nhận URL ngoài hay `javascript:`.
- Các đề xuất trên cần Hữu và Đạt duyệt trong PR.

## Chưa làm

- Không cài route `PATCH /auth/me`, `GET /me/stats`, `GET /notifications`, `POST /notifications/read-all`.
- Không cài service runtime cho 2-Try, stats hoặc notification.
- Không cài phần generation runtime; chỉ chốt schema/contract.

## Diff và bảo mật

- Đã chạy grep trên `git diff origin/main --` cho `password`, `secret`, `token`, `apikey`.
- Kết quả chỉ gồm tên trường hợp pháp như `passwordHash`, `Refresh Token`, không có JWT/mật khẩu/cookie/LLM key thật.
- Không commit `.env` hoặc secret.
- `packages/db/generated` được sinh lại và reviewer nên tập trung vào `schema.prisma`, hai migration và `packages/shared`.

## Nội dung PR dự kiến

- Tiêu đề: `feat(schema): add W9 Wave 1 persistence and shared contracts`
- Mô tả: thêm schema telemetry/gamification/notification, migration riêng, Zod W9, contract tests, DB isolation và tài liệu handover.
- Reviewer đề xuất: Hữu hoặc Đạt.
