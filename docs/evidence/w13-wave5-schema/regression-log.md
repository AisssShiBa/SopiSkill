# W13-WAVE5-SCHEMA – Regression Log

| Thuộc tính | Giá trị |
|---|---|
| Branch | `nguyen` (base `origin/main` = `291905a`) |
| Ngày giờ chạy | 2026-12-27 |
| DB test | `sopiskill_test` |
| DB dev | `sopiskill_dev` |

## 1. Bảng lệnh và kết quả

| Lệnh | Kết quả |
|---|---|
| `git fetch origin` & kiểm tra `origin/main` là ancestor của `nguyen` | PASS (`291905a`, không cần merge) |
| `npm run build -w @sopiskill/db` (`prisma generate` + `tsc`) | PASS |
| `npx prisma migrate deploy --config prisma7.config.ts` (`sopiskill_test`) | PASS (áp dụng `20261227100000_add_lesson_reels_media_calls`) |
| `npx prisma migrate deploy --config prisma7.config.ts` (`sopiskill_dev`) | PASS (áp dụng `20261227100000_add_lesson_reels_media_calls`) |
| `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script --config prisma7.config.ts` (`sopiskill_test`) | PASS (không có drift mới; chỉ còn HNSW/GIN/tsvector đã biết) |
| `npm run seed:demo -w backend` (lần 1 & lần 2 trên `sopiskill_test`, sau migration) | PASS / PASS (idempotent) |
| `npm run typecheck -w @sopiskill/shared` | PASS (exit 0) |
| `npm run typecheck -w @sopiskill/db` | PASS (exit 0) |
| `npm run typecheck -w backend` | PASS (exit 0) |
| `npm test -w @sopiskill/shared` | PASS 77/77 (1 file pass) |
| `npm test -w backend -- tests/wave5-schema-isolation.test.ts tests/wave5-ownership.test.ts` | PASS 7 pass, 15 todo (1 file pass, 1 file skip) |
| `npm test -w backend -- --no-file-parallelism` | FAIL (lỗi sẵn có trên `origin/main`): 241 pass, 2 fail, 85 todo (46 file pass, 2 file fail, 9 file skip) |
| `npm run lint -w frontend` | FAIL (lỗi sẵn có trên `origin/main` tại `CreateCoursePages.tsx`) |
| `npm run build -w frontend` | PASS (`tsc -b && vite build`, exit 0) |
| `npm run seed:demo -w backend` (lần 1 & lần 2 cuối trên `sopiskill_test`) | PASS / PASS (idempotent) |

## 2. Output nguyên văn (đã bỏ secret)

### 2.1. `prisma generate` & `prisma migrate deploy` (test & dev) & `prisma migrate diff`

```text
> @sopiskill/db@1.0.0 build
> npm run generate && tsc -p tsconfig.json

Loaded Prisma config from prisma7.config.ts.
Prisma schema loaded from prisma\schema.prisma.
✔ Generated Prisma Client (7.10.1) to .\generated\client in 337ms

=== MIGRATE DEPLOY TEST ===
Loaded Prisma config from prisma7.config.ts.
Prisma schema loaded from prisma\schema.prisma.
Datasource "db": PostgreSQL database "sopiskill_test", schema "public" at "127.0.0.1:55432"

16 migrations found in prisma/migrations

Applying migration `20261227100000_add_lesson_reels_media_calls`

The following migration(s) have been applied:

migrations/
  └─ 20261227100000_add_lesson_reels_media_calls/
    └─ migration.sql

All migrations have been successfully applied.

=== MIGRATE DEPLOY DEV ===
Loaded Prisma config from prisma7.config.ts.
Prisma schema loaded from prisma\schema.prisma.
Datasource "db": PostgreSQL database "sopiskill_dev", schema "public" at "127.0.0.1:55432"

16 migrations found in prisma/migrations

Applying migration `20261227100000_add_lesson_reels_media_calls`

The following migration(s) have been applied:

migrations/
  └─ 20261227100000_add_lesson_reels_media_calls/
    └─ migration.sql

All migrations have been successfully applied.

=== MIGRATE DIFF TEST ===
Loaded Prisma config from prisma7.config.ts.

-- DropIndex
DROP INDEX "source_chunks_embedding_hnsw_idx";

-- DropIndex
DROP INDEX "source_chunks_tsv_gin_idx";

-- AlterTable
ALTER TABLE "source_chunks" ALTER COLUMN "tsv" SET NOT NULL,
ALTER COLUMN "tsv" DROP DEFAULT;
```

