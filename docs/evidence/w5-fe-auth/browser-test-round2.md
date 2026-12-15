# W5-FE-AUTH browser test round 2

- Ngày: `2026-12-15`
- Commit code: `152efd0`, `5a20295`, `2e57011`
- Browser: Chromium `160.0.8195.19`
- Environment: Windows, Node `24.21.0`, DB `sopiskill_test`
- Backend: `http://localhost:4100`
- Frontend: `http://localhost:5173`

## Kết quả

| Bước | Kết quả | Bằng chứng |
|---|---|---|
| 1. Đăng ký → onboarding | PASS | `POST /auth/register` 201 |
| 2. Reload giữ phiên | PASS | Refresh 200, không giá trị JWT trong storage |
| 3. Route guard chưa đăng nhập | PASS | Không phát sinh refresh khi chưa có cookie |
| 4. Lỗi server | PASS | 401 và 409 hiện đúng message |
| 5. Validation theo trường | PASS | Kiểm tối thiểu: `Mật khẩu cần ít nhất 8 ký tự`, `Email không hợp lệ`; noValidate cho phép app validation hiển thị role=alert |
| 6. Đăng xuất | PASS | Cookies bị xoá, reload về `/login` |
| 7. Cách ly A/B | FAIL | Kịch bản A không giữ được phiên qua reload/register và bị văng `/login`; chưa xác nhận được dữ liệu preview A/B. |
| 8. Refresh đồng thời 3 request | NOT_RUN | Mô phỏng browser chưa hoàn tất; unit test đã kiểm 3 request với 401 muộn và pass. |
| 9. Console/DOM | PASS | Không ghi message chứa password/token/cookie |

## Lỗi còn lại

- Bước 7: refresh/session rotation trong browser kịch bản A văng về `/login`; request refresh hiện 401 sau chuỗi reload.
- Bước 8: không ghi PASS browser; unit test ba request đã pass.

## Hạn chế

- Không chụp/ghi token hoặc cookie.
- Không có bằng chứng browser hoàn chỉnh cho lesson hoàn thành trong bước 7.
- Tài khoản synthetic đã dọn khỏi DB test.
