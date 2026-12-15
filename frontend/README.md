# SopiSkill frontend

## Chạy local

1. Tạo `packages/db/.env` theo README gốc và đảm bảo database dùng cho dev.
2. Chạy backend: `npm run dev -w backend` (cổng `4100`).
3. Chạy frontend: `npm run dev -w frontend` (thường cổng `5173`).
4. Mở `http://localhost:5173`.

Vite proxy `/api` tới `http://localhost:4100`; frontend gọi đường dẫn tương đối `/api/v1`, vì vậy refresh cookie `HttpOnly` và CSRF cookie được gửi cùng origin qua `credentials: "include"`. Nếu `ALLOWED_ORIGINS` được đặt trong `packages/db/.env`, phải gồm `http://localhost:5173`.

## Auth

- Access token chỉ lưu trong memory; không dùng `localStorage` hoặc `sessionStorage`.
- Refresh tự động khi khởi động hoặc khi request bảo vệ nhận `401 UNAUTHORIZED`.
- Request refresh/logout gửi `X-CSRF-Token` lấy từ cookie `csrf_token`.
- Tài khoản thử nên dùng email có đuôi `@sopiskill.test`; không commit tài khoản thật hoặc mật khẩu thật.
- Onboarding là xem thử và chưa lưu dữ liệu lên server.
- Google/Apple chưa hỗ trợ.

## Kiểm tra

```bash
npm run lint -w frontend
npm run build -w frontend
npm test -w @sopiskill/backend -- --run tests/frontend-auth-client.test.ts
```
