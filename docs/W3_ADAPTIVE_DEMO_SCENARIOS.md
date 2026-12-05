# W3-COURSE — Kịch bản Demo Học Thích Ứng & So sánh Thứ tự Lesson Cố định

Tài liệu này mô tả dữ liệu seed mở rộng, bộ 4 kịch bản demo chạy qua **API thật** (`AUTH-02` → `COURSE-04/05` → `KC-01` → `QUIZ-01` → `QUIZ-02`), bảng đối chiếu với **thứ tự Lesson cố định**, và hướng dẫn lặp lại demo từng bước.

> **Lưu ý phối hợp với Đạt (`LEARN-01` / `ADAPT-01`):**
> - Seed **không gán sẵn** `LearnerSkillState` hay `PolicyDecision`. Toàn bộ bằng chứng phải được sinh qua `QUIZ-02` thật (`QuizAttempt` + `LearningEvent`).
> - Trên `main` hiện tại (`QUIZ-02` tuần 2), `LEARN-01` (`GET /api/v1/courses/:courseId/learner-state`) và `ADAPT-01` (`GET /api/v1/courses/:courseId/next-action`) đang do Đạt triển khai ở tuần 3. Cột **Kết quả mong đợi `LEARN-01` / `ADAPT-01`** bên dưới là hợp đồng đối chiếu để kiểm thử tích hợp ngay khi `LEARN-01`/`ADAPT-01` được merge.

---

## 1. Lệnh chạy seed (Idempotent)

Khởi động PostgreSQL (nếu chưa chạy) và chạy seed **hai lần liên tiếp** để xác nhận không tạo trùng bản ghi:

```bash
docker compose up -d --wait
npm --workspace=@sopiskill/backend run seed:demo
npm --workspace=@sopiskill/backend run seed:demo
```

Số bản ghi cố định sau khi chạy seed (dù chạy 1 lần hay nhiều lần):

| Thực thể | Khóa `[DEMO] Danh sách liên kết đơn trong C++` | Ghi chú |
|---|---|---|
| `Course` | 1 khóa `ready` (+ 1 khóa `draft` rỗng + 1 khóa riêng tư User B) | `22222222-2222-4222-8222-222222222201` |
| `Lesson` | 3 bài học theo `position: 1, 2, 3` | Không lẫn bài của khóa khác |
| `Skill` (KC) | 3 KC (`KC-LL-01`, `KC-LL-02`, `KC-LL-03`) | Thuộc `mappingVersionNumber: 1` (`approved`) |
| `SkillPrerequisite` | 2 cạnh DAG: `KC-LL-01 → KC-LL-02 → KC-LL-03` | Hợp lệ theo `validateSkillDag` |
| `Question` / `QuestionVersion` / `QuestionSkill` | 9 câu `active` (3 câu / bài / KC) | Mỗi câu có đúng 1 KC chính (`isPrimary: true`) |
| `LearnerSkillState` / `PolicyDecision` | **0** bản ghi seed sẵn | Bằng chứng chỉ sinh từ `QUIZ-02` |

---

## 2. Bản đồ dữ liệu Demo cố định

### Tài khoản demo
- **Student A:** `demo.student@sopiskill.local` / `DemoPassword123!` (`11111111-1111-4111-8111-111111111101`)
- **Other User B:** `demo.other@sopiskill.local` / `DemoPassword123!` (`11111111-1111-4111-8111-111111111102`)

### Khóa học, Bài học (Thứ tự cố định `1 → 2 → 3`) và Đồ thị KC
- **Course Ready:** `22222222-2222-4222-8222-222222222201`
- **Approved Mapping Version:** `55555555-5555-4555-8555-555555555501` (`versionNumber: 1`)

