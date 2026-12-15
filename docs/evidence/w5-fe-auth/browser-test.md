# W5-FE-AUTH browser test

- Ngày giờ: `2026-12-15T09:17:22.468Z`
- Commit: `dc75779`
- Hệ điều hành: Windows
- Trình duyệt: Chromium `160.0.8195.19`
- Node: `24.21.0`
- Database: `sopiskill_test` trên PostgreSQL local
- Backend: `http://localhost:4100`
- Frontend: `http://localhost:5173`

## Kết quả

| Bước | Kết quả | Bằng chứng |
|---|---|---|
| 1. Đăng ký → onboarding | PASS | `register` 201, `login` 200, `me` 200; email hiện trong thanh bên. [Ảnh 01](./screens/01-register.png) |
| 2. Reload, storage và cookie | PASS | Refresh 200 bằng POST có `X-CSRF-Token`, không có Authorization; `me` 200 có Authorization; không có giá trị giống JWT; localStorage chỉ `sopiskill.theme`; sessionStorage rỗng; cookie refresh HttpOnly/path `/api/v1/auth`, csrf không HttpOnly/path `/`. [Ảnh 02](./screens/02-reload.png) |
| 3. Route guard chưa đăng nhập | PASS | `/`, `/course/<uuid>`, `/lesson/<uuid>`, `/profile` về `/login`; không refresh khi thiếu cookie; login quay lại `/profile`. [Ảnh 03](./screens/03-route-guard.png) |
| 4. Lỗi server | PASS | 401 hiện `Email hoặc mật khẩu không đúng`; 409 hiện `Email đã được sử dụng`; không có stack/SQL. [Ảnh 04](./screens/04-server-errors.png) |
| 5. Lỗi nhập liệu theo trường | FAIL | Không gửi request; mật khẩu >72 byte hiện đúng message. Mật khẩu 5 ký tự và email sai định dạng không hiện `role="alert"` với message mong đợi; HTML validation native ngăn submit. [Ảnh 05](./screens/05-validation.png) |
| 6. Đăng xuất | PASS | Logout 204 có `X-CSRF-Token`; cookies bị xoá; reload vẫn `/login`; refresh cũ trả 401 `REFRESH_TOKEN_INVALID`. [Ảnh 06](./screens/06-logout.png) |
| 7. Cách ly A/B | FAIL | Không hoàn tất: sau chuỗi refresh trong kịch bản, `POST /auth/refresh` trả 401 và ứng dụng quay về login nên không vào được bài học xem thử để hoàn tất kiểm tra A/B. [Ảnh 07](./screens/07-isolation-failure.png) |
| 8. Refresh đồng thời | FAIL | Hai request bảo vệ 401 đồng thời gây hai `POST /auth/refresh`; mong đợi một refresh duy nhất. [Ảnh 08](./screens/08-concurrent-refresh.png) |
| 9. Console/DOM | PASS | 0 console message chứa password/token/refresh; 0 lỗi React. Có 11 console error HTTP từ các phản hồi mong đợi 401/409/404. |

## Lỗi phát hiện

1. **Bước 5 — validation UI**: HTML `minLength`/`type="email"` chặn submit trước khi client hiển thị `role="alert"` theo message field. Mật khẩu >72 byte hiện đúng message.
2. **Bước 7 — cách ly A/B**: kịch bản không thể hoàn tất vì refresh session bị 401 sau các lần refresh liên tiếp.
3. **Bước 8 — refresh single-flight**: hai request protected 401 đồng thời tạo hai refresh; không đạt một lần refresh duy nhất.

## Hạn chế

- Browser test chạy headless Chromium; không chụp DevTools/Network có token/cookie.
- Không ghi giá trị token, cookie, mật khẩu.
- Tài khoản synthetic đã được dọn sau kiểm tra.
- Dọn DB test: 2 user, 11 refresh session.

## Dữ liệu thô an toàn

[browser-results.json](./browser-results.json) chỉ ghi method, path, status, boolean header và tên khoá storage/cookie; không ghi giá trị token/cookie/mật khẩu.
