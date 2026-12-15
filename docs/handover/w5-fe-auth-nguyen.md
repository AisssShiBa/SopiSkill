# Bàn giao W5-FE-AUTH

## Tiêu chí

| Tiêu chí | Trạng thái | Commit | Bằng chứng |
|---|---|---|---|
| Login/Register nối AUTH-01/02, validate Shared Contracts | Hoàn tất | `644979c` | UNIT: test DTO và lỗi API |
| Access token memory, đồng bộ AUTH-05 | Hoàn tất | `644979c` | UNIT: không ghi storage; `GET /auth/me` |
| Refresh AUTH-03, logout AUTH-04 | Hoàn tất | `644979c` | UNIT: single-flight, CSRF, 204 |
| Lỗi chuẩn, route guard | Hoàn tất | `644979c` | Lint/build; browser chưa chạy |
| Cách ly preview A/B | Hoàn tất | `99e3f5e` | UNIT: 2 test cách ly và dọn khoá legacy |
| Kiểm tra cuối | Hoàn tất | `99e3f5e` | Lint/build, typecheck, 124 backend tests |

## Lệnh đã chạy

- `npm ci` — PASS; 449 packages, 5 audit findings hiện có.
- `npm run build -w @sopiskill/shared` — PASS.
- `npm run lint -w frontend` — PASS.
- `npm run build -w frontend` — PASS.
- `npm test -w @sopiskill/backend -- --run tests/frontend-auth-client.test.ts` trên `sopiskill_test` — PASS, 1 file / 9 tests.
- `npm run typecheck -w @sopiskill/backend` — PASS.
- `npm test -w @sopiskill/backend` trên `sopiskill_test` — PASS, 18 files / 124 tests.
- `git diff origin/main -- . | Select-String -Pattern 'password|secret|token=' -CaseSensitive:$false` — chỉ ra tên biến/placeholder, không có giá trị secret thật.

## Thử nghiệm đỏ tạm (không commit)

1. Bỏ phân tách `userId` trong helper preview — test cách ly đỏ: tài khoản B đọc được `"Tên A"`; 1 failed / 8 passed.
2. Vô hiệu bước xoá khoá legacy — test cleanup đỏ: khoá `sopiskill.preview.name` vẫn còn `"Tên cũ"`; 1 failed / 8 passed.
3. Hoàn tác cả hai thay đổi; test cuối pass 9/9.

## Quyết định dependency

`packages/shared/src/index.ts` không re-export `zod`; frontend cũng không khai báo `zod` trực tiếp. Không thêm dependency hoặc sửa lockfile. Client bỏ import `zod`, dùng parser cấu trúc; validation của Shared Contracts vẫn chạy trước request và lỗi validation được map thành `400 INVALID_INPUT`.

## Test tạm frontend

`backend/tests/frontend-auth-client.test.ts` là test tạm cho logic client frontend chạy bằng Vitest của backend workspace. Đây là quyết định tạm; cần Đạt xác nhận hoặc nhóm duyệt thêm Vitest cho frontend sau.

## Cần Đạt biết

- Trang Landing không còn truy cập được khi chưa đăng nhập: route guard chuyển `/` về `/login`.
- `frontend/src/shared/api/client.ts` và `frontend/vite.config.ts` là file chung cần Đạt review để tránh trùng với W5-FE-ADAPT.
- Dữ liệu tên/ảnh xem thử được lưu theo `user.id`; khoá legacy không gắn tài khoản được xoá khi đăng nhập/đăng xuất.

## Checklist trình duyệt cho người dùng

Môi trường agent không có browser automation; các bước dưới đây là `NOT_RUN`, người dùng tự chạy theo `frontend/README.md`.

| Bước | Kết quả thật |
|---|---|
| Đăng ký `a-<số>@sopiskill.test` → vào `/onboarding` | `NOT_RUN` |
| Reload `/` → vẫn đăng nhập; DevTools không có accessToken trong Local/Session Storage; Cookies có `refresh_token` HttpOnly và `csrf_token` | `NOT_RUN` |
| Đăng xuất → `/login`; reload vẫn `/login`; mở `/course/<id>` → `/login` | `NOT_RUN` |
| Sai mật khẩu hiện lỗi server; đăng ký trùng email hiện lỗi 409 | `NOT_RUN` |
| Đăng nhập A, đặt tên `TênA`, đăng xuất, đăng nhập B → Hồ sơ/thanh bên không hiện `TênA`, chỉ hiện email B | `NOT_RUN` |
| Network: refresh có `X-CSRF-Token`; request bảo vệ có `Authorization: Bearer …`; không chụp/dán giá trị token | `NOT_RUN` |

## NOT_RUN

- `BROWSER`: agent không có browser automation.
- `INTEGRATION` với stack frontend/backend thật: chưa chạy trong phiên làm việc này.

## Chưa làm

- Onboarding chỉ xem thử, chưa lưu dữ liệu server.
- Google/Apple vẫn disabled.
- Course ownership/404 thuộc W5-FE-COURSE.
- Không thay đổi API/Prisma/Shared Contracts.
