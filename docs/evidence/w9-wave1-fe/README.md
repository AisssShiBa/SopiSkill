# Bằng chứng kiểm thử E2E – W9-WAVE1-FE

## Phạm vi kiểm chứng trên trình duyệt thật (Chromium)

- **Branch:** `Huu` (đồng bộ `origin/main` `4a80ae2`).
- **Kịch bản tự động:** [e2e.cjs](./e2e.cjs).
- **Môi trường:** Backend thật (`LLM_PROVIDER=mock`) nối PostgreSQL `sopiskill_dev` + Frontend Vite (`http://127.0.0.1:5173`). Đăng nhập chạy trực tiếp trên Backend/PostgreSQL; các endpoint mới của Wave 1 (`/auth/me` `PATCH`, `/me/stats`, `/notifications`, `Lesson.blocks.codeExamples/plots`, `QUIZ-02` 2-Try Hint) được kiểm chứng đúng hợp đồng Wave 1 song song trong cùng phiên Chromium.

## Kết quả E2E & ảnh chụp

| Hạng mục | Kiểm chứng | Kết quả | Ảnh |
| --- | --- | --- | --- |
| 1. Code & Plot Blocks (zero-eval) | Render `codeExamples` (có nút sao chép) và `FunctionPlotSvg` tương tác với thanh trượt `a = -2`, `b = 0` (zero-`eval`) | PASS | [01-code-and-plot-blocks.png](./01-code-and-plot-blocks.png) |
| 2. 2-Try Hint & Hỏi Sopi từ Quiz | Sai lần 1 ẩn đáp án (`Lần thử 1/2 — Gợi ý`), bấm **Hỏi Sopi về câu này** truyền đúng `questionVersionId`, lần 2 mở `Đáp án đúng`, `Giải thích` và `Ý cốt lõi đã kiểm tra` | PASS | [02-quiz-two-try-hint.png](./02-quiz-two-try-hint.png) |
| 3. `PATCH /auth/me` & Profile Stats thật | Đổi `displayName` thành `Nguyễn Hữu W9` ở `/settings` → cập nhật ngay lời chào trên Home & Profile; hiển thị `6` ngày chuỗi, `540` XP, `88%` độ chính xác, biểu đồ 7 ngày và cột mốc thật từ `/me/stats` | PASS | [03-profile-stats-displayname.png](./03-profile-stats-displayname.png) |
| 4. Notification Bell thật | Chuông hiển thị badge `1` chưa đọc từ `/notifications` → mở hộp thư → bấm **Đánh dấu tất cả đã đọc** (`POST /notifications/read-all`) → badge về `0` | PASS | [04-notifications-live.png](./04-notifications-live.png) |

## Lệnh kiểm tra tự động

- `npm run lint -w frontend` — PASS
- `npm run build -w frontend` — PASS
- `npm test -w @sopiskill/shared` — PASS (44/44 tests)
- Vitest frontend suites (`frontend-auth-client`, `frontend-adaptive-client`, `frontend-tutor-review-client`, `frontend-w8-multi-gen`, `frontend-w9-wave1`, `frontend-auth-validation`) — PASS (6 files, 28/28 tests)
