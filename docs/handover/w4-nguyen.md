# Bàn giao Tuần 4 - Nguyên

## Commit

| Task | Commit | Nội dung |
|---|---|---|
| A. Test bảo mật/tích hợp | `aa28101` | Thêm inventory/matrix cho route bảo vệ, kiểm tra token, ID, không rò thông tin, body 1mb |
| B. Tài liệu API | `f90305c` | Cập nhật trạng thái MVP, endpoint đã có test và cơ chế chưa triển khai |
| C. Bàn giao | Tài liệu này | Ghi lệnh, kết quả, giới hạn và người review |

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

Không có cơ chế rate limiting trong code hiện tại; ghi nhận là **NOT_IMPLEMENTED**, không thêm test giả.

## Kiểm tra

| Lệnh | Kết quả |
|---|---|
| `git fetch origin` + merge `origin/main` vào `nguyen` | Thành công; không conflict; nhánh `nguyen` đồng bộ nhanh đến `d78ca7b` |
| `npm ci` | Thành công |
| `npm run build -w @sopiskill/shared` | PASS |
| `npm run build -w @sopiskill/db` | PASS |
| `npm run typecheck -w backend` | PASS |
| `npm test -w backend -- tests/security-route-matrix.test.ts` | PASS: 1 file, 6 test |
| `npm test -w backend` baseline trước sửa | NOT_PASS: 11 file failed, 3 passed; 20 tests passed; lỗi `DATABASE_URL is required`/thiếu DB |
| `npm test -w backend` sau thay đổi | NOT_PASS: 11 file failed, 4 passed; 54 failed, 28 passed, 26 skipped; lỗi chủ yếu `Can't reach database server at 127.0.0.1:55432` |

## NOT_RUN

- Docker Desktop không chạy được trong môi trường (`npipe:////./pipe/dockerDesktopLinuxEngine` unavailable), nên PostgreSQL test không khởi động.
- Các test integration phụ thuộc DB chưa thể xác nhận PASS.
- Không ghi PASS toàn bộ backend test nếu chưa có PostgreSQL đang chạy và migration fixture dữ liệu.
- Suite cần chạy lại sau khi chạy Docker/PostgreSQL, migration và seed test theo hướng dẫn README.

## Reviewer

- Người review bắt buộc: ít nhất một thành viên khác ngoài Nguyên.
- Đề xuất reviewer: Hữu hoặc Đạt.
- Không tự merge PR.

## Nội dung PR dự kiến

- PR: `nguyen` -> `main`
- Tóm tắt: bổ sung route security matrix, test 4xx không rò rỉ, kiểm tra body size, đồng bộ API contract với code.
- Bằng chứng:
  - route matrix: `Test Files 1 passed (1); Tests 6 passed (6)`
  - typecheck: PASS
  - full backend: NOT_RUN do Docker/PostgreSQL unavailable
- Chưa làm: chạy toàn bộ integration suite trên DB thật, verify chủ hợp lệ/trùng ownership trên từng route khi DB sẵn sàng, kiểm tra benchmark/rate limiting ngoài phạm vi.
