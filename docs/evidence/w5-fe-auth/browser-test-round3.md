# W5-FE-AUTH browser test round 3

- Ngày: `2026-12-15`
- Commit: `e39e9f7` và commit code hiện tại
- Browser: Chromium `160.0.8195.19`
- Hệ điều hành: Windows
- Database: `sopiskill_test`
- Backend: `http://localhost:4100`
- Frontend: `http://localhost:5173`

## Kết quả 9 bước

| Bước | Kết quả | Bằng chứng |
|---|---|---|
| 1. Đăng ký → onboarding | PASS | Register 201, login 200, me 200 |
| 2. Reload giữ phiên | PASS | Refresh 200; không JWT-like trong storage |
| 3. Route guard chưa đăng nhập | PASS | Protected routes về `/login`, không refresh không cookie |
| 4. Lỗi server | PASS | 401 sai mật khẩu, 409 trùng email |
| 5. Validation nhập liệu | PASS | Thông báo field-level bằng app validation |
| 6. Đăng xuất | PASS | Logout 204, cookie bị xoá |
| 7. Chẩn đoán A/B | PASS | Nhánh B; stable và reload ngay giữ phiên; B không thấy tên/ảnh/chủ đề A; A đăng nhập lại thấy dữ liệu A |
| 8. Refresh đồng thời | NOT_RUN | Unit test ba request pass; mô phỏng browser ba API chưa sạch nên không ghi PASS |
| 9. Console/DOM | PASS | Không ghi thông tin nhạy cảm |

## Kết luận bước 7

Chạy cả kịch bản ổn định và reload ngay không tái hiện refresh reuse 401:

- Stable reload: giữ account và email.
- Reload ngay: không rơi về `/login`.
- A/B: B không thấy tên hoặc chủ đề của A.
- Chiều ngược: A đăng nhập lại thấy dữ liệu A.

Đây là **nhánh B**. Round 1 là do kịch bản reload/chờ không ổn định, không phải bằng chứng lỗi frontend. Không sửa backend hoặc Prisma.

## Bước 8

Browser case 3 request chưa được coi là bằng chứng sạch, nên ghi `NOT_RUN`. Unit test `frontend-auth-client.test` đã phủ hai request đồng thời và request thứ ba nhận 401 sau refresh.

## Ảnh

- [A/B profile](./screens/round3-07-ab-b.png)
- [Immediate reload](./screens/round3-07-immediate-reload.png)
- [Concurrent route](./screens/round3-08-concurrent.png)