### 2.2. Typecheck & Shared contract tests

```text
=== TYPECHECK SHARED ===
> @sopiskill/shared@1.0.0 typecheck
> tsc --noEmit -p tsconfig.json
exit=0

=== TYPECHECK DB ===
> @sopiskill/db@1.0.0 typecheck
> tsc --noEmit -p tsconfig.json
exit=0

=== TYPECHECK BACKEND ===
> @sopiskill/backend@1.0.0 typecheck
> tsc --noEmit -p tsconfig.json
exit=0

=== TEST SHARED ===
> @sopiskill/shared@1.0.0 test
> npm run build && vitest run

 RUN  v4.1.12 D:/HOCTAP/SOOPP/SopiSkill/packages/shared

 ✓ tests/contracts.test.ts (77 tests) 115ms

 Test Files  1 passed (1)
      Tests  77 passed (77)
exit=0
```

### 2.3. Targeted W13 tests & Full backend test suite (`sopiskill_test`)

```text
> @sopiskill/backend@1.0.0 test
> vitest run tests/wave5-schema-isolation.test.ts tests/wave5-ownership.test.ts

 ✓ tests/wave5-schema-isolation.test.ts (7 tests) 751ms
 ↓ tests/wave5-ownership.test.ts (15 tests | 15 todo)

 Test Files  1 passed | 1 skipped (2)
      Tests  7 passed | 15 todo (22)
```

Full backend suite (`npm test -w backend -- --no-file-parallelism`):

```text
⎯⎯⎯⎯⎯⎯⎯ Failed Tests 2 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/security-log.test.ts > an toàn log > không log Authorization, cookie, mật khẩu hoặc DATABASE_URL khi 500
AssertionError: expected 'Unhandled error [requestId=550e8400-e…' not to contain 'W6-Secret-Password-Only'

 FAIL  tests/security-route-matrix.test.ts > Protected route inventory > every real app route belongs to exactly publicRoutes or protectedRoutes
AssertionError: missing protected route POST /api/v1/courses/not-a-uuid/interview/start: expected false to be true // Object.is equality

 Test Files  2 failed | 46 passed | 9 skipped (57)
      Tests  2 failed | 241 passed | 85 todo (328)
```

### 2.4. Frontend lint & build

```text
=== FRONTEND LINT ===
> frontend@0.0.0 lint
> eslint .

D:\HOCTAP\SOOPP\SopiSkill\frontend\src\features\courses\CreateCoursePages.tsx
  119:5  error    Error: Calling setState synchronously within an effect can trigger cascading renders (react-hooks/set-state-in-effect)
  147:6  warning  React Hook useEffect has a missing dependency: 'selectedSource' (react-hooks/exhaustive-deps)

✖ 2 problems (1 error, 1 warning)
exit=1

=== FRONTEND BUILD ===
> frontend@0.0.0 build
> tsc -b && vite build

✓ 173 modules transformed.
✓ built in 641ms
exit=0
```

### 2.5. `seed-demo` hai lần (`sopiskill_test`)

```text
=== SopiSkill Demo Seed hoàn tất (idempotent) ===
Tài khoản demo: mật khẩu fixture không được in ra console
  - Student A: demo.student@sopiskill.local | id: 11111111-1111-4111-8111-111111111101
  - Other   B: demo.other@sopiskill.local | id: 11111111-1111-4111-8111-111111111102
```
(Chạy lặp 2 lần liên tiếp cả sau migration và cuối quy trình, đều exit 0.)

