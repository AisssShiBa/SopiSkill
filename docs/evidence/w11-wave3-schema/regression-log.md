# W11-WAVE3-SCHEMA – Regression Log

| Thuộc tính | Giá trị |
|---|---|
| SHA origin/main đã merge | `22c1fdeba076221085089c52d9cd843fc3427127` |
| HEAD khi bàn giao | `d7c490412c2830e7c753496331cc981491ccbb4e` |
| PostgreSQL | 16 với pgvector 1.0.0 |
| DB test | `sopiskill_test` |
| DB dev | `sopiskill_dev` |

## Lệnh và kết quả

| Lệnh | Kết quả |
|---|---|
| `npm run typecheck -w @sopiskill/shared` | PASS |
| `npm run typecheck -w @sopiskill/db` | PASS |
| `npm run typecheck -w backend` | PASS |
| `npm test -w @sopiskill/shared` | PASS 66/66 |
| `npm test -w backend -- --no-file-parallelism` trên test | PASS 222, 58 TODO, 44 file PASS, 7 file SKIP |
| `npm run lint -w frontend` | PASS |
| `npm run build -w frontend` | PASS |
| `npm run seed:demo -w backend` hai lần | PASS/PASS |
| `prisma migrate deploy` test | PASS, 13 migrations |
| `prisma migrate deploy` dev | PASS, 13 migrations |
| `prisma migrate diff` test/dev | NOT_EMPTY do index HNSW/GIN và tsvector Unsupported |

## Baseline hồi quy

- Trước task theo `origin/main`: 46 backend test files (đo bằng inventory).
- Sau task: 51 backend test files.
- Không có test production fail trong full backend suite.

## Thử nghiệm bảo mật

- Sentinel strict: có đỏ tạm rồi xanh sau hoàn tác.
- Route/HMAC/zip-bomb: NOT_RUN, thuộc W11-WAVE3-BE.
