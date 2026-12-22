# Bằng chứng kiểm thử E2E – W8-FE-MULTI-GEN

## Phạm vi kiểm chứng trên trình duyệt thật (Chromium)

- **Branch:** `Huu` (đồng bộ `origin/main` `255fb5d`, đã có `W8-SCHEMA-IDEMPOTENCY`).
- **Kịch bản tự động:** [e2e.cjs](./e2e.cjs).
- **Môi trường:** Backend thật (`LLM_PROVIDER=mock`) nối PostgreSQL `sopiskill_dev` + Frontend Vite (`http://127.0.0.1:5173`). Vì `W8-BE-MULTI-GEN` chưa merge vào `main`, kịch bản chạy song song:
  1. **Luồng live Backend + PostgreSQL:** Đăng nhập → `GEN-01` → `GEN-02` → `CourseReview` → `GEN-03` → làm Quiz `single_choice` thật trên DB.
  2. **Luồng hợp đồng W8 (`@sopiskill/shared`):** Duyệt Proposal (`lessons` + `skills` có `prerequisites`) → `GEN-03` trả `status: 'generating'` kèm `lessonProgress: { ready: 1, total: 3 }` (Lesson-1-First) → bấm **Học ngay Bài 1** không bị chặn → làm & nộp đủ 3 dạng câu hỏi mới (`blank`, `short`, `match`) kèm `Idempotency-Key` UUID v4 và hiển thị đáp án chuẩn + giải thích.

## Kết quả E2E & ảnh chụp

| Hạng mục | Kiểm chứng | Kết quả | Ảnh |
| --- | --- | --- | --- |
| 1. Proposal & KC Graph | Xem trước danh sách bài học (`summary`), đồ thị kỹ năng (`prerequisites`) và duyệt đề cương | PASS | [01-proposal-review.png](./01-proposal-review.png) |
| 2. Lesson-1-First | Banner tiến độ cuốn chiếu (`1/3 bài sẵn sàng`), nút **Học ngay Bài 1** mở ngay, các bài sau hiển thị `Đang sinh nội dung…` | PASS | [02-lesson-1-first.png](./02-lesson-1-first.png) |
| 3. Quiz `blank` / `short` / `match` | Validate đầu vào, gửi `QUIZ-02` kèm `Idempotency-Key`, hiển thị đúng/sai, đáp án chuẩn và giải thích | PASS | [03-quiz-blank-short-match.png](./03-quiz-blank-short-match.png) |
| 4. Hồi quy live Backend + DB | Tạo khóa thật, duyệt và nộp `single_choice` Quiz không phá luồng P0 | PASS | [04-live-backend-e2e.png](./04-live-backend-e2e.png) |

## Lệnh kiểm tra tự động

- `npm run lint -w frontend` — PASS
- `npm run build -w frontend` — PASS
- `npm test -w @sopiskill/shared` — PASS (44/44 tests)
- `npm run typecheck -w backend` — PASS
- Vitest frontend suites (`frontend-auth-client`, `frontend-adaptive-client`, `frontend-w8-multi-gen`, `frontend-tutor-review-client`, `frontend-auth-validation`) — PASS (5 files, 24/24 tests)
