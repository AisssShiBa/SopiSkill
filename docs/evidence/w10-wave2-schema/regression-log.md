# W10-WAVE2-SCHEMA Regression Log

- SHA `origin/main` merge: `83a64e5f07c93e99522b56eac4df9e319aebfa02`
- Nhánh: `nguyen`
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
| `npm test -w backend -- --no-file-parallelism` | test cố định | PASS, 37 file pass/5 skip; 193 test pass/40 todo |
| `npm run seed:demo -w backend` lần 1 | test | PASS, seed demo idempotent |
| `npm run seed:demo -w backend` lần 2 | test | PASS, seed demo idempotent |

## Đỏ tạm thời

- Thay `reviewCardSchema` thành schema không strict và `question` thành object rỗng.
- Kết quả: 1 test đỏ, 56 test xanh.
- Sau hoàn tác: 57 test xanh.
