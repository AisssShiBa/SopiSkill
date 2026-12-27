# Handover W13-WAVE5-SCHEMA – Nguyên

## 1. Trạng thái

- Branch: `nguyen` (đồng bộ từ `origin/main` = `291905a`, không có xung đột).
- Đã commit cục bộ trên `nguyen`, **chưa push**.
- Phạm vi: chỉ migration SQL, Prisma schema/client, `@sopiskill/shared`, test DB/schema + khung `it.todo` và tài liệu (`docs/`).
- **Thay đổi runtime (`backend/src`, `frontend/src`, `ai-service`):** không có.
- **Mã lỗi runtime mới:** không có (chỉ có 3 mã lỗi đề xuất chờ Đạt duyệt trong tài liệu).

## 2. Bảng commit

| Tiêu chí | Commit |
|---|---|
| Tiêu chí 1 – Migration `lesson_reels`, `media_calls`, cột trên `lessons`, `schema.prisma`, `docs/ERD.md` | `a656012 feat(db): add lesson_reels, media_calls and lesson reel columns` |
| Tiêu chí 1 – Prisma generated client đồng bộ | `a2aec95 chore(db): regenerate prisma client for lesson reels` |
| Tiêu chí 2 – Hợp đồng `@sopiskill/shared` cho Reel + contract tests | `9b54b92 feat(shared): add reel contracts` |
| Tiêu chí 2 – Tài liệu hợp đồng API Wave 5 | `3fb5a6a docs(api): add W13 reel contract` |
| Tiêu chí 3 – Test cô lập DB `sopiskill_test` + khung `it.todo` | `160e9e7 test(db): add W13 reel schema isolation tests` |
| Kiểm tra cuối – Regression log & handover | *(commit tài liệu ngay sau đây)* |

## 3. Đối chiếu tiêu chí 1–3

| Tiêu chí | Kết quả | Ghi chú |
|---|---|---|
| **1. Migration `lesson_reels`, `media_calls`, cột trên `lessons`** | ĐẠT | Migration `20261227100000_add_lesson_reels_media_calls/migration.sql` đã deploy thành công lên cả `sopiskill_test` và `sopiskill_dev`; `seed-demo` chạy 2 lần idempotent; `prisma migrate diff` không sinh drift mới; `docs/ERD.md` đã cập nhật. |
| **2. Hợp đồng `@sopiskill/shared` & `docs/API_CONTRACTS.md`** | ĐẠT | Thêm `packages/shared/src/reel.ts`, export tại `index.ts`, thêm `reelStatus`/`reelVersion` optional vào `lessonSummarySchema`/`lessonDetailSchema` (`course.ts`), cập nhật mục 12 `docs/API_CONTRACTS.md`. Shared tests tăng `71 → 77/77`, đã có thử nghiệm đỏ tạm. |
| **3. Test cô lập User A/B & khung ownership** | ĐẠT | `backend/tests/wave5-schema-isolation.test.ts` PASS `7/7` trên `sopiskill_test` (kèm dọn fixture về 0 và thử nghiệm đỏ tạm); `backend/tests/wave5-ownership.test.ts` có `15 it.todo` (`NOT_RUN`, thuộc W13-WAVE45-BE). |

## 4. Kết quả kiểm tra cuối (chi tiết tại `docs/evidence/w13-wave5-schema/regression-log.md`)

- `npm run typecheck` (`@sopiskill/shared`, `@sopiskill/db`, `backend`): **PASS** cả 3 workspace.
- `npm test -w @sopiskill/shared`: **PASS 77/77**.
- `npm test -w backend -- tests/wave5-schema-isolation.test.ts tests/wave5-ownership.test.ts`: **PASS 7 pass, 15 todo**.
- `npm run build -w frontend`: **PASS** (xác nhận contract mới không làm vỡ build FE).
- `seed-demo` 2 lần trên `sopiskill_test`: **PASS / PASS**.
- **Lỗi sẵn có trên `origin/main` (không sửa theo quy tắc cứng):**
  - `npm test -w backend -- --no-file-parallelism`: `241 pass, 2 fail, 85 todo` — fail tại `tests/security-route-matrix.test.ts` (thiếu route protected `POST /api/v1/courses/not-a-uuid/interview/start`, trước đó còn thiếu `retry`) và `tests/security-log.test.ts` (log lỗi 500 trên `origin/main`).
  - `npm run lint -w frontend`: fail 1 lỗi `react-hooks/set-state-in-effect` tại `frontend/src/features/courses/CreateCoursePages.tsx:119` (từ commit `a856ac9` trên `origin/main`).

