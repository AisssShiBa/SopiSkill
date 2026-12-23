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
| `npx prisma migrate deploy --config prisma7.config.ts` | test | NOT_RUN, P1001: server không reachable |
| `npx prisma migrate deploy --config prisma7.config.ts` | dev | NOT_RUN, P1001: server không reachable |
| `npm run typecheck -w @sopiskill/shared` | không DB | PASS |
| `npm run typecheck -w @sopiskill/db` | không DB | PASS |
| `npm run typecheck -w backend` | không DB | PASS |
| `npm test -w @sopiskill/shared` | không DB | PASS, 57 test |
| `npm run lint -w frontend` | không DB | PASS |
| `npm run build -w frontend` | không DB | PASS |
| `npm test -w backend -- --no-file-parallelism` | test cố định | 27 file fail/10 pass/5 skip; 75 fail/63 pass/55 skip/40 todo do DB không reachable |
| `npm run seed:demo -w backend` lần 1 | test/dev | NOT_RUN, DB không reachable |
| `npm run seed:demo -w backend` lần 2 | test/dev | NOT_RUN, DB không reachable |

## Đỏ tạm thời

- Thay `reviewCardSchema` thành schema không strict và `question` thành object rỗng.
- Kết quả: 1 test đỏ, 56 test xanh.
- Sau hoàn tác: 57 test xanh.
