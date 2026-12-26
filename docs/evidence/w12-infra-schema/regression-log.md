# W12-INFRA-SCHEMA – Regression Log

| Thuộc tính | Giá trị |
|---|---|
| Branch | `nguyen` |
| Ngày giờ chạy | 2026-12-26 |
| DB test | `sopiskill_test` |
| DB dev | `sopiskill_dev` |

## Lệnh và kết quả

| Lệnh | Kết quả |
|---|---|
| `git fetch origin` | PASS |
| `git merge origin/main` vào `nguyen` | PASS, fast-forward |
| `docker compose config --quiet` | PASS |
| `docker compose up -d` | NOT_RUN hoàn chỉnh do registry pull MinIO bị từ chối |
| `docker compose pull` sau Docker Desktop mở | NOT_RUN MinIO: `minio/minio:latest` trả `pull access denied` |
| `docker compose up -d postgres redis` | PASS |
| `docker compose ps` | postgres và redis đang chạy |
| `docker compose exec -T redis redis-cli ping` | PASS, `PONG` |
| MinIO live probe | NOT_RUN do image `minio/minio:latest` pull bị access denied |
| `npx prisma generate` | PASS |
| `prisma migrate deploy` test | PASS, migration đầu và migration thứ hai |
| `prisma migrate deploy` dev | PASS, migration đầu và migration thứ hai |
| `seed-demo` hai lần | PASS/PASS trên `sopiskill_test` |
| `prisma migrate diff` test/dev | NOT_EMPTY chỉ do HNSW/GIN/tsvector đã biết |
| `npm run typecheck -w @sopiskill/shared` | PASS |
| `npm run typecheck -w @sopiskill/db` | PASS |
| `npm run typecheck -w backend` | PASS |
| `npm test -w @sopiskill/shared` | PASS 71/71 |
| `npm test -w backend -- --no-file-parallelism` | FAIL: 235 pass, 1 fail, 70 todo, 46 file pass, 1 file fail, 8 file skip |
| `npm run lint -w frontend` | PASS |
| `npm run build -w frontend` | PASS |

## MinIO retry 2

| Lệnh | Kết quả |
|---|---|
| `docker version` | PASS; Docker Desktop 4.92.0, engine 29.8.0 |
| `docker info` (Registry/Username/Mirrors) | Không có mirror; không lấy Username/Mirrors nhạy cảm |
| `docker pull minio/minio:latest` | FAIL: `pull access denied for minio/minio, repository does not exist or may require 'docker login'` |
| `docker pull minio/minio:RELEASE.2025-04-22T22-12-26Z` | FAIL: cùng lỗi repository/tên image không tồn tại |
| `docker pull quay.io/minio/minio:latest` | FAIL: `401 Unauthorized` |
| `docker images \| findstr /i minio` | Có cache `finvault-acceptance-1ff6d74814e2-minio:latest`, `finvault-acceptance-540a05ee05be-minio:latest`, `finvault-acceptance-899e74f69aa7-minio:latest` |
| Override tạm với `finvault-acceptance-1ff6d74814e2-minio:latest` | PASS: container MinIO start |
| `curl.exe -f -i http://127.0.0.1:9000/minio/health/live` | PASS: `HTTP/1.1 200 OK` |
| Health Docker Compose qua override | NOT_HEALTHY: status `health: starting`, health log `/bin/sh: curl: not found` |

Kết luận: nguyên nhân chủ yếu là tên image Docker Hub `minio/minio` không tồn tại/không truy cập được trên môi trường này; Quay cũng trả 401. Đây không phải lỗi `POSTGRES_PASSWORD` hoặc trạng thái Docker Desktop. Cache cục bộ có thể phục vụ HTTP, nhưng không xác nhận được `healthy` với healthcheck hiện tại vì cache không có `curl`.

Không thay `compose.yaml`. File override tạm đã được xóa. Container MinIO thử nghiệm bằng cache được để nguyên trạng thái chạy.

## MinIO retry sau khi đăng nhập

| Lệnh | Kết quả |
|---|---|
| Nguyên thực hiện `docker login` | Được báo đã đăng nhập ở phía Docker Desktop |
| `docker pull minio/minio:latest` sau login | FAIL: `pull access denied for minio/minio, repository does not exist or may require 'docker login'` |
| `docker pull minio/minio:RELEASE.2025-04-22T22-12-26Z` sau login | FAIL: cùng lỗi repository/tên image không tồn tại |
| Override tạm cache `finvault-acceptance-540a05ee05be-minio:latest` với `wget` healthcheck | PASS: container MinIO chuyển `healthy` |
| `curl.exe -f -i http://127.0.0.1:9000/minio/health/live` qua cache | PASS: `HTTP/1.1 200 OK` |

