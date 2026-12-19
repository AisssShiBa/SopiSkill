# W6-FE-GEN-DASH · Kiểm tra trên Chromium

Chạy ngày 19/12/2026 với Vite, Express và PostgreSQL cục bộ. Database kiểm thử riêng dùng migration đã commit và dữ liệu từ `seed:demo`. Branch bắt đầu từ `origin/main` tại `337c001`.

| Luồng | Kết quả quan sát |
| --- | --- |
| Quiz và gợi ý, API thật | Đăng nhập bằng tài khoản demo, mở bài Node & Pointer và nộp đúng ba câu khác nhau. Cả ba POST QUIZ-02 trả 201. ADAPT-01 gợi ý học tiếp KC-LL-02 · Traversal. |
| Tiến độ, API thật | Home và CoursePath cùng hiển thị 1/3 kỹ năng thành thạo (33%). Khóa nháp rỗng hiển thị chưa có kỹ năng. [Home](home-live.png) · [CoursePath và gợi ý](coursepath-live.png) |
| Tạo khóa, API thật | Nhập mục tiêu, trình độ trung cấp và 3 bài học tại /new. COURSE-01 tạo draft thành công. POST GEN-01 trả 404 vì backend hiện tại chưa đăng ký route. E2E toàn luồng với backend thật còn chờ W6-GEN-API. |
| Gửi lại và polling, phản hồi GEN mẫu | Reload /new và gửi lại sau 404. Trình duyệt giữ nguyên draft, payload và UUID v4 trong Idempotency-Key. Kiểm tra chỉ có một lần tạo draft. GEN-02 trả queued với progress null, running ở 45%, rồi succeeded. Job failed hiển thị lỗi và dừng polling. [Màn chờ](job-contract.png) |
| Phê duyệt, phản hồi GEN và trạng thái khóa mẫu | Course ở awaiting_approval hiển thị 3 bài, 3 KC từ dữ liệu seed. Nút Duyệt gửi POST không body. Sau trạng thái ready, CoursePath cho mở bài học. [Màn duyệt](review-contract.png) |
| Đáp án sau chấm, phản hồi QUIZ-02 bổ sung hai trường mẫu | Chọn sai và nộp. UI hiện mã và nội dung đáp án đúng cùng explanation. Trước khi nộp, UI chưa hiện đáp án. Tutor và Sources vẫn có nhãn Xem thử. Backend thật trên main mới trả feedback; hai trường bổ sung thuộc W6-AUTH-SYNC. [Kết quả sau nộp](quiz-contract.png) |

Phản hồi mẫu được chặn ở tầng mạng của trình duyệt trong lần kiểm tra. Frontend gọi các endpoint trong `docs/API_CONTRACTS.md`. W6-GEN-API và W6-AUTH-SYNC cần được tích hợp để nghiệm thu luồng tạo → duyệt → học → Quiz trên một khóa mới sinh thật.

`npm run lint -w frontend` và `npm run build -w frontend` đều đạt. Ba suite Vitest cho frontend client đạt 19/19, gồm kết quả QUIZ-02 cũ và kết quả có lời giải.

## Chạy lại E2E với API thật

[Script Chromium](live-e2e.cjs) đăng nhập, tạo khóa mới, duyệt, mở bài đầu tiên, nộp Quiz và so sánh tiến độ của cùng khóa trên CoursePath và Home. Dùng môi trường test có Vite, backend, dữ liệu đăng nhập và Chromium. Với `playwright-core` đã cài ở thư mục công cụ bên ngoài repo:

```sh
NODE_PATH=/path/to/tools/node_modules CHROMIUM_PATH=/path/to/chrome node docs/evidence/w6-fe-gen-dash/live-e2e.cjs
```

Mặc định dùng Vite tại `http://127.0.0.1:5173` và tài khoản học viên từ `seed:demo`. Có thể đặt `SOPI_UI_URL`, `SOPI_TEST_EMAIL`, `SOPI_TEST_PASSWORD` cho môi trường kiểm thử khác. Mỗi lần chạy tạo một khóa mới và ghi ảnh vào thư mục tạm được in ở đầu lệnh.

Lần chạy trên backend `337c001` dừng tại GEN-01 với HTTP 404 (mong đợi 202); các bước sau chưa được thực thi trong lượt này. [Ảnh lỗi trên trình duyệt](gen-01-live-error.png)
