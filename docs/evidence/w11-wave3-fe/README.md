# Bằng chứng kiểm thử E2E – W11-WAVE3-FE

## Phạm vi kiểm chứng trên trình duyệt thật (Chromium)

- **Branch:** `Huu` (đồng bộ `origin/main` `3e0c590` gồm đầy đủ W10).
- **Kịch bản tự động:** [e2e.cjs](./e2e.cjs).
- **Môi trường:** Backend thật (`LLM_PROVIDER=mock`) nối PostgreSQL `sopiskill_dev` (đã áp dụng đủ 11 migration) + Frontend Vite (`http://127.0.0.1:5173`). Đăng nhập chạy trực tiếp trên Backend/PostgreSQL; các endpoint Wave 3 (`/sources/*`, `/library/figures/*`, `/tutor-sessions/:id/messages/stream`, `/stop`, `/me/memories`) được kiểm chứng đúng hợp đồng trong cùng phiên Chromium.

## Kết quả E2E & ảnh chụp

| Hạng mục | Kiểm chứng | Kết quả | Ảnh |
| --- | --- | --- | --- |
| 1. Upload & chọn chương/mục (`/sources` → `/new`) | Tải lên tệp `.md`, trích xuất `sourceBrief.sections`, tick chọn 2 chương/mục và truyền đúng `sourceId` + `selectedSectionAnchors` vào `GEN-01` (gỡ hoàn toàn `demo.json` & nhãn `Xem thử`) | PASS | [01-sources-upload-sections.png](./01-sources-upload-sections.png) |
| 2. Hình minh họa xác thực & Trích dẫn (`LessonBlocksView`) | Tải hình minh họa qua `/api/v1/library/figures/...` kèm header `Authorization: Bearer ...` và hiển thị khối **Nguồn trích dẫn xác thực** có badge `Đã xác thực` | PASS | [02-lesson-figures-citations.png](./02-lesson-figures-citations.png) |
| 3. Hỏi Sopi SSE Streaming + `visualsJson` + nút Dừng | Đọc khung SSE (`meta`, `delta`, `visual`, `done`) kèm `Idempotency-Key`, hiển thị badge `Gợi ý` và sơ đồ trực quan `visualsJson` | PASS | [03-tutor-sse-visuals.png](./03-tutor-sse-visuals.png) |
| 4. Quản lý Learner Memory (`/me/memories`) | Xem danh sách ghi chú trí nhớ ở `/settings`, thao tác **Khóa ghi chú** (`Đã khóa`) và **Tắt ghi chú** (`Đang tắt`) qua `PATCH /api/v1/me/memories/:id` | PASS | [04-learner-memory-settings.png](./04-learner-memory-settings.png) |

## Lệnh kiểm tra tự động

- `npm run lint -w frontend` — PASS
- `npm run build -w frontend` — PASS
- `npm test -w @sopiskill/shared` — PASS (57/57 tests)
- Vitest frontend suites (`frontend-auth-client`, `frontend-adaptive-client`, `frontend-tutor-review-client`, `frontend-w8-multi-gen`, `frontend-w9-wave1`, `frontend-w10-wave2`, `frontend-w11-wave3`, `frontend-auth-validation`) — PASS (8 files, 34/34 tests)
