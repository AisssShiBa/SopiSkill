# Bàn giao W5-FE-AUTH

## Tiêu chí

| Tiêu chí | Trạng thái | Commit | Bằng chứng |
|---|---|---|---|
| Login/Register nối AUTH-01/02, validate Shared Contracts | Hoàn tất | `644979c` | UNIT: test DTO và lỗi API |
| Access token memory, đồng bộ AUTH-05 | Hoàn tất | `644979c` | UNIT: không ghi storage; `GET /auth/me` |
| Refresh AUTH-03, logout AUTH-04 | Hoàn tất | `644979c` | UNIT: single-flight, CSRF, 204 |
| Lỗi chuẩn, route guard | Hoàn tất | `644979c` | Lint/build; browser chưa chạy |
| Cách ly preview profile A/B | Hoàn tất | `99e3f5e` | UNIT: 2 test cách ly và dọn khoá legacy |
| Cách ly session preview A/B | Hoàn tất | `3f0df49` | UNIT: topic/completion theo `user.id`, dọn khoá legacy |
| Thông báo lỗi nhập liệu theo trường | Hoàn tất | `367638b` | UNIT: email, mật khẩu ngắn, mật khẩu >72 byte |
| Kiểm tra cuối | Hoàn tất | `367638b` | Lint/build, typecheck, 129 backend tests |

## Lệnh đã chạy

- `npm ci` — PASS; 449 packages, 5 audit findings hiện có.
- `npm run build -w @sopiskill/shared` — PASS.
- `npm run lint -w frontend` — PASS.
- `npm run build -w frontend` — PASS.
- `npm test -w @sopiskill/backend -- --run tests/frontend-auth-client.test.ts tests/frontend-auth-validation.test.ts` trên `sopiskill_test` — PASS, 2 files / 14 tests.
- `npm run typecheck -w @sopiskill/backend` — PASS.
- `npm test -w @sopiskill/backend` trên `sopiskill_test` — PASS, 19 files / 129 tests.
- `git diff origin/main -- . | Select-String -Pattern 'password|secret|token=' -CaseSensitive:$false` — chỉ ra tên biến/placeholder, không có giá trị secret thật.

## Thử nghiệm đỏ tạm (không commit)

1. Bỏ phân tách `userId` cho topic/completion — test cách ly đỏ: tài khoản B đọc được `"Python"`; 1 failed / 13 passed.
2. Vô hiệu `clearLegacySessionPreview` — test dọn khoá legacy đỏ: `sopiskill.preview.topic` còn `"Chủ đề cũ"`; 1 failed / 13 passed.
3. Đổi validation thành thông báo chung — cả 3 test email/mật khẩu đỏ; 3 failed / 11 passed.
4. Hoàn tác cả ba thay đổi; test cuối pass 14/14.

## Khoá storage đã kiểm

| Khoá | Storage | Xử lý |
|---|---|---|
| `sopiskill.theme` | localStorage | Giữ nguyên; không thuộc tài khoản |
| `sopiskill.preview.<userId>.name` | localStorage | Gắn `user.id` |
| `sopiskill.preview.<userId>.avatar` | localStorage | Gắn `user.id` |
| `sopiskill.preview.<userId>.topic` | sessionStorage | Gắn `user.id` |
| `sopiskill.preview.<userId>.completed` | sessionStorage | Gắn `user.id` |
| `sopiskill.preview.name`, `.avatar` | localStorage | Dọn khi login/register/logout |
| `sopiskill.preview.topic`, `.completed` | sessionStorage | Dọn khi login/register/logout |

## Quyết định dependency

`packages/shared/src/index.ts` không re-export `zod`; frontend không khai báo `zod` trực tiếp. Không thêm dependency hoặc sửa lockfile. Client dùng `authCredentialsSchema.safeParse()` và map `error.issues` thành `details` theo trường.

## Test tạm frontend

`backend/tests/frontend-auth-client.test.ts` và `backend/tests/frontend-auth-validation.test.ts` là test tạm cho logic client frontend chạy bằng Vitest của backend workspace. Đây là quyết định tạm; cần Đạt xác nhận hoặc nhóm duyệt thêm Vitest cho frontend sau.

## Cần Đạt biết

- Trang Landing không còn truy cập được khi chưa đăng nhập: route guard chuyển `/` về `/login`.
- `frontend/src/shared/api/client.ts` và `frontend/vite.config.ts` là file chung cần Đạt review để tránh trùng với W5-FE-ADAPT.
- Dữ liệu tên/ảnh/topic/completion xem thử được lưu theo `user.id`; B không đọc được dữ liệu của A dù dùng cùng tab/sessionStorage.

## Checklist trình duyệt cho người dùng

Môi trường agent không có browser automation; các bước dưới đây là `NOT_RUN`, người dùng tự chạy theo `frontend/README.md`.

| Bước | Kết quả thật |
|---|---|
| Đăng ký `a-<số>@sopiskill.test` → vào `/onboarding` | `NOT_RUN` |
| Reload `/` → vẫn đăng nhập; DevTools không có accessToken trong Local/Session Storage; Cookies có `refresh_token` HttpOnly và `csrf_token` | `NOT_RUN` |
| Đăng xuất → `/login`; reload vẫn `/login`; mở `/course/<id>` → `/login` | `NOT_RUN` |
| Sai mật khẩu hiện lỗi server; đăng ký trùng email hiện lỗi 409 | `NOT_RUN` |
| Đăng nhập A, đặt tên `TênA`, đăng xuất, đăng nhập B → Hồ sơ/thanh bên không hiện `TênA`, chỉ hiện email B | `NOT_RUN` |
| A làm một bài xem thử và nhập tên khóa → đăng xuất → đăng nhập B cùng tab → trang bài học/tạo khóa không hiện tiến độ hoặc tên khóa của A | `NOT_RUN` |
| Nhập mật khẩu 5 ký tự → thấy `Mật khẩu cần ít nhất 8 ký tự` | `NOT_RUN` |
| Network: refresh có `X-CSRF-Token`; request bảo vệ có `Authorization: Bearer …`; không chụp/dán giá trị token | `NOT_RUN` |

## NOT_RUN

- `BROWSER`: agent không có browser automation.

## Chưa làm

- Onboarding chỉ xem thử, chưa lưu dữ liệu server.
- Google/Apple vẫn disabled.
- Course ownership/404 thuộc W5-FE-COURSE.
- Không thay đổi API/Prisma/Shared Contracts.
