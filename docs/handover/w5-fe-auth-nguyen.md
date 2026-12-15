# Bàn giao W5-FE-AUTH

## Tiêu chí

| Tiêu chí | Trạng thái | Commit | Bằng chứng |
|---|---|---|---|
| Login/Register nối AUTH-01/02, validate Shared Contracts | Hoàn tất | `644979c` | UNIT: test DTO và lỗi API |
| Access token memory, đồng bộ AUTH-05 | Hoàn tất | `644979c` | UNIT: không ghi storage; `GET /auth/me` |
| Refresh AUTH-03, logout AUTH-04 | Hoàn tất | `0d79c2c` | UNIT: POST refresh, CSRF, single-flight, 204 |
| Lỗi chuẩn, route guard | Hoàn tất | `644979c` | Lint/build; browser chưa chạy |
| Cách ly preview profile A/B | Hoàn tất | `99e3f5e` | UNIT: 2 test cách ly và dọn khoá legacy |
| Cách ly session preview A/B | Hoàn tất | `3f0df49` | UNIT: topic/completion theo `user.id`, dọn khoá legacy |
| Thông báo lỗi nhập liệu theo trường | Hoàn tất | `367638b` | UNIT: email, mật khẩu ngắn, mật khẩu >72 byte |
| Kiểm tra cuối | Hoàn tất | `efad1b8` | Lint/build, typecheck, 129 backend tests |
| Kiểm tra trình duyệt thật | Một phần thất bại | `dc75779` | BROWSER: 6 PASS / 3 FAIL / 0 NOT_RUN |
| Sửa round 2 | Một phần hoàn tất | `152efd0`, `5a20295`, `2e57011` | Refresh unit PASS; validation browser PASS; A/B browser FAIL; 3-request browser NOT_RUN |
| Chẩn đoán round 3 bước 7/8 | Hoàn tất chẩn đoán | round 3 | Bước 7 nhánh B; bước 8 browser NOT_RUN; unit 3-request đã pass |

## Merge `origin/main`

- Commit merge: `0d79c2c` — `Merge remote-tracking branch 'origin/main' into nguyen`.
- `frontend/src/app/AppFrame.tsx`: giữ bản `main` của Hữu về nhãn "Xem thử", bỏ danh sách khóa mẫu và thêm "Hoạt động xem thử"; áp lại tên/ảnh theo `user.id` của Nguyên.
- `frontend/src/shared/api/client.ts`: giữ `ResponseParser`, validation field-level và không import `zod` của Nguyên; giữ `export csrfToken`, `export request` và `method: 'POST'` của Hữu.
- Các file Course/Lesson của Hữu được giữ nguyên; không sửa phần API/data/course ngoài yêu cầu compile.

## Phát hiện refresh dùng GET

Bản Nguyên trước merge gọi refresh không có `method`, khiến `request` mặc định `GET`; server chỉ chấp nhận `POST` và trả 404. `origin/main` của Hữu đã sửa thành `POST`, nên merge nhận bản sửa này. Test mới chặn tái diễn bằng cách kiểm `POST`, `X-CSRF-Token`, `credentials: 'include'` và không có `Authorization`.

## Lệnh đã chạy

- `npm run build -w @sopiskill/shared` — PASS.
- `npm run lint -w frontend` — PASS.
- `npm run build -w frontend` — PASS.
- `npm test -w @sopiskill/backend -- --run tests/frontend-auth-client.test.ts tests/frontend-auth-validation.test.ts` trên `sopiskill_test` — PASS, 2 files / 14 tests.
- `npm run typecheck -w @sopiskill/backend` — PASS.
- `npm test -w @sopiskill/backend` trên `sopiskill_test` — PASS, 19 files / 129 tests.
- `git diff origin/main -- . | Select-String -Pattern 'password|secret|token=' -CaseSensitive:$false` — chỉ ra tên biến/placeholder, không có giá trị secret thật.

## Kết quả browser test

Chi tiết tại [browser-test.md](../evidence/w5-fe-auth/browser-test.md).

- Bước 1–4, 6, 9: `BROWSER: PASS`.
- Bước 5: `BROWSER: FAIL` — HTML validation chặn submit; không hiện alert field cho mật khẩu 5 ký tự/email sai.
- Bước 7: `BROWSER: FAIL` — refresh 401 làm kịch bản A/B không hoàn tất.
- Bước 8: `BROWSER: FAIL` — hai request 401 đồng thời gọi hai refresh thay vì một.
- Không có bước `NOT_RUN`; toàn bộ 9 bước đã được thử.

## Thử nghiệm đỏ tạm (không commit)

1. Tạm bỏ `method: 'POST'` cho refresh — test đỏ: expected `POST`, received `GET`; 1 failed / 10 passed.
2. Hoàn tác; test cuối pass 14/14.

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
- `client.ts` và `vite.config.ts` đã nằm trên `main` qua PR #16; PR này chỉ gồm cách ly dữ liệu xem thử, thông báo lỗi nhập liệu, test refresh và tài liệu.
- `AuthProvider` bỏ qua refresh khi không có cookie `csrf_token`, tránh lỗi 403/404 ồn ào lúc mở app. Logic nằm trong React `useEffect`; chưa có test riêng vì không thêm Testing Library/dependency.

## Checklist trình duyệt cho người dùng

Các bước đã được chạy bằng Chromium thật; kết quả chi tiết tại `browser-test.md`.

| Bước | Kết quả thật |
|---|---|
| Đăng ký `a-<số>@sopiskill.test` → vào `/onboarding` | `BROWSER: PASS` — [browser-test.md](../evidence/w5-fe-auth/browser-test.md) |
| Reload `/` → vẫn đăng nhập; DevTools không có accessToken trong Local/Session Storage; Cookies có `refresh_token` HttpOnly và `csrf_token` | `BROWSER: PASS` |
| Đăng xuất → `/login`; reload vẫn `/login`; mở `/course/<id>` → `/login` | `BROWSER: PASS` |
| Sai mật khẩu hiện lỗi server; đăng ký trùng email hiện lỗi 409 | `BROWSER: PASS` |
| Đăng nhập A, đặt tên `TênA`, đăng xuất, đăng nhập B → Hồ sơ/thanh bên không hiện `TênA`, chỉ hiện email B | `BROWSER: FAIL` — không hoàn tất do refresh 401 |
| A làm một bài xem thử và nhập tên khóa → đăng xuất → đăng nhập B cùng tab → trang bài học/tạo khóa không hiện tiến độ hoặc tên khóa của A | `BROWSER: FAIL` — không hoàn tất do refresh 401 |
| Nhập mật khẩu 5 ký tự → thấy `Mật khẩu cần ít nhất 8 ký tự` | `BROWSER: FAIL` — native validation chặn submit |
| Mở app khi chưa đăng nhập (không có cookie) → Network không có lỗi 403/404 refresh; đăng nhập rồi reload `/` → `POST /api/v1/auth/refresh` trả 200 | `BROWSER: PASS` |
| Network: refresh có `X-CSRF-Token`; request bảo vệ có `Authorization: Bearer …`; không chụp/dán giá trị token | `BROWSER: PASS` |

## NOT_RUN

- Không còn mục `NOT_RUN`; tất cả 9 bước đã được thử.

## Chưa làm

- Onboarding chỉ xem thử, chưa lưu dữ liệu server.
- Google/Apple vẫn disabled.
- Course ownership/404 thuộc W5-FE-COURSE.
- Không thay đổi API/Prisma/Shared Contracts.
