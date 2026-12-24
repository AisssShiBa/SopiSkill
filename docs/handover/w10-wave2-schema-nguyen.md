# Bàn giao W10-WAVE2-SCHEMA – Nguyên

## Tổng quan

- Nhánh: `nguyen`
- `origin/main` ban đầu đã merge: `83a64e5f07c93e99522b56eac4df9e319aebfa02`; đồng bộ thêm main SHA `546bdae` trước migration bổ sung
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
| Partial unique migration/schema | `1397117` |
| Partial unique DB tests | `eff07af` |
| 6. Handover/evidence | `1f80e68`, `a10c068` và commit regression/evidence cuối |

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

## Migration bổ sung partial unique

Đạt đã chốt giữ `question_version_id` nullable và chỉ cho phép một thẻ kỹ năng cho mỗi user/skill. Trước migration, truy vấn trùng NULL trả `0 nhóm trùng` ở cả `sopiskill_test` và `sopiskill_dev`.

Migration/schema commit: `1397117`; test commit: `eff07af`; docs/evidence commit: sẽ là commit cuối.

Migration mới `20261223180000_add_review_cards_skill_level_unique`:

```sql
CREATE UNIQUE INDEX "review_cards_user_id_skill_id_null_question_key"
ON "review_cards"("user_id", "skill_id")
WHERE "question_version_id" IS NULL;
```

Giữ nguyên unique đầy đủ `(user_id, skill_id, question_version_id)` cho thẻ theo câu hỏi. Chú thích schema Prisma nêu partial index được quản lý bằng SQL migration.

`prisma migrate deploy` áp dụng migration mới thành công trên test và dev. Sau thử nghiệm đỏ, deploy không tái tạo migration đã được ghi nhận; index được phục hồi bằng đúng SQL migration rồi xác nhận tồn tại và test xanh. Không để DB test thiếu index.

Prisma diff đã chạy:

```text
npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script --config prisma7.config.ts
```

Thoát mã 0; output chỉ có `ALTER TABLE "user_stats" ALTER COLUMN "updated_at" SET DATA TYPE TIMESTAMP(3);`. Không có lệnh xóa partial index. Đây là khác biệt legacy liên quan `user_stats`, không thuộc migration hiện tại; không sửa trong task này. Lệnh đầu dùng `--to-schema-datamodel` không còn được Prisma 7.10.1 hỗ trợ và in usage; đã chạy lại bằng `--to-schema`.

### Test DB và thử nghiệm đỏ

`backend/tests/review-card-unique-wave2.test.ts`: 6/6 PASS, kiểm tra thẻ NULL trùng cùng user/skill (P2002), khác user, khác skill, NULL song song với question card, unique question-specific hiện có và xóa/tạo lại.

Thử nghiệm đỏ tạm thời: drop `review_cards_user_id_skill_id_null_question_key` trên `sopiskill_test`, chạy `npm test -w backend -- tests/review-card-unique-wave2.test.ts -t 'rejects a second skill-level card' --no-file-parallelism`: đúng 1 test FAIL vì lần chèn thứ hai thành công; 5 test còn lại skipped. Chạy `migrate deploy` không tự phục hồi index đã drop do migration đã được đánh dấu applied; tạo lại index bằng SQL ở trên, xác nhận trong `pg_indexes`, rồi chạy lại file: 6/6 PASS. Fixture được dọn sau test.

## Kết quả kiểm tra migration bổ sung

- Nhóm trùng `question_version_id IS NULL` trước migration: 0 test, 0 dev.
- `migrate deploy`: migration partial unique PASS trên test và dev; index được kiểm tra hiện hữu trên cả hai DB.
- `migrate diff`: exit 0; không hiển thị drop partial index. Chỉ hiển thị sai khác legacy `user_stats.updated_at`; không sửa ngoài phạm vi.
- `review-card-unique-wave2.test.ts`: 6 PASS; thử nghiệm đỏ và phục hồi được ghi trong regression log.
- Hồi quy sau khi merge main SHA `546bdae`: Shared 57 PASS; backend 39 file PASS, 5 skipped, 202 PASS, 40 todo. Tăng 9 so với mốc trước: 6 test mới và 3 test W10 FE từ main.
- `typecheck @sopiskill/db`, `typecheck backend`, frontend lint/build, seed-demo hai lần: PASS.
- Không thay đổi runtime route/controller/service/frontend; không thêm cột `kind`. Dạng thẻ vẫn suy ra từ `questionVersionId` nullable.
- Chi tiết lệnh, mã thoát và thời lượng: [regression-log.md](../evidence/w10-wave2-schema/regression-log.md).

## Kết quả lệnh

| Hạng mục | Kết quả |
|---|---|
| `git fetch origin` + merge `origin/main` | PASS |
| `prisma format` + `prisma generate` | PASS |
| `prisma migrate deploy` trên `sopiskill_test` | PASS: áp dụng đủ hai migration Wave 2 |
| `prisma migrate deploy` trên `sopiskill_dev` | PASS: áp dụng đủ hai migration Wave 2 |
| Partial unique migration trên test và dev | PASS: `20261223180000_add_review_cards_skill_level_unique` |
| Kiểm tra nhóm trùng NULL trước migration | PASS: 0 nhóm trùng ở test và dev |
| Prisma migrate diff | PASS, chỉ phát hiện sai khác `user_stats.updated_at`; không báo drop partial index |
| `npm run typecheck -w @sopiskill/shared` | PASS |
| `npm run typecheck -w @sopiskill/db` | PASS |
| `npm run typecheck -w backend` | PASS |
| `npm test -w @sopiskill/shared` | PASS: 1 file, 57 test |
| `review-card-unique-wave2.test.ts` | PASS: 6 test |
| Backend trên `sopiskill_test` | PASS: 39 file pass, 5 file skip; 202 test pass, 40 todo |
| `npm run lint -w frontend` | PASS |
| `npm run build -w frontend` | PASS; có cảnh báo chunk lớn |
| `seed-demo` hai lần trên test | PASS: lần 1 và lần 2 đều hoàn tất, dữ liệu idempotent |

## Hồi quy

- Mốc trước merge: backend ghi 33 file PASS và 4 todo-only, 182 test PASS và 30 todo theo bàn giao Wave 1.
- Hồi quy đầy đủ ngày `2026-12-23` trên PostgreSQL 16.15: 39 file pass, 5 file todo-only/skip; 202 test pass, 40 todo.
- Shared: 1 file, 57 test PASS.
- Chi tiết hồi quy và chẩn đoán unique NULL: [regression-log.md](../evidence/w10-wave2-schema/regression-log.md).
- So với lần regression trước: +6 test từ partial unique migration và +3 test frontend Wave 2 đã merge từ main mới; không giảm test.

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

- Không có blocker migration/test/seed.
- Bật Supertest thật cho ba route khi route W10-WAVE2-BE đã merge.
- Cài Bayesian/FSRS runtime và route; đúng phạm vi task không làm.
- Không thêm cột `kind`; loại thẻ suy ra từ `questionVersionId`. Chỉ đề xuất thêm `kind` nếu Đạt thấy mô hình cần phân biệt bền vững hơn.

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
