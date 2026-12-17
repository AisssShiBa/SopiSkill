# Bàn giao W5-FE-ADAPT (Đạt)

## 1. Phạm vi đã triển khai

Tích hợp luồng học cốt lõi phía Frontend (`KC-01`, `QUIZ-01`, `QUIZ-02`, `LEARN-01`, `ADAPT-01`) dùng chung hợp đồng `@sopiskill/shared` và kiến trúc `shared/api/client.ts`:

- [frontend/src/shared/api/client.ts](../../frontend/src/shared/api/client.ts): bổ sung hỗ trợ `idempotencyKey` (`Idempotency-Key`) và `headers` trong `RequestOptions`.
- [frontend/src/App.tsx](../../frontend/src/App.tsx): điều hướng nội bộ qua `navigateTo` khi nhấn liên kết cùng origin để giữ nguyên `accessToken` trong memory, không reload trang làm mất phiên.
- [frontend/src/features/learning/api.ts](../../frontend/src/features/learning/api.ts): client gọi `KC-01` (`GET /courses/:courseId/skills`), `QUIZ-01` (`GET /lessons/:lessonId/questions`), `QUIZ-02` (`POST /questions/:questionId/attempts` với `Idempotency-Key`), `LEARN-01` (`GET /courses/:courseId/learner-state`), `ADAPT-01` (`GET /courses/:courseId/next-action`), kiểm tra schema bằng Zod từ `@sopiskill/shared`.
- [frontend/src/features/learning/adaptiveDisplay.ts](../../frontend/src/features/learning/adaptiveDisplay.ts) & [AdaptiveOverview.tsx](../../frontend/src/features/learning/AdaptiveOverview.tsx): hiển thị đồ thị KC + quan hệ tiên quyết, 4 trạng thái thành thạo (`insufficient_data`, `learning`, `proficient`, `needs_review`), hành động gợi ý kèm `reasonCode` và `message`, xử lý trạng thái `data: null` hoặc `409 MAPPING_NOT_APPROVED`.
- [frontend/src/features/learning/LessonQuizSection.tsx](../../frontend/src/features/learning/LessonQuizSection.tsx) & [CourseLesson.tsx](../../frontend/src/features/learning/CourseLesson.tsx): hiển thị câu hỏi trắc nghiệm `single_choice`, chấm điểm hoàn toàn phía server qua `QUIZ-02`, giữ nguyên `Idempotency-Key` khi gửi lại cùng câu trả lời (idempotent replay `200`), tạo khóa mới cho lượt làm mới, xử lý `409 IDEMPOTENCY_CONFLICT` / `409 QUESTION_VERSION_OUTDATED` và tự động tải lại `LEARN-01` / `ADAPT-01` sau mỗi lượt nộp.
- [frontend/src/features/courses/CoursePages.tsx](../../frontend/src/features/courses/CoursePages.tsx): tích hợp bảng đồ thị KC, mức thành thạo và gợi ý học tiếp vào `CoursePath`.
- [backend/tests/frontend-adaptive-client.test.ts](../../backend/tests/frontend-adaptive-client.test.ts): 4 unit test cho API client `KC-01`, `QUIZ-01/02`, `LEARN-01`, `ADAPT-01` và helper hiển thị.

---

## 2. Kết quả kiểm tra đã chạy

| Lệnh / Kiểm tra | Kết quả thực tế |
|---|---|
| `npm run lint -w frontend` | **PASS** |
| `npm run build -w frontend` (`tsc -b && vite build`) | **PASS** |
| `npm test -w @sopiskill/shared` | **PASS** (1 file / 30 tests) |
| `npm run typecheck -w backend` | **PASS** |
| `npm test -w @sopiskill/backend` (trên `sopiskill_test`) | **PASS** (20 files / 133 tests, gồm `frontend-adaptive-client.test.ts` 4/4, `w4-adaptive-verification.test.ts` 3/3, `adaptive-demo.test.ts` 6/6) |
| Kiểm tra live Vite proxy (`http://localhost:5174/api/v1` → Express `4100` → PostgreSQL `sopiskill_dev`) | **PASS** (`login 200`, `skills 200`, `questions 200`, `submit 201`, `replay 200`, `conflict 409 IDEMPOTENCY_CONFLICT`, `S1: mini_pretest / SKILL_EVIDENCE_NEEDED`) |
| Kiểm tra trình duyệt thật (`http://localhost:5174/`, 4 kịch bản `S1`–`S4` + idempotent replay) | **PASS** (`S1` `SKILL_EVIDENCE_NEEDED` + replay `Đã trả lại kết quả cũ`, `S2` `Thành thạo` + `PREREQUISITES_MASTERED`, `S3` `Cần ôn lại` `KC-LL-02` + `RECENT_ERRORS`, `S4` kéo về `KC-LL-01` + nút mở Bài 1) |

---

## 3. Hướng dẫn chạy & kiểm chứng lại 4 kịch bản `S1`–`S4` trên trình duyệt

1. Đảm bảo PostgreSQL đã chạy (`docker compose up -d postgres`) và đã seed (`npm run seed:demo -w @sopiskill/backend`).
2. Chạy Backend ở cổng `4100` (khớp `frontend/vite.config.ts`) và Frontend Vite:
   ```powershell
   $env:PORT = '4100'; npm run dev -w backend
   npm run dev -w frontend
   ```
3. Mở địa chỉ Vite in ra, đăng nhập `demo.student@sopiskill.local` / `DemoPassword123!`, mở khóa `[DEMO] Danh sách liên kết đơn trong C++` và đi qua 4 kịch bản `S1`–`S4` để đối chiếu trạng thái kỹ năng, `action`, `reasonCode` và `message`.