Đăng nhập không thay đổi kết luận: Docker Hub không cung cấp repository `minio/minio` khả dụng cho máy này. MinIO được xác nhận live và healthy chỉ bằng cache cục bộ qua file override tạm, không bằng image `minio/minio:latest` trong `compose.yaml`.

## MinIO image chốt

Đã áp dụng quyết định của nhóm: đổi image thành `quay.io/minio/aistor/minio:RELEASE.2026-09-19T17-05-25Z`. Image không có `wget`; `docker compose exec -T minio sh -c 'command -v wget; command -v curl'` xác nhận có `/usr/bin/curl`, nên healthcheck dùng `curl`.

| Lệnh | Kết quả |
|---|---|
| `docker compose config --quiet` | PASS, không có output |
| `docker compose pull` | PASS; AIStor ghim đúng tag đã pull |
| `docker compose up -d` | PASS; postgres, redis, minio chạy |
| `docker compose ps` | PASS; postgres `healthy`, redis `healthy`, minio `healthy` |
| `docker compose exec -T redis redis-cli ping` | PASS: `PONG` |
| `curl.exe -f -i http://127.0.0.1:9000/minio/health/live` | PASS: `HTTP/1.1 200 OK`, server `MinIO AIStor` |
| `docker compose logs --tail=50 minio` | Server khởi động và validate pool thành công; cảnh báo không có license hợp lệ, offline mode, mọi S3 operations bị từ chối |

Compose gốc được dùng để pull/start/probe; override ngoài repo đã xóa. Healthcheck cuối dùng `curl -f http://localhost:9000/minio/health/live`.

Lưu ý vận hành theo quyết định nhóm: AIStor chỉ dùng dev, không dùng production; xem xét AGPL-3.0 và telemetry mặc định trước khi triển khai. Image community cũ từ mirror không được dùng; CVE-2026-40344 chỉ liên quan bản community cũ theo thông tin nhóm cung cấp. Chưa có license trong môi trường này nên dù healthcheck pass, thao tác S3 không hoạt động cho tới khi có license hợp lệ.

## Backend failure

- File: `backend/tests/security-route-matrix.test.ts`
- Test: `every real app route belongs to exactly publicRoutes or protectedRoutes`
- Lỗi: missing protected route `POST /api/v1/courses/not-a-uuid/retry`
- Hành động: dừng, không sửa production hoặc test để ép xanh.

## Baseline hồi quy

- Baseline W11 trên `origin/main` trước W12: shared 66/66; backend 222 pass, 58 todo, 44 file pass, 7 file skip.
- W12 hiện tại: shared 71/71; backend 235 pass, 70 todo, 46 file pass, 1 file fail, 8 file skip.
- Shared tăng 5 test đúng contract W12.
- Backend hiện tại thêm 11 test pass W12 và 12 route todo; suite vẫn có 1 production inventory fail.

## Migration và schema diff

- Migration 1: `20261226100000_add_course_interviews`
- Migration 2: `20261226103000_add_short_answer_grades`
- Test/dev deploy thành công.
- `prisma migrate diff` còn:
  - bỏ HNSW index `source_chunks_embedding_hnsw_idx`;
  - bỏ GIN index `source_chunks_tsv_gin_idx`;
  - lệch generated `tsvector` đã biết.
- Không phát hiện drift mới từ hai migration W12 sau khi sửa default `updated_at`.
- Không chạy `prisma migrate dev`, không chạy `db push`, không chạy `migrate reset`.

## Thử nghiệm đỏ tạm

- Shared strictObject: bỏ `strictObject` ở interview start, suite đỏ 1 test vì field thừa được parse; hoàn tác và chạy lại xanh 71/71.
- DB interview ownership: đổi filter owner A sang owner B, test cô lập đỏ; hoàn tác và chạy lại targeted suite xanh 11 pass.

## Quét an toàn

- Không ghi giá trị JWT, mật khẩu thật, cookie, LLM key, private key hoặc `DATABASE_URL` đầy đủ.
- Kết quả quét chỉ có tên trường hợp lệ: `passwordHash`, `tokenHash`, và fixture `"passwordHash": "fixture"` trong test.
- Không phát hiện secret value thực trong diff W12.