## 5. Cần Đạt và Hữu biết

- **Bảng mới trong DB:** `lesson_reels` (unique `(lesson_id, content_version, language)`, index `(course_id)`, FK RESTRICT) và `media_calls` (unique `(reel_id, clip_id)`, index `(lesson_id)`, FK RESTRICT; không lưu secret TTS provider).
- **Cột mới trên `lessons`:** `reel_status` (`VARCHAR(16) NOT NULL DEFAULT 'none'`, CHECK `none|pending|ready|failed`) và `reel_version` (`INT NOT NULL DEFAULT 0`). Dòng `lessons` cũ tự nhận giá trị mặc định, vẫn hợp lệ.
- **Hợp đồng Reel (`@sopiskill/shared`):** đã export từ `packages/shared/src/reel.ts` (`reelStatusSchema`, `reelJobStatusSchema`, `generateReelRequestSchema`, `generateReelResponseSchema`, `reelManifestSchema`, `getReelResponseSchema`, `reelAudioParamsSchema`, `REEL_AUDIO_CONTENT_TYPES`).
- **Cảnh báo migration:** tuyệt đối **không chạy `prisma migrate dev`** (sẽ tạo migration xóa HNSW/GIN/tsvector và partial unique index). Chỉ dùng `prisma migrate deploy`.
- **Lưu ý cho Đạt (W13-WAVE45-BE):**
  - Khi triển khai 3 route Reel (`POST /api/v1/lessons/:lessonId/reel`, `GET /api/v1/lessons/:lessonId/reel`, `GET /api/v1/lessons/:lessonId/reel/audio/:clipId`), bắt buộc thêm cả 3 route vào `backend/tests/security-route-matrix.test.ts` (và bổ sung các route còn thiếu từ W12) để tránh fail inventory.
  - Mọi truy cập chéo user trả `404` chuẩn (không trả `403`).
- **Lưu ý cho Hữu (W13-WAVE5-FE):**
  - `lessonSummarySchema` và `lessonDetailSchema` chỉ bổ sung `reelStatus` và `reelVersion` dạng `optional`, nên FE hiện tại tương thích ngược 100%, không vỡ build.
  - Dùng `reelManifestSchema` / `getReelResponseSchema` từ `@sopiskill/shared` khi dựng Reel Player và karaoke word-timings.

## 6. Điểm cần Đạt và Hữu duyệt

1. **Danh sách chính thức 11 loại scene:** spec chưa liệt kê tên cụ thể, nên `reelSceneSchema.type` hiện kiểm tra mềm dạng chuỗi tối đa 32 ký tự. Cần Đạt và Hữu chốt danh sách 11 loại scene để khóa enum ở đợt sau.
2. **Cột `storage` (`s3|local`, default `'s3'`) cho `media_calls`:** MinIO AIStor trong `compose.yaml` hiện chưa có license hợp lệ nên thao tác S3 bị từ chối, trong khi `sources.routes.ts` đang có local fallback (chỉ dùng `objectKey` logic). Hiện chưa thêm cột `storage` vào migration vì nằm ngoài spec — đề xuất Đạt xác nhận có cần thêm cột này hay suy từ cấu hình môi trường.
3. **Enum trạng thái:** `lesson_reels.status` (`pending|scripting|synthesizing|ready|failed`) và `media_calls.status` (`pending|ready|failed`).
4. **Scope idempotency:** đề xuất `REEL_GENERATE` trong bảng `idempotency_keys` (đồng nhất chữ HOA với `GEN_START`, `QUIZ_ATTEMPT`, `REVIEW_SUBMIT`, `SOURCE_INGEST`).
5. **Mã lỗi đề xuất (chờ Đạt duyệt):** `REEL_NOT_FOUND` (404), `REEL_NOT_READY` (409), `REEL_RANGE_NOT_SATISFIABLE` (416).
6. **Giới hạn payload manifest:** tối đa `60` scene mỗi manifest và tối đa `400` từ mỗi scene.
7. **Tính cần thiết của `lessons.reel_status`:** xác nhận giữ `lessons.reel_status` (denormalized summary để hiển thị danh sách bài học nhanh) hay chỉ đọc từ `lesson_reels.status`.

## 7. Nội dung PR dự kiến

```text
feat(schema): add W13 narrated reel schema and contracts
```
