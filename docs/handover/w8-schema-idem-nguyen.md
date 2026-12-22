# Ban giao Tuan 8 - W8-SCHEMA-IDEM - Nguyen

## Tong quan

- Branch: `nguyen`
- Da `git fetch origin`, checkout `nguyen`, merge `origin/main`.
- SHA `origin/main` da merge: `eb60c41`.
- PostgreSQL test: `16.15 (Debian 16.15-1.pgdg13+2)`.
- Khong push, khong tao branch moi, khong reset DB, khong db push.

## Trang thai 6 tieu chi

| Tieu chi | Trang thai | Noi dung |
|---|---|---|
| 1 - Bang idempotency_keys chung | Hoan tat | Model, migration, FK/index, deploy test/dev, generated client |
| 2 - QuestionType va payload | Hoan tat | Enum 4 gia tri, hai cot payload nullable, migrations rieng |
| 3 - Shared/API contracts | Hoan tat | Zod quiz union, proposal, approval status, docs va frontend guard toi thieu |
| 4 - Test schema va tuong thich | Hoan tat | 44 shared tests; 10 DB schema tests; seed two times; red/green payload |
| 5 - Test security/idempotency scope | Hoan tat | 7/7 idempotency test, red/green unique index, route inventory khong doc bang chung |
| 6 - Kiem tra cuoi | Hoan tat | Typecheck/build/lint/full backend da chay |

## Commit theo tieu chi

| Tieu chi | Commit |
|---|---|
| 1 | `c7c08ab feat(db): add shared idempotency key table` |
| 2 | `7914dd6 feat(db): add W8 question types and payload columns` |
| 3 | `e115f7d feat(schema): add W8 shared quiz proposal contracts` |
| 4 | `f57a988 test(db): cover W8 question version payload schema` |
| 5 | `5a62b79 test(security): assert routes exclude shared idem table`, kem test `idempotency-keys-schema` |
| 6 | Ban giao nay |

## SQL migration

### 20261222090000_add_shared_idempotency_keys

```sql
CREATE TABLE "idempotency_keys" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "scope" VARCHAR(64) NOT NULL,
  "key" UUID NOT NULL,
  "request_hash" VARCHAR(128) NOT NULL,
  "status_code" INTEGER,
  "response_body" JSONB,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expires_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "idempotency_keys_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "idempotency_keys_user_id_scope_key_key"
  ON "idempotency_keys"("user_id", "scope", "key");
CREATE INDEX "idempotency_keys_expires_at_idx"
  ON "idempotency_keys"("expires_at");
ALTER TABLE "idempotency_keys"
  ADD CONSTRAINT "idempotency_keys_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
```

### 20261222090100_add_question_types

```sql
ALTER TYPE "question_type" ADD VALUE 'blank';
ALTER TYPE "question_type" ADD VALUE 'short';
ALTER TYPE "question_type" ADD VALUE 'match';
```

### 20261222090200_add_question_payloads

```sql
ALTER TABLE "question_versions"
  ADD COLUMN "prompt_payload" JSONB,
  ADD COLUMN "answer_payload" JSONB;
```

## Database va lenh da chay

- Database test: `sopiskill_test`.
- Database dev: `sopiskill_dev`.
- `prisma migrate deploy`: PASS tren ca test va dev.
- `prisma generate`: PASS; da build `@sopiskill/db`.
- `seed-demo`: chay hai lan tren `sopiskill_test`, PASS va idempotent.
- Du lieu `single_choice` cu va hai payload moi NULL van doc duoc.

## Kiem tra thuc te

| Lenh | Ket qua |
|---|---|
| `npm test -w @sopiskill/shared` | PASS: 1 file, 44 tests |
| `npm run typecheck -w @sopiskill/shared` | PASS |
| `npm run typecheck -w @sopiskill/db` | PASS |
| `npm run typecheck -w backend` | PASS |
| `npm run build -w frontend` | PASS |
| `npm run lint -w frontend` | PASS |
| `npm test -w backend -- --no-file-parallelism` tren `sopiskill_test` | PASS: 29 files passed, 3 skipped, 170 passed, 20 todo |
| Seed demo hai lan tren `sopiskill_test` | PASS |
| DB question schema test | PASS: 3 test |
| DB idempotency schema test | PASS: 7 test |

## Thu nghiem do

- Public blank: tam them `answerPayload` vao nhánh blank, test đỏ 1/44 vi answerPayload khong con bi tu choi; da xoa field va rerun 44/44 PASS.
- Idempotency chung: tam bo unique index `(user_id, scope, key)`, test duplicate cua cung scope/user/key khong con P2002 (1 fail, 6 pass); da tao lai index va rerun 7/7 PASS.

## Can Huu va Dat biet

- Quy uoc non-single-choice: `options=[]`, `answerKey=""`, noi dung cong khai trong `promptPayload`, noi dung bi mat trong `answerPayload`.
- Neu muon thay doi hai cot `NOT NULL` cu, can migration rieng sau khi co quyet dinh.
- Bang chung `idempotency_keys` co scope `quiz_submit`, `generation_create`, `tutor_message`, requestHash SHA-256 cua JSON chuan hoa, TTL de xuat 24 gio.
- `responseBody` de service sau luu response hoan tat va gioi han kich thuoc de xuat 64 KB; khong API public tra bang nay.
- Proposal chua co cot Prisma rieng; de xuat JSONB tren GenerationJob can Dat/Huu xac nhan.
- `correctOptionId` van bat buoc cho single_choice va nullable/optional cho loai moi.
- Union moi co the anh huong suy luan frontend; da sua toi thieu de hien thong bao va giu giao dien cu.

## Chua lam

- Khong cài helper idempotency dung chung vao QUIZ-02/GEN-01/TUTOR-03.
- Khong cham blank/short/match.
- Khong sinh Proposal runtime, Lesson-1-First hay luong awaiting_approval.
- Khong thay doi giao dien da dang Quiz; chi them guard type toi thieu.

## Diff va secret

- Da kiem `git diff origin/main --` va grep `password|secret|token|apikey`.
- Ten cot `idempotency_key` khong phai secret; khong in hoac commit `.env`, JWT, password, cookie, hay LLM key that.
- File `packages/db/generated` la code tu sinh; reviewer can tap trung schema va migration.

## Noi dung PR du kien

- Tieu de: `feat(schema): add W8 idempotency keys and multi-type question contracts`
- Mo ta: them bang chung, enum/payload QuestionVersion, Zod multi-type/Proposal, test Prisma va route inventory.
- Reviewer de xuat: Huu hoac Dat.
