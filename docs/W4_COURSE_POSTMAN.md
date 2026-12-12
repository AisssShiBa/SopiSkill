# W4-COURSE · Demo từ Course và Lesson đến gợi ý học tập

Chạy toàn bộ collection **một lần** với Student A. Sau ba câu đúng ở Bài 1, hệ thống gợi ý học tiếp Bài 2. Sau ba câu sai ở Bài 2, hệ thống yêu cầu ôn kỹ năng Traversal. Đây là hai mốc S2 và S3 của cùng một lịch sử học tập. [Kịch bản W3](W3_ADAPTIVE_DEMO_SCENARIOS.md) · [API Contracts](API_CONTRACTS.md)

## 1. Tạo môi trường mới

Dùng một checkout mới của nhánh chứa tài liệu này, Node.js 22.23.4 hoặc dòng 24 theo README, npm, Docker, Bash và OpenSSL. Chạy các lệnh từ thư mục gốc repo, trong cùng một terminal. Demo dùng cổng PostgreSQL `55434` và API `4104`.

```bash
npm ci
export POSTGRES_PASSWORD="$(openssl rand -hex 24)"
docker run --name sopiskill-w4-demo --rm -d \
  -p 127.0.0.1:55434:5432 \
  -e POSTGRES_USER=sopiskill -e POSTGRES_DB=sopiskill_w4 \
  -e POSTGRES_PASSWORD postgres:16

until docker exec sopiskill-w4-demo pg_isready -h 127.0.0.1 -U sopiskill -d sopiskill_w4; do sleep 1; done

(umask 077
cat >packages/db/.env <<EOF
DATABASE_URL=postgresql://sopiskill:${POSTGRES_PASSWORD}@127.0.0.1:55434/sopiskill_w4
JWT_ACCESS_SECRET=$(openssl rand -hex 32)
PORT=4104
EOF
)

npm exec -w @sopiskill/db -- prisma migrate deploy --config prisma7.config.ts
npm run build -w @sopiskill/shared
npm run build -w @sopiskill/db
```

## 2. Kiểm tra seed hai lần

Đọc số bản ghi trực tiếp từ PostgreSQL sau mỗi lần seed. `diff` phải trả mã 0 với hai kết quả giống nhau. [Truy vấn kiểm tra](../postman/check-seed.sql)

```bash
seed_log_dir="$(mktemp -d)"
for pass in 1 2; do
  npm run seed:demo -w @sopiskill/backend &&
  docker exec -i sopiskill-w4-demo psql -X -v ON_ERROR_STOP=1 \
    -U sopiskill -d sopiskill_w4 < postman/check-seed.sql \
    > "$seed_log_dir/seed-$pass.txt" || break
done
diff -u "$seed_log_dir/seed-1.txt" "$seed_log_dir/seed-2.txt"
cat "$seed_log_dir/seed-2.txt"
```

| Phạm vi | Kỳ vọng sau mỗi lần seed |
| --- | --- |
| Toàn database | 2 user, 3 course, 4 lesson, 3 skill, 1 mapping, 2 cạnh tiên quyết, 9 question, 9 version, 9 liên kết question–skill |
| Khóa danh sách liên kết của Student A | `ready`, bài 1 Cấu trúc Node và Con trỏ next → bài 2 Duyệt danh sách liên kết → bài 3 Chèn phần tử vào đầu danh sách |
| Lịch sử | 0 attempt, 0 event, 0 learner skill state, 0 policy decision |

Khởi động API và giữ terminal này mở.

```bash
npm run dev -w @sopiskill/backend
```

## 3. Chạy trong Postman

1. Chọn **Import** và mở cả [collection W4-COURSE](../postman/W4-COURSE.postman_collection.json) và [môi trường W4 local](../postman/W4-local.postman_environment.json).
2. Chọn môi trường **W4 local**. Kiểm tra `baseUrl` là `http://127.0.0.1:4104/api/v1`. Điền **giá trị local** cho `email` và `password` của **Student A** từ output `seed:demo`. Để trống `accessToken`. Giữ thông tin đăng nhập và token ở máy cá nhân.
3. Mở collection → **Run collection** → chọn cả ba folder theo thứ tự mặc định → **1 iteration** → **Run**. Kết quả mong đợi là **20 request, 20 kiểm tra đạt**.
4. Mở hai request cuối của từng folder S2 và S3 để xem response của `learner-state` và `next-action`. Mục **Test Results** đối chiếu kết quả với bảng bên dưới.

Login lưu `data.accessToken` vào môi trường cho Bearer auth. Collection tìm khóa theo tên và trạng thái, lấy ID bài từ danh sách trả về theo `position`, rồi ghép câu hỏi W3 với lựa chọn theo nội dung. Mỗi lượt nộp dùng `questionId`, `questionVersionId`, ID lựa chọn từ response và một `Idempotency-Key` riêng. Gửi lại cùng request trong cùng bộ câu hỏi dùng lại khóa này. Collection đối chiếu `targetSkillId` với ID của `KC-LL-02` trong `learner-state`.

## 4. Đọc kết quả

Các cột trạng thái liệt kê lần lượt Node & Pointer, Traversal và Head Insertion. Đọc mức thành thạo hiện hành qua `GET /courses/:courseId/learner-state`. Trường `masteryStatus` trong response nộp Quiz giữ giá trị `insufficient_data` theo hợp đồng replay của QUIZ-02.

| Mốc | Mức thành thạo mong đợi | Gợi ý mong đợi | Kết quả đã chạy |
| --- | --- | --- | --- |
| Trước Quiz | Cả ba `insufficient_data` | `data: null` | Khớp, lịch sử sạch |
| S2 · Bài 1 đúng 3/3 | `proficient`, `insufficient_data`, `insufficient_data` | `next_lesson` → KC-LL-02, `PREREQUISITES_MASTERED` | Ba HTTP 201 với `isCorrect: true`. API gợi ý học tiếp Bài 2 |
| S3 · Bài 2 sai 3/3 | `proficient`, `needs_review`, `insufficient_data` | `review_skill` → KC-LL-02, `RECENT_ERRORS` | Ba HTTP 201 với `isCorrect: false`. API yêu cầu ôn Bài 2 trước khi chuyển sang Bài 3 |

[Bằng chứng chạy Newman, số liệu seed và response thực tế của hai mốc](../postman/W4-demo-evidence.json)

## 5. Chạy lại với lịch sử sạch

Seed dùng upsert và giữ lịch sử học. Nếu chạy collection lần nữa trên database đã demo, request **Kiểm tra lịch sử sạch** sẽ dừng runner trước Quiz.

Để tạo lại **database demo dùng một lần**, dừng backend bằng Ctrl+C, rồi chạy `docker stop sopiskill-w4-demo`. Container được tạo với `--rm` nên Docker cũng xóa dữ liệu demo của container đó. Đợi đến khi `docker ps -a --filter name=sopiskill-w4-demo` chỉ còn dòng tiêu đề. Lặp lại từ lệnh `export POSTGRES_PASSWORD=...` ở mục 1, chạy mục 2 rồi chạy lại toàn bộ collection. Login và các request tra cứu sẽ ghi lại token và ID.

## 6. Xác nhận trên PR

Thành viên review dùng checkout mới ở commit của PR, import hai tệp JSON và chạy các mục 1–4. Ghi commit đã thử, kết quả so sánh hai lần seed, tổng số kiểm tra đạt, action và kỹ năng đích ở S2/S3 vào PR. Có thể đính ảnh Runner và hai response gợi ý. Chỉ chụp phần kết quả để giữ token, cookie và mật khẩu local ở máy cá nhân.
