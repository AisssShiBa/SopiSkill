# SopiSkill Frontend

Chạy từ thư mục gốc sau khi cài các package theo lockfile.

```powershell
npm run dev -w frontend
```

Mở địa chỉ Vite in ra. Đăng nhập bản xem thử bằng một email mẫu như `demo@example.test` và mật khẩu mẫu có ít nhất tám ký tự. Hai trường chỉ dùng để thử biểu mẫu. Phiên demo nằm trong tab trình duyệt. Các màn hình lấy nội dung từ dữ liệu trong gói bàn giao, bao gồm khóa Transformer và bài Scaled Dot-Product Attention.

Cấu trúc mã nguồn:

- `src/app/` chứa bố cục và điều phối hộp thoại.
- `src/features/` chứa màn hình theo luồng nghiệp vụ.
- `src/shared/` chứa component chung và quản lý phiên demo.
- `src/handoff/` và `public/fonts/` chứa CSS, icon, font và fixture của thiết kế bàn giao.

Khi tích hợp backend, dùng `docs/API_CONTRACTS.md` và `@sopiskill/shared` của monorepo. Phiên demo, câu trả lời kiểm tra tại trình duyệt, tiến độ tạo khóa và dữ liệu gia sư là nội dung xem thử. Vòng học thật sẽ gọi Auth, Course/Lesson, Quiz và hai API `learner-state`, `next-action`.

```powershell
npm run lint -w frontend
npm run build -w frontend
```