| Position | Lesson ID | Tên bài học | KC chính | Skill ID | Tiên quyết |
|---|---|---|---|---|---|
| 1 | `33333333-3333-4333-8333-333333333301` | Bài 1: Cấu trúc Node và Con trỏ next | `KC-LL-01` (Node & Pointer) | `44444444-4444-4444-8444-444444444401` | *(không)* |
| 2 | `33333333-3333-4333-8333-333333333302` | Bài 2: Duyệt danh sách liên kết (Traversal) | `KC-LL-02` (Traversal) | `44444444-4444-4444-8444-444444444402` | `KC-LL-01` |
| 3 | `33333333-3333-4333-8333-333333333303` | Bài 3: Chèn phần tử vào đầu danh sách (Insertion) | `KC-LL-03` (Head Insertion) | `44444444-4444-4444-8444-444444444403` | `KC-LL-02` |

### Danh sách 9 câu hỏi (`QUIZ-01` / `QUIZ-02`)

| Bài / KC | Question ID | QuestionVersion ID | Option đúng | Option sai mẫu |
|---|---|---|---|---|
| Bài 1 / `KC-LL-01` | `66666666-6666-4666-8666-666666666601` | `77777777-7777-4777-8777-777777777701` | `option-a` | `option-b` |
| Bài 1 / `KC-LL-01` | `66666666-6666-4666-8666-666666666603` | `77777777-7777-4777-8777-777777777703` | `option-a` | `option-b` |
| Bài 1 / `KC-LL-01` | `66666666-6666-4666-8666-666666666604` | `77777777-7777-4777-8777-777777777704` | `option-b` | `option-a` |
| Bài 2 / `KC-LL-02` | `66666666-6666-4666-8666-666666666602` | `77777777-7777-4777-8777-777777777702` | `option-a` | `option-b` |
| Bài 2 / `KC-LL-02` | `66666666-6666-4666-8666-666666666605` | `77777777-7777-4777-8777-777777777705` | `option-b` | `option-a` |
| Bài 2 / `KC-LL-02` | `66666666-6666-4666-8666-666666666606` | `77777777-7777-4777-8777-777777777706` | `option-c` | `option-a` |
| Bài 3 / `KC-LL-03` | `66666666-6666-4666-8666-666666666607` | `77777777-7777-4777-8777-777777777707` | `option-a` | `option-b` |
| Bài 3 / `KC-LL-03` | `66666666-6666-4666-8666-666666666608` | `77777777-7777-4777-8777-777777777708` | `option-b` | `option-a` |
| Bài 3 / `KC-LL-03` | `66666666-6666-4666-8666-666666666609` | `77777777-7777-4777-8777-777777777709` | `option-c` | `option-a` |

---

## 3. Chi tiết 4 Kịch bản Demo Học Thích Ứng

Tất cả kịch bản bắt đầu từ trạng thái lịch sử học tập sạch (0 `QuizAttempt`, 0 `LearningEvent`) của `demo.student@sopiskill.local` và được định nghĩa đồng bộ trong [`backend/src/scripts/demo-scenarios.ts`](../backend/src/scripts/demo-scenarios.ts) và [`backend/tests/adaptive-demo.test.ts`](../backend/tests/adaptive-demo.test.ts).

### Kịch bản 1 (`S1_INSUFFICIENT_DATA`): Kỹ năng chưa đủ dữ liệu
- **Đầu vào (`QUIZ-02`):**
  1. Câu `...601` (`KC-LL-01`) → chọn `option-a` (**đúng**).
- **Bằng chứng `LearningEvent` mong đợi:**
  - `KC-LL-01`: 1 event (1 đúng, 0 sai), `hintsUsed: 0`.
  - `KC-LL-02`: 0 event; `KC-LL-03`: 0 event.
- **Kết quả mong đợi `LEARN-01` / `ADAPT-01` (phối hợp Đạt):**
  - `LEARN-01`: `KC-LL-01 = insufficient_data`, `KC-LL-02 = insufficient_data`, `KC-LL-03 = insufficient_data`.
  - `ADAPT-01`: `action ∈ {practice_skill, continue_learning}`, `targetSkillId = KC-LL-01` (yêu cầu thu thập thêm bằng chứng trước khi chuyển Bài 2).

