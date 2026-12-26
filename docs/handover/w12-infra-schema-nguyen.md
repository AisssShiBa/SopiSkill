# Handover W12-INFRA-SCHEMA – Nguyễn

## 1. Trạng thái

- Branch: `nguyen`
- Không push.
- Hợp nhất `origin/main` vào `nguyen`; không có merge conflict.
- Chỉ schema, migration, shared contract, test và tài liệu.
- Không thay backend runtime/frontend route.

## 2. Commit

| Tiêu chí | Commit |
|---|---|
| Compose/Redis/MinIO healthcheck | `b4c48ba chore(compose): verify redis and minio, add minio healthcheck` |
| Course interview và misconception | `ba61c33 feat(db): add course_interviews and quiz attempt misconception code` |
| Short answer grades | `92d2b02 feat(db): add short_answer_grades` |
| Shared/API contracts | `19e0728 feat(shared): add interview and short answer grade contracts` |
| DB/schema/ownership test | `5f9bdcf test(db): add W12 schema tests` |

## 3. Migration

### 3.1 `course_interviews`

Migration: `20261226100000_add_course_interviews/migration.sql`

- Bảng có `course_id` unique và FK RESTRICT tới `courses`.
- `status` check: `pending|completed|skipped`.
- JSONB `questions_json`, `answers_json` default `[]`.
- Thêm `quiz_attempts.misconception_code VARCHAR(64) NULL`.

### 3.2 `short_answer_grades`

Migration: `20261226103000_add_short_answer_grades/migration.sql`

- Unique `attempt_id`, FK RESTRICT tới `quiz_attempts`.
- `grader` check: `rule|system1|llm|cascade`.
- Ba score trong `[0,1]`, cho phép NULL.

Prisma generate đã chạy. Deploy thành công trên `sopiskill_test` và `sopiskill_dev`. Seed-demo chạy hai lần thành công trên test.

## 4. Hợp đồng

- Thêm `interviewStartResponseSchema`.
- Thêm `interviewAnswerRequestSchema`.
- Thêm `interviewAnswerResponseSchema`.
- Thêm `shortAnswerGradeSchema`.
- API contract:
  - `POST /api/v1/courses/:courseId/interview/start`
  - `POST /api/v1/courses/:courseId/interview/answer`
- `INTERVIEW_NOT_FOUND` 404 chỉ là đề xuất chờ Đạt duyệt.

## 5. Test

| Nhóm | Kết quả |
|---|---|
| Shared typecheck | PASS |
| DB typecheck | PASS |
| Backend typecheck | PASS |
| Shared contracts | PASS 71/71 |
| W12 targeted DB/ownership | PASS 11/11, 12 todo route |
| Frontend lint | PASS |
| Frontend build | PASS |
| Seed-demo hai lần trên test | PASS/PASS |
| Full backend | FAIL 235 pass, 1 fail, 70 todo |

FAIL full backend:

```text
backend/tests/security-route-matrix.test.ts
every real app route belongs to exactly publicRoutes or protectedRoutes
missing protected route POST /api/v1/courses/not-a-uuid/retry
```

Không sửa production/test để ép suite xanh.

## 6. Hạ tầng

- Image đã chốt: `quay.io/minio/aistor/minio:RELEASE.2026-09-19T17-05-25Z`.
- `docker compose config --quiet`: PASS.
- `docker compose pull`: PASS.
- `docker compose up -d`: PASS.
- `docker compose ps`: postgres `healthy`, redis `healthy`, minio `healthy`.
- `docker compose exec -T redis redis-cli ping`: `PONG`.
- `curl.exe -f -i http://127.0.0.1:9000/minio/health/live`: `HTTP/1.1 200 OK`.
- Image không có wget, có `/usr/bin/curl`; healthcheck cuối dùng curl.
- `docker compose logs --tail=50 minio`: AIStor khởi động thành công nhưng cảnh báo không có license hợp lệ, đang offline và tất cả S3 operations bị từ chối. Healthcheck pass không có nghĩa là S3 API đã được cấp phép.
- Cảnh báo nhóm: chạy `docker compose pull && docker compose up -d minio` sau khi merge.
- AIStor chỉ dùng dev, không dùng production; lưu ý AGPL-3.0 và telemetry mặc định. Không dùng image community cũ từ mirror; CVE-2026-40344 chỉ liên quan bản community cũ theo thông tin nhóm cung cấp.
- Lịch sử: `minio/minio` Docker Hub không pull được sau login; `quay.io/minio/minio` trả 401. Cache thử nghiệm trước đó đã được thay bằng image AIStor trên compose gốc.

MinIO hiện đã healthy bằng compose gốc; đạt tiêu chí 1 về pull/start/health. Muốn sử dụng S3 operations cần license hợp lệ được cấp ngoài repo và cấu hình theo quy trình nhóm; không commit license hoặc secret.

Không chạy `docker compose down -v`. Các lệnh kiểm tra lại:

```powershell
docker compose pull
docker compose up -d minio
docker compose ps
docker compose exec -T redis redis-cli ping
curl.exe -f -i http://127.0.0.1:9000/minio/health/live
```

## 7. Cần Đạt và Hữu biết

- Hai bảng mới: `course_interviews`, `short_answer_grades`.
- Cột mới: `quiz_attempts.misconception_code`.
- Contract interview và short-answer grade đã export từ `@sopiskill/shared`.
- Không chạy `prisma migrate dev` vì migration SQL chứa HNSW/GIN/tsvector/partial unique.
- Route interview thuộc W12-BE-ALGO của Đạt; chưa triển khai route thật trong nhiệm vụ này.
- FE Hữu chưa đổi runtime.

## 8. Điểm Đạt cần duyệt

- `course_interviews.questions_json`: câu hỏi do ai-service sinh hay server sinh.
- Có cần thêm cột `kind` cho interview không.
- `short_answer_grades` một-một với `quiz_attempts` có đáp ứng nghiệp vụ không.
- Mã lỗi đề xuất `INTERVIEW_NOT_FOUND` 404.

## 9. Không có thay đổi runtime

Mã lỗi runtime mới: không có. `INTERVIEW_NOT_FOUND` chỉ là đề xuất trong tài liệu, chưa triển khai.

## 10. Nội dung PR dự kiến

```text
feat(schema): add W12 interview and short answer grade schema
```
