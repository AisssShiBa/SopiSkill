# Bàn giao W10-WAVE2-SCHEMA – Nguyên

## Tổng quan

- Nhánh: `nguyen`
- `origin/main` đã merge: `83a64e5f07c93e99522b56eac4df9e319aebfa02`
- Task chỉ chốt migration, Prisma, Shared Zod contract, test schema/ownership và tài liệu.
- Không cài Bayesian/FSRS runtime, không thêm route, không sửa frontend.

## Commit theo tiêu chí

| Tiêu chí | Commit |
|---|---|
| 1. Bayesian/FSRS learner state | `676257c` |
| 2. review_cards/learner_mistakes | `bf4664f` |
| 3. Shared contracts/API docs | `e4ea7e8` |
| 4. Shared contract tests/red test | `706751e` |
| 5. Prisma ownership todo/tests | `83a58d2` |
| 6. Handover/evidence | commit cuối sẽ ghi trong log |

## SQL migration

### 20261223100000_add_bayesian_fsrs_learner_skill_state

```sql
ALTER TABLE "learner_skill_states"
ADD COLUMN "alpha" DOUBLE PRECISION NOT NULL DEFAULT 1,
ADD COLUMN "beta" DOUBLE PRECISION NOT NULL DEFAULT 1,
ADD COLUMN "effective_evidence" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN "stability" DOUBLE PRECISION,
ADD COLUMN "difficulty" DOUBLE PRECISION,
ADD COLUMN "last_review_at" TIMESTAMPTZ(3),
ADD COLUMN "olm_state" JSONB;
```

### 20261223103000_add_review_cards_learner_mistakes

Tạo `review_cards`, `learner_mistakes`, ba index cho thẻ, hai index/unique cho lỗi sai, và các FK `ON DELETE RESTRICT`. Thẻ theo câu hỏi được chọn, nên `questionVersionId` nullable cho thẻ theo kỹ năng và unique `(userId, skillId, questionVersionId)`.

## Kết quả lệnh

| Hạng mục | Kết quả |
|---|---|
| `git fetch origin` + merge `origin/main` | PASS |
| `prisma format` + `prisma generate` | PASS |
| `prisma migrate deploy` trên `sopiskill_test` | NOT_RUN: PostgreSQL `127.0.0.1:55432` không reachable |
| `prisma migrate deploy` trên `sopiskill_dev` | NOT_RUN: Docker Desktop/Docker engine không chạy và cổng 55432 không reachable |
| `npm run typecheck -w @sopiskill/shared` | PASS |
| `npm run typecheck -w @sopiskill/db` | PASS |
| `npm run typecheck -w backend` | PASS |
| `npm test -w @sopiskill/shared` | PASS: 1 file, 57 test |
| Backend trên `sopiskill_test` | FAIL/NOT_READY: 27 file fail, 10 file pass, 5 skip; 75 test fail, 63 pass, 55 skip, 40 todo do lỗi kết nối DB |
| `npm run lint -w frontend` | PASS |
| `npm run build -w frontend` | PASS; có cảnh báo chunk lớn |
| `seed-demo` hai lần trên test | NOT_RUN: PostgreSQL không reachable |

## Hồi quy

- Mốc trước merge: backend ghi 33 file PASS và 4 todo-only, 182 test PASS và 30 todo theo bàn giao Wave 1.
- Kết quả sau merge khi DB test chỉ định: 42 file backend, 27 fail, 10 pass, 5 skip; 233 test gồm 63 pass, 75 fail, 55 skip, 40 todo. Hầu hết lỗi do `P1001` không reachable PostgreSQL, không phải regressions schema đã xác nhận.

## Thử nghiệm đỏ an toàn

Thử nghiệm đỏ tạm thời biến `reviewCardSchema` thành Zod không strict và `question` thành object rỗng. Chạy `npm test -w @sopiskill/shared`: đúng 1 test đỏ, 56 xanh. Phá code xác nhận field nhạy cảm trong review due đã bị chấp nhận khi không có kiểm đáp án. Sau đó hoàn tác về `z.strictObject` và `questionPublicSchema`; chạy lại: 57/57 PASS.

## Thay đổi runtime ngoài phạm vi

Không có thay đổi route, controller, service hoặc frontend.

## Mã lỗi/hợp đồng

- Review submit: `400 INVALID_INPUT`, `401 UNAUTHORIZED`, `404 REVIEW_CARD_NOT_FOUND`, `409 IDEMPOTENCY_CONFLICT`.
- Scope idempotency đề xuất: `review-submit`, tái sử dụng bảng `idempotency_keys`.
- `learnerStateSchema.modelType` mở rộng `rule_based|bayesian_fsrs6`; DTO có field mới là optional ngoài scope existing.

## Đề xuất cần duyệt

- Đạt: xác nhận thẻ theo câu hỏi hay thẻ theo kỹ năng; xác nhận scope `review-submit`; khi route merge, bật `wave2-ownership` và thêm ba route vào security route matrix.
- Hữu: xác nhận FE dùng `questionPublicSchema` trong review due và không hiển thị answer fields.
- Nhóm: xác nhận `learnerState.modelType` mở rộng giữ tương thích ngược.

## Phần chưa làm

- Áp dụng migration lên `sopiskill_test` và `sopiskill_dev`.
- Chạy test DB thật và seed demo hai lần trên PostgreSQL test.
- Bật Supertest thật cho ba route khi route W10-WAVE2-BE đã merge.
- Cài Bayesian/FSRS runtime và route; đúng phạm vi task không làm.

## PR dự kiến

Tiêu đề: `feat(schema): add W10 Wave 2 Bayesian FSRS and review schema`

## Lệnh người dùng chạy tiếp

```powershell
docker compose up -d postgres
docker compose exec -T postgres createdb -U sopiskill sopiskill_test
npm exec -w @sopiskill/db -- prisma migrate deploy --config prisma7.config.ts
npm run seed:demo -w backend
npm run seed:demo -w backend
npm test -w backend -- --no-file-parallelism
git push -u origin nguyen
```
