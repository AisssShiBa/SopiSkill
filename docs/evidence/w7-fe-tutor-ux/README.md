# Bằng chứng kiểm thử E2E – W7-FE-TUTOR-UX

## Phạm vi đã kiểm chứng trên trình duyệt thật (Chromium + Backend + PostgreSQL)

- **Branch:** `Huu` (đồng bộ `origin/main` `785e972`, gồm `W7-TUTOR-SCHEMA` và `W7-TUTOR-LLM`).
- **Môi trường:** Backend Node/Express (`LLM_PROVIDER=mock`) nối PostgreSQL `sopiskill_dev` đã deploy đủ migration và seed demo; Frontend Vite chạy thật nối proxy `/api/v1`.
- **Kịch bản tự động:** [live-e2e.cjs](./live-e2e.cjs).

## Kết quả E2E

| Bước | Kiểm chứng | Kết quả | Ảnh |
| --- | --- | --- | --- |
| 1. Home & `displayName` | Lời chào theo `User.displayName`, sidebar **Hỏi Sopi** không còn nhãn `Xem thử`, **0** lời gọi N+1 `/learner-state` trên Home | PASS | [01-home-progress.png](./01-home-progress.png) |
| 2. Fallback bài học cũ | Bài demo không có `blocks` hiển thị bình thường qua `lesson.content` | PASS | — |
| 3. Tạo khóa & `Lesson.blocks` | `GEN-01` (202 + `Idempotency-Key` UUID v4) → `GEN-02` → `GEN-03` approve (`ready`) → render từng bước `sections` (`Bước 1/3`), `takeaway` và `terms` | PASS | [02-lesson-blocks-step1.png](./02-lesson-blocks-step1.png), [03-lesson-blocks-summary.png](./03-lesson-blocks-summary.png) |
| 4. Hỏi Sopi thật | Mở từ bài học: `TUTOR-01` (201), `TUTOR-02` (200), `TUTOR-03` (200 + `Idempotency-Key`), hiển thị phản hồi gợi mở, không còn `Hội thoại minh họa` | PASS | [04-tutor-live.png](./04-tutor-live.png) |
| 5. Quiz `QUIZ-02` | Nộp đáp án trực tiếp qua `submitAttemptResponseSchema` (đã bỏ `gradedResponse`), hiển thị `correctOptionId` và giải thích | PASS | [05-quiz-graded.png](./05-quiz-graded.png) |
| 6. Màn `/review` thật | Dữ liệu thật từ `COURSE-02`, `LEARN-01`, `ADAPT-01` (không còn `demo.json`/`DemoNote`), bấm nút nhảy thẳng sang `/lesson/:id` | PASS | [06-review-live.png](./06-review-live.png) |
| 7. Profile & Home progress | `/profile` hiển thị lời chào theo `displayName`; Home hiển thị `progress` (`1/2 hoàn thành · 50%`) và nút `Tiếp tục học` (`resumeLessonId`) trực tiếp từ `COURSE-02` | PASS | [07-profile-displayname.png](./07-profile-displayname.png), [08-home-after-quiz.png](./08-home-after-quiz.png) |

## Lệnh kiểm tra tự động

- `npm run lint -w frontend` — PASS
- `npm run build -w frontend` — PASS
- `npm test -w @sopiskill/shared` — PASS (37/37 tests)
- `npm run typecheck -w backend && npm run typecheck -w @sopiskill/shared && npm run typecheck -w @sopiskill/db` — PASS
- Vitest frontend client tests (`frontend-adaptive-client`, `frontend-tutor-review-client`, `frontend-auth-client`, `frontend-auth-validation`) — PASS (4 files, 21/21 tests)