### Kịch bản 2 (`S2_PROFICIENT_ADVANCE`): Kỹ năng học đủ và được phép chuyển bài
- **Đầu vào (`QUIZ-02`):**
  1. Câu `...601` (`KC-LL-01`) → `option-a` (**đúng**).
  2. Câu `...603` (`KC-LL-01`) → `option-a` (**đúng**).
  3. Câu `...604` (`KC-LL-01`) → `option-b` (**đúng**).
- **Bằng chứng `LearningEvent` mong đợi:**
  - `KC-LL-01`: 3 events (3 đúng, 0 sai); `KC-LL-02`: 0; `KC-LL-03`: 0.
- **Kết quả mong đợi `LEARN-01` / `ADAPT-01` (phối hợp Đạt):**
  - `LEARN-01`: `KC-LL-01 = proficient`, `KC-LL-02 = insufficient_data`, `KC-LL-03 = insufficient_data`.
  - `ADAPT-01`: `action ∈ {next_lesson, continue_learning, practice_skill}`, `targetSkillId = KC-LL-02` (cho phép chuyển sang Bài 2 vì tiên quyết `KC-LL-01` đã vững).

### Kịch bản 3 (`S3_NEEDS_REVIEW`): Kỹ năng cần ôn sau khi đã vững tiên quyết
- **Đầu vào (`QUIZ-02`):**
  1–3. Hoàn thành đúng 3 câu `KC-LL-01` (`...601: option-a`, `...603: option-a`, `...604: option-b`).
  4–6. Mở Bài 2 và nộp sai 3 câu `KC-LL-02` (`...602: option-b`, `...605: option-a`, `...606: option-a`).
- **Bằng chứng `LearningEvent` mong đợi:**
  - `KC-LL-01`: 3 events (3 đúng, 0 sai).
  - `KC-LL-02`: 3 events (0 đúng, 3 sai).
  - `KC-LL-03`: 0 event.
- **Kết quả mong đợi `LEARN-01` / `ADAPT-01` (phối hợp Đạt):**
  - `LEARN-01`: `KC-LL-01 = proficient`, `KC-LL-02 = needs_review`, `KC-LL-03 = insufficient_data`.
  - `ADAPT-01`: `action ∈ {review_skill, practice_skill}`, `targetSkillId = KC-LL-02` (**chặn chuyển sang Bài 3** cho đến khi ôn/luyện vững `KC-LL-02`).

### Kịch bản 4 (`S4_PREREQUISITE_GATE_BLOCK`): Chặn bài tiếp theo khi thiếu kỹ năng tiên quyết gốc
- **Đầu vào (`QUIZ-02`):**
  1–3. Nộp sai 3 câu `KC-LL-01` (`...601: option-b`, `...603: option-b`, `...604: option-a`).
  4. Thử làm câu đầu của Bài 2 (`...602` / `KC-LL-02`) → chọn `option-b` (**sai**).
- **Bằng chứng `LearningEvent` mong đợi:**
  - `KC-LL-01`: 3 events (0 đúng, 3 sai).
  - `KC-LL-02`: 1 event (0 đúng, 1 sai).
  - `KC-LL-03`: 0 event.
- **Kết quả mong đợi `LEARN-01` / `ADAPT-01` (phối hợp Đạt):**
  - `LEARN-01`: `KC-LL-01 = needs_review`, `KC-LL-02 = insufficient_data`, `KC-LL-03 = insufficient_data`.
  - `ADAPT-01`: `action ∈ {review_skill, practice_skill}`, `targetSkillId = KC-LL-01` (**chặn chuyển sang Bài 3**, ưu tiên kéo về ôn đúng kỹ năng tiên quyết gốc `KC-LL-01` trước khi học tiếp `KC-LL-02` / `KC-LL-03`).

---

## 4. So sánh Gợi ý Học Thích Ứng vs. Thứ tự Lesson Cố định

