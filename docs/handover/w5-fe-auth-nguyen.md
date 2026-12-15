# Bàn giao W5-FE-AUTH

## Tiêu chí

| Tiêu chí | Trạng thái | Commit | Bằng chứng |
|---|---|---|---|
| Login/Register nối AUTH-01/02, validate Shared Contracts | Hoàn tất | `644979c` | UNIT: test DTO và lỗi API |
| Access token memory, đồng bộ AUTH-05 | Hoàn tất | `644979c` | UNIT: không ghi storage; `GET /auth/me` |
| Refresh AUTH-03, logout AUTH-04 | Hoàn tất | `644979c` | UNIT: single-flight, CSRF, 204 |
| Lỗi chuẩn, route guard | Hoàn tất | `644979c` | Lint/build; browser chưa chạy |
| Cách ly A/B, kiểm tra cuối | Phần kiểm tra tích hợp chưa chạy | `9ceac0c` | UNIT; browser và DB integration `NOT_RUN` |

## Lệnh đã chạy

- `npm ci` — PASS; 449 packages, 5 audit findings hiện có.
- `npm run build -w @sopiskill/shared` — PASS.
- `npm run lint -w frontend` — PASS.
- `npm run build -w frontend` — PASS.
- `npm test -w @sopiskill/backend -- --run tests/frontend-auth-client.test.ts` với `DATABASE_URL` test-only — PASS, 1 file / 7 tests.
- `npm run typecheck -w backend` — chạy ở kiểm tra cuối.
- `npm test -w backend` với `DATABASE_URL` test-only — FAIL, 14 files / 57 tests fail do PostgreSQL không chạy tại `127.0.0.1:55432`; 4 files / 36 tests pass / 29 skipped.
- `git diff origin/main -- . | Select-String -Pattern 'password|secret|token=' -CaseSensitive:$false` — chỉ ra tên biến/placeholder, không có giá trị secret thật.

## File chung cần Đạt review

- `frontend/src/shared/api/client.ts`: HTTP client dùng chung, có comment yêu cầu review.
- `frontend/vite.config.ts`: proxy `/api` tới backend cổng 4100.

Đã tạo client chung để tránh trùng; cần thông báo Đạt tránh triển khai một client tương tự.

## NOT_RUN

- `BROWSER`: môi trường hiện không có browser automation được cấu hình; cần tự chạy stack và các bước đăng ký, reload, sai mật khẩu, trùng email, route guard, logout và A/B.
- `INTEGRATION`: chưa chạy luồng DB thật trong phiên làm việc này.

## Chưa làm

- Onboarding chỉ xem thử, chưa lưu dữ liệu server.
- Google/Apple vẫn disabled.
- Course ownership/404 thuộc W5-FE-COURSE.
- Không thay đổi API/Prisma/Shared Contracts.
