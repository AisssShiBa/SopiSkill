# Bằng chứng kiểm thử E2E – W13-WAVE5-FE (Offline PWA)

## Phạm vi kiểm chứng trên trình duyệt thật (Chromium)

- **Branch:** `Huu` (đồng bộ `origin/main` `291905a`).
- **Phạm vi chốt với Leader:** Tập trung **Offline PWA** (Service Worker + IndexedDB cache bài học/câu hỏi + hàng đợi Quiz offline tự đồng bộ theo `Idempotency-Key`); không triển khai Reel Player.
- **Kịch bản tự động:** [e2e.cjs](./e2e.cjs).
- **Môi trường:** Production build Frontend (`vite preview` trên `http://127.0.0.1:4173`) kèm Service Worker `/sw.js`, IndexedDB `sopiskill-offline-v1` và mock contract `/api/v1/*` trong phiên Chromium.

## Kết quả E2E & ảnh chụp

| Hạng mục | Kiểm chứng | Kết quả | Ảnh |
| --- | --- | --- | --- |
| 1. Service Worker + IndexedDB Offline | Service Worker `/sw.js` kích hoạt (`navigator.serviceWorker.ready`), chuyển `setOffline(true)` vẫn đọc lại bài học & câu hỏi đã mở từ IndexedDB, hiển thị banner ngoại tuyến và badge bài học offline | PASS | [01-offline-lesson-cache.png](./01-offline-lesson-cache.png) |
| 2. Hàng đợi Quiz offline + tự đồng bộ | Nộp Quiz lúc mất mạng → lưu vào IndexedDB `quizQueue` giữ nguyên `Idempotency-Key` (UUID v4) → bật mạng lại tự gửi đúng khóa cũ lên `POST /api/v1/questions/:id/attempts`, dọn hàng đợi về `0` và hiển thị kết quả chấm | PASS | [02-offline-quiz-queue-and-sync.png](./02-offline-quiz-queue-and-sync.png) |

## Lệnh kiểm tra tự động

- `npm run build -w frontend` — PASS
- ESLint trên toàn bộ file Wave 5 — PASS (0 errors, 0 warnings)
- Vitest frontend suites (9 files, 36/36 tests gồm `frontend-w13-wave5.test.ts`) — PASS
- Playwright Chromium E2E (`node docs/evidence/w13-wave5-fe/e2e.cjs`) — PASS