## 3. So sánh số test với mốc W12 (`docs/evidence/w12-infra-schema/regression-log.md`)

| Bộ test | Mốc W12 | W13 hiện tại | Chênh lệch & nguyên nhân |
|---|---|---|---|
| `@sopiskill/shared` | 71 pass | 77 pass | `+6` test mới cho hợp đồng Reel (`packages/shared/src/reel.ts` và tương thích ngược `course.ts`) |
| `backend` (tổng test) | 235 pass, 1 fail, 70 todo (306) | 241 pass, 2 fail, 85 todo (328) | `+7` test DB isolation pass (`wave5-schema-isolation.test.ts`), `+15` todo route ownership (`wave5-ownership.test.ts`), và `-1` pass / `+1` fail do lỗi sẵn có trên `origin/main` ở `tests/security-log.test.ts` (commit `a856ac9`, không thuộc thay đổi W13) |
| `backend` (file) | 46 pass, 1 fail, 8 skip (55) | 46 pass, 2 fail, 9 skip (57) | `+1` file pass mới (`wave5-schema-isolation.test.ts`), `+1` file skip mới (`wave5-ownership.test.ts`), và `security-log.test.ts` chuyển từ pass sang fail do thay đổi sẵn có trên `origin/main` |

### Ghi nhận lỗi sẵn có trên `origin/main` (không sửa theo quy tắc cứng)
1. `backend/tests/security-route-matrix.test.ts`: thiếu route protected `POST /api/v1/courses/not-a-uuid/interview/start` (và các route thêm ở PR #39/#43 như `POST /api/v1/courses/not-a-uuid/retry`).
2. `backend/tests/security-log.test.ts`: log lỗi 500 đang in raw error message chứa chuỗi nhạy cảm trong test fixture.
3. `frontend/src/features/courses/CreateCoursePages.tsx`: lỗi ESLint `react-hooks/set-state-in-effect` tại dòng 119 (từ commit `a856ac9` trên `origin/main`).

## 4. Thử nghiệm đỏ tạm

1. **Shared contract (`packages/shared/src/reel.ts`):** Tạm tắt điều kiện `scene.endMs <= scene.startMs` → chạy `npm test -w @sopiskill/shared` thấy đỏ `1 failed | 76 passed` tại ca `manifest từ chối endMs <= startMs và words không tăng dần` → hoàn tác → chạy lại xanh `77/77`.
2. **DB isolation (`backend/tests/wave5-schema-isolation.test.ts`):** Tạm đổi filter truy vấn `bReels` từ `ownerId: userB` sang `ownerId: userA` → chạy `vitest run tests/wave5-schema-isolation.test.ts` thấy đỏ `1 failed | 6 passed` tại ca `truy vấn lesson_reels theo chủ khóa học cô lập hoàn toàn giữa A và B` → hoàn tác → chạy lại xanh `7/7`.

## 5. Quét an toàn trên `git diff origin/main..HEAD`

Lệnh quét: `git diff origin/main..HEAD -- ':!packages/db/generated/*' | Select-String -Pattern '(password|secret|token|key|bearer|jwt|sk-|DATABASE_URL)' -CaseSensitive:$false`

Phân loại kết quả:
- **Tên trường / hằng / tài liệu hợp lệ:** `passwordHash`, `objectKey`, `object_key`, `Idempotency-Key`, `idempotencyKey`, `answerKey`, `Bearer`, `token` (trong mô tả `it.todo`), `pkey`/`fkey` (tên constraint SQL), và chuỗi sentinel kiểm thử `"__SECRET_ANSWER__"` / `"fixture"`.
- **Giá trị secret thật:** **không có**. Không phát hiện JWT, mật khẩu thật, cookie, LLM/TTS key, HMAC secret, MinIO key hay `DATABASE_URL` đầy đủ.