| Kịch bản | Vị trí bài hiện tại | Thứ tự Lesson cố định (`position + 1`) | Gợi ý Học Thích Ứng (`ADAPT-01` kỳ vọng) | Khác biệt? |
|---|---|---|---|---|
| `S1_INSUFFICIENT_DATA` | Bài 1 (`KC-LL-01`, mới 1/1 đúng) | Sang Bài 2 (`position: 2`) | Giữ lại luyện thêm `KC-LL-01` vì chưa đủ dữ liệu | **Có** |
| `S2_PROFICIENT_ADVANCE` | Bài 1 (`KC-LL-01`, 3/3 đúng) | Sang Bài 2 (`position: 2`) | Cho phép sang Bài 2 (`KC-LL-02`) vì tiên quyết đã đạt | Không (khớp) |
| `S3_NEEDS_REVIEW` | Bài 2 (`KC-LL-01` 3/3, `KC-LL-02` 0/3) | Sang Bài 3 (`position: 3`) | **Chặn Bài 3**, đề xuất ôn/luyện `KC-LL-02` | **Có** |
| `S4_PREREQUISITE_GATE_BLOCK` | Bài 2 (`KC-LL-01` 0/3, `KC-LL-02` 0/1) | Sang Bài 3 (`position: 3`) | **Chặn Bài 3**, kéo về ôn kỹ năng tiên quyết gốc `KC-LL-01` | **Có** |

---

## 5. Hướng dẫn lặp lại Demo qua API (từ mở bài đến đọc gợi ý)

Khởi động server backend ở terminal 1:

```bash
npm --workspace=@sopiskill/backend run dev
```

Ở terminal 2, chạy chuỗi API sau (ví dụ với kịch bản `S4_PREREQUISITE_GATE_BLOCK`):

```bash
BASE="http://localhost:3000/api/v1"
COURSE_ID="22222222-2222-4222-8222-222222222201"
LESSON1_ID="33333333-3333-4333-8333-333333333301"

# 1. AUTH-02: Đăng nhập lấy accessToken
TOKEN=$(curl -sS -X POST "$BASE/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"email":"demo.student@sopiskill.local","password":"DemoPassword123!"}' \
  | node -e "console.log(JSON.parse(require('fs').readFileSync(0,'utf8')).data.accessToken)")

# 2. COURSE-04: Xem danh sách bài học theo thứ tự cố định (position 1 -> 2 -> 3)
curl -sS "$BASE/courses/$COURSE_ID/lessons" \
  -H "Authorization: Bearer $TOKEN"

# 3. COURSE-05: Mở chi tiết Bài 1
curl -sS "$BASE/lessons/$LESSON1_ID" \
  -H "Authorization: Bearer $TOKEN"

# 4. KC-01: Kiểm tra đồ thị kỹ năng và quan hệ tiên quyết
curl -sS "$BASE/courses/$COURSE_ID/skills" \
  -H "Authorization: Bearer $TOKEN"

# 5. QUIZ-01: Lấy 3 câu hỏi công khai của Bài 1 (không lộ answerKey)
curl -sS "$BASE/lessons/$LESSON1_ID/questions" \
  -H "Authorization: Bearer $TOKEN"

# 6. QUIZ-02: Nộp đáp án (sinh QuizAttempt + LearningEvent thật)
curl -sS -X POST "$BASE/questions/66666666-6666-4666-8666-666666666601/attempts" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: $(node -e 'console.log(crypto.randomUUID())')" \
  -d '{"questionVersionId":"77777777-7777-4777-8777-777777777701","selectedOptionId":"option-b"}'

# 7. LEARN-01 & ADAPT-01 (sau khi Đạt merge nhánh LEARN-01/ADAPT-01):
# curl -sS "$BASE/courses/$COURSE_ID/learner-state" -H "Authorization: Bearer $TOKEN"
# curl -sS "$BASE/courses/$COURSE_ID/next-action"   -H "Authorization: Bearer $TOKEN"
```

---

## 6. Lệnh chạy test tự động (Suite Course/Lesson + Adaptive Demo + Hồi quy)

```bash
# Chạy riêng suite Course, Lesson và Adaptive Demo
npx --workspace=@sopiskill/backend vitest run tests/courses.test.ts tests/lessons.test.ts tests/adaptive-demo.test.ts

# Chạy typecheck và toàn bộ test hồi quy backend
npm --workspace=@sopiskill/backend run typecheck
npm --workspace=@sopiskill/backend test
```
