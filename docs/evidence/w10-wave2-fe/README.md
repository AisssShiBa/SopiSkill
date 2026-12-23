# Bằng chứng kiểm thử E2E – W10-WAVE2-FE

## Phạm vi kiểm chứng trên trình duyệt thật (Chromium)

- **Branch:** `Huu` (đồng bộ `origin/main` `83a64e5` + `origin/nguyen` `a10c068` chứa `W10-WAVE2-SCHEMA`).
- **Kịch bản tự động:** [e2e.cjs](./e2e.cjs).
- **Môi trường:** Backend thật (`LLM_PROVIDER=mock`) nối PostgreSQL `sopiskill_dev` (đã áp dụng đủ 10 migration) + Frontend Vite (`http://127.0.0.1:5173`). Luồng đăng nhập và nộp `QUIZ-02` kèm `durationMs` thực tế + `hintMode='two_try'` chạy trực tiếp trên Backend/PostgreSQL; 3 endpoint Wave 2 (`/reviews/due`, `/reviews/:cardId/submit`, `/me/knowledge-map`) được kiểm chứng theo đúng hợp đồng `@sopiskill/shared` trong cùng phiên Chromium.

## Kết quả E2E & ảnh chụp

| Hạng mục | Kiểm chứng | Kết quả | Ảnh |
| --- | --- | --- | --- |
| 1. Live `QUIZ-02` `durationMs` + `hintMode='two_try'` | Đo thời gian thực tế (`322ms`) từ khi hiển thị câu hỏi đến khi nộp và gửi kèm `hintMode='two_try'` lên Backend thật (`201`) | PASS | [01-quiz-duration-two-try.png](./01-quiz-duration-two-try.png) |
| 2. Active Recall `/review` (FSRS-6) | Tải thẻ đến hạn (`GET /reviews/due`), nộp đáp án kèm `Idempotency-Key` + `durationMs` (`POST /reviews/:cardId/submit`), hiển thị `FSRS-6: Tốt`, lịch ôn sau 7 ngày và `Đã khắc phục lỗi sai` | PASS | [02-review-fsrs6-active-recall.png](./02-review-fsrs6-active-recall.png) |
| 3. Open Learner Model (OLM) | Hiển thị `bayesian_fsrs6 · fsrs6-v1`, thanh trực quan hóa xác suất thành thạo `p̂` (`78%`) và độ nhớ hiện tại `R(t)` (`86%`) cho từng kỹ năng | PASS | [03-olm-knowledge-map.png](./03-olm-knowledge-map.png) |
| 4. Sổ lỗi sai (`learner_mistakes`) | Hiển thị số lần sai (`Sai 2 lần`), nút **Luyện lại ngay** và **Hỏi Sopi về lỗi này** truyền đúng `questionVersionId` vào `TUTOR-03` | PASS | [04-mistakes-book.png](./04-mistakes-book.png) |

## Lệnh kiểm tra tự động

- `npm run lint -w frontend` — PASS
- `npm run build -w frontend` — PASS
- `npm test -w @sopiskill/shared` — PASS (57/57 tests)
- Vitest frontend suites (`frontend-auth-client`, `frontend-adaptive-client`, `frontend-tutor-review-client`, `frontend-w8-multi-gen`, `frontend-w9-wave1`, `frontend-w10-wave2`, `frontend-auth-validation`) — PASS (7 files, 31/31 tests)
