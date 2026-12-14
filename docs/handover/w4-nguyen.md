# Bàn giao Tuần 4 - Nguyên

## Commit

| Task | Commit | Nội dung |
|---|---|---|
| A. Test bảo mật/tích hợp | `aa28101` | Thêm inventory/matrix cho route bảo vệ, kiểm tra token, ID, không rò thông tin, body 1mb |
| B. Tài liệu API | `f90305c` | Cập nhật trạng thái MVP, endpoint đã có test và cơ chế chưa triển khai |
| C. Bàn giao | Tài liệu này | Ghi lệnh, kết quả, giới hạn và người review |
| Sửa review 1 | `c584d95` | Inventory đọc route thực từ Express app và test public routes |
| Sửa review 2 | `e9b4322` | Chốt an toàn test không chạy trên DB không có tên `test` |
| Sửa review 3 | `a409bf4` | Bổ sung owner/outsider cho toàn bộ protected route |
| Sửa review 2 lần 1 | `c087daf` | Kiểm tra inventory hai chiều qua app và bảng |
| Sửa tài liệu route | `77bf7ff` | Mô tả chính xác test hai chiều trong contract |
| Sửa hướng dẫn README | `c7cd3b2` | Tách Bash/Git Bash và PowerShell; thay password thật bằng placeholder |
| Sửa review 3 | `4b83249` | Test chủ course dùng token login và token sau refresh cho learner-state/next-action |

## Route/ca đã phủ

- Route public: register, login, refresh, logout, health.
- Route protected: `/auth/me`, toàn bộ `/courses`, learner-state, next-action, lesson detail/questions và quiz attempts.
- Mỗi route protected trong matrix:
  - thiếu Bearer: `401 UNAUTHORIZED`;
  - Bearer sai định dạng/sai chữ ký/hết hạn: `401 UNAUTHORIZED`;
  - ID sai định dạng: `400 INVALID_INPUT`;
  - 4xx không chứa stack, SQL, password hash hoặc refresh/token hash.
- Auth đã có test riêng cho cookie HttpOnly/SameSite/Secure, origin allowlist, CSRF, refresh reuse, revoked/logout và cross-user refresh.
- Body JSON vượt `1mb`: Express trả `400 INVALID_INPUT`.
- Inventory lấy route thực từ `app.router.stack` và từng subrouter mounted trong Express.
- Test public route xác nhận register/login/refresh/logout/health không bị nhầm là `UNAUTHORIZED`.
- Test owner/outsider bao phủ `/auth/me`, POST/GET courses, course detail/lessons/skills/learner-state/next-action, lesson detail/questions và quiz attempt.
- Chủ course dùng access token từ `/auth/login` và access token nhận từ `/auth/refresh` để gọi `learner-state` và `next-action`; cả hai API trả `200` và parse Zod. User khác trả `404 COURSE_NOT_FOUND`.
- Refresh xoay cookie refresh: cookie mới khác cookie cũ; dùng cookie cũ lần nữa trả `401 REFRESH_TOKEN_INVALID`.
- Access token có thể trùng khi login và refresh xảy ra trong cùng giây; đây không thuộc phạm vi W4, không thêm `jti`.

Không có cơ chế rate limiting trong code hiện tại; ghi nhận là **NOT_IMPLEMENTED**, không thêm test giả.

## Kiểm tra

| Lệnh | Kết quả |
|---|---|
| `git fetch origin` + merge `origin/main` vào `nguyen` | Thành công; không conflict; nhánh `nguyen` đồng bộ nhanh đến `d78ca7b` |
| `npm ci` | Thành công |
| `npm run build -w @sopiskill/shared` | PASS |
| `npm run build -w @sopiskill/db` | PASS |
| `npm run typecheck -w backend` | PASS |
| `npm test -w backend -- tests/security-route-matrix.test.ts` trên `sopiskill_test` | PASS: 1 file, 9 test |
| `npm test -w backend` baseline trước sửa | NOT_PASS: 11 file failed, 3 passed; 20 tests passed; lỗi `DATABASE_URL is required`/thiếu DB |
| `npm test -w backend` sau sửa review trên `sopiskill_test` | PASS: 15 files, 111 tests |
| `npm test -w backend -- tests/security-route-matrix.test.ts` sau kiểm tra hai chiều trên `sopiskill_test` | PASS: 1 file, 9 tests |
| Test đỏ tạm (a): thêm `GET /api/v1/temporary-not-in-app` vào `publicRoutes` | RED đúng: 1 failed, 8 passed; báo `table lists a route the app no longer has` |
| Test đỏ tạm (b): bỏ `/api/v1/auth/me` khỏi `protectedRoutes` | RED đúng: 1 failed, 8 passed; báo `missing protected route GET /api/v1/auth/me` |
| `npm run typecheck -w backend` sau review lần 2 trên `sopiskill_test` | PASS |
| `npm test -w backend` sau review lần 2 trên `sopiskill_test` | PASS: 15 files, 111 tests |
| `npm run typecheck -w backend` sau fix3 trên `sopiskill_test` | PASS |
| `npm test -w backend -- tests/auth-learning-access.test.ts` trên `sopiskill_test` | PASS: 1 file, 1 test |
| `npm test -w backend` sau fix3 trên `sopiskill_test` | PASS: 16 files, 112 tests |
| Test đỏ tạm: bỏ Authorization ở lần gọi learner-state sau refresh | RED đúng: 1 failed, 0 passed; nhận `401` thay vì `200` |
| `npm exec -w @sopiskill/db -- prisma migrate deploy` trên `sopiskill_test` | PASS: migration đã áp dụng |
| `docker compose exec -T postgres createdb -U sopiskill sopiskill_test` | PASS: database test riêng đã tạo |

## NOT_RUN

- Không có phần backend test nào còn `NOT_RUN` sau khi chạy trên `sopiskill_test`.
- `sopiskill_dev` từng được dùng ở lần kiểm thử trước đó. Các fixture/demo có thể đã ghi dữ liệu thử; người dùng nên dọn dữ liệu dev trước dùng thật.
- Rate limiting vẫn **NOT_IMPLEMENTED**; không có cơ chế benchmark/rate limit trong code hiện tại.

## Reviewer

- Người review bắt buộc: ít nhất một thành viên khác ngoài Nguyên.
- Đề xuất reviewer: Hữu hoặc Đạt.
- Không tự merge PR.

## Nội dung PR dự kiến

- PR: `nguyen` -> `main`
- Tóm tắt: bổ sung route security matrix, test 4xx không rò rỉ, kiểm tra body size, đồng bộ API contract với code.
- Bằng chứng:
  - route matrix: `Test Files 1 passed (1); Tests 9 passed (9)`
  - auth learning access: `Test Files 1 passed (1); Tests 1 passed (1)`
  - typecheck: PASS
  - full backend trên `sopiskill_test`: `Test Files 16 passed (16); Tests 112 passed (112)`
- Chưa làm: benchmark LLM và kiểm tra rate limiting; code chưa có cơ chế rate limit nên ghi `NOT_IMPLEMENTED`.
