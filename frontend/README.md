# SopiSkill frontend

## Chạy local

Từ thư mục gốc, chạy `npm ci`. Chuẩn bị PostgreSQL và `packages/db/.env` theo [README của dự án](../README.md). Dùng database phát triển riêng, đặt `DATABASE_URL` trỏ tới database đó và thêm `JWT_ACCESS_SECRET` bằng một chuỗi ngẫu nhiên dài ít nhất 32 ký tự. Đặt backend ở cổng `4100` để khớp với Vite proxy.

```bash
docker compose up -d postgres
npm exec -w @sopiskill/db -- prisma migrate deploy --config prisma7.config.ts
npm run build -w @sopiskill/shared
npm run build -w @sopiskill/db
npm run seed:demo -w backend
npm run dev -w backend
```

Mở terminal thứ hai ở thư mục gốc, chạy `npm run dev -w frontend` rồi mở `http://localhost:5173`.

Vite proxy `/api` tới `http://localhost:4100`; frontend gọi đường dẫn tương đối `/api/v1`, vì vậy refresh cookie `HttpOnly` và CSRF cookie được gửi cùng origin qua `credentials: "include"`. Nếu `ALLOWED_ORIGINS` được đặt trong `packages/db/.env`, phải gồm `http://localhost:5173`.

## Auth

- Access token chỉ lưu trong memory; không dùng `localStorage` hoặc `sessionStorage`.
- Refresh tự động khi khởi động hoặc khi request bảo vệ nhận `401 UNAUTHORIZED`.
- Request refresh/logout gửi `X-CSRF-Token` lấy từ cookie `csrf_token`.
- Tài khoản thử nên dùng email có đuôi `@sopiskill.test`; không commit tài khoản thật hoặc mật khẩu thật.
- Onboarding là xem thử và chưa lưu dữ liệu lên server.
- Google/Apple chưa hỗ trợ.

## Kiểm tra W5-FE-COURSE trên trình duyệt

1. Mở `/login` và đăng nhập bằng email Student A cùng mật khẩu do `seed:demo` in ra. Trên trang chủ, chọn **[DEMO] Danh sách liên kết đơn trong C++**.
2. Đối chiếu lộ trình có ba bài. Mở bài 1 về Node và con trỏ, chọn **Bài tiếp theo** hai lần để đọc bài 2 về duyệt danh sách và bài 3 về chèn đầu. Thử **Bài trước** và **Về lộ trình**. Kiểm tra Console trong suốt luồng.
3. Về trang chủ, chọn **Tạo bản nháp**, nhập tên và mô tả rồi lưu. Trang lộ trình hiển thị trạng thái **Bản nháp** và thông báo chưa có bài. Tải lại trang chủ để kiểm tra khóa vừa tạo.
4. Khi vẫn đăng nhập Student A, mở `/course/<ID khóa riêng của User B>` và `/lesson/<ID bài của User B>` bằng các ID từ output seed. Network trả 404 và màn hình hiện thông báo không tìm thấy. Tutor, tài liệu và chỉ số XP/chuỗi ngày dùng dữ liệu xem thử.
5. Với một tài khoản mới, Home hiển thị danh sách rỗng. Khi tài khoản có 21 khóa trở lên, kiểm tra **Trang sau** và **Trang trước**. Mỗi request danh sách dùng `limit=20`.

## Kiểm tra

```bash
npm run lint -w frontend
npm run build -w frontend
npm test -w @sopiskill/backend -- --run tests/frontend-auth-client.test.ts
```
