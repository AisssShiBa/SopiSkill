# W4-ADAPT · Báo cáo Kiểm chứng Luồng Học Thích Ứng (`QUIZ-02 → LEARN-01 → ADAPT-01`)

Tài liệu này ghi nhận kết quả kiểm chứng thực tế của **Đạt** cho hạng mục **W4-ADAPT** trên PostgreSQL (`sopiskill_dev`) và Express API, sử dụng bộ dữ liệu demo Tuần 3 (`[DEMO] Danh sách liên kết đơn trong C++`) và bộ test tích hợp/hồi quy trong repository.

- **Tài liệu liên quan:** [Kịch bản Demo W3](W3_ADAPTIVE_DEMO_SCENARIOS.md) · [API Contracts](API_CONTRACTS.md) · [Hướng dẫn Postman W4-COURSE](W4_COURSE_POSTMAN.md)
- **Bộ test kiểm chứng bổ sung:** [w4-adaptive-verification.test.ts](../backend/tests/w4-adaptive-verification.test.ts)

---

## 1. Đối chiếu đầu ra thực tế của 4 kịch bản demo Tuần 3

Khóa học demo: `[DEMO] Danh sách liên kết đơn trong C++` (`22222222-2222-4222-8222-222222222201`), đồ thị tiên quyết:
`KC-LL-01` (**Node & Pointer**, `...4401`) → `KC-LL-02` (**Traversal**, `...4402`) → `KC-LL-03` (**Head Insertion**, `...4403`).

Mỗi kịch bản bắt đầu từ lịch sử học tập sạch của `demo.student@sopiskill.local`, nộp các lượt trả lời qua `POST /api/v1/questions/:questionId/attempts` (`QUIZ-02`), sau đó đọc `GET /api/v1/courses/:courseId/learner-state` (`LEARN-01`, `rule-v1`) và `GET /api/v1/courses/:courseId/next-action` (`ADAPT-01`, `adaptive-v1`).

| Kịch bản | Lượt nộp (`QUIZ-02`) | Trạng thái 3 KC (`KC-LL-01` / `KC-LL-02` / `KC-LL-03`) — Mong đợi & Thực tế | `action` & `targetSkill` — Mong đợi & Thực tế | `reasonCode` & `message` thực tế API trả về | Bản ghi DB sau kịch bản (`Attempt / Event / State / Policy`) |
|---|---|---|---|---|---|
| **S1** (`S1_INSUFFICIENT_DATA`) | Bài 1 (`KC-LL-01`): 1 đúng | `insufficient_data` / `insufficient_data` / `insufficient_data` *(Khớp)* | `mini_pretest` → `KC-LL-01` (`4444...4401`) *(Khớp)* | `SKILL_EVIDENCE_NEEDED`<br>*"Hãy làm thêm câu hỏi về Node & Pointer để có đủ dữ liệu đánh giá."* | `1 / 1 / 1 / 1` |
| **S2** (`S2_PROFICIENT_ADVANCE`) | Bài 1 (`KC-LL-01`): 3 đúng | `proficient` / `insufficient_data` / `insufficient_data` *(Khớp)* | `next_lesson` → `KC-LL-02` (`4444...4402`) *(Khớp)* | `PREREQUISITES_MASTERED`<br>*"Bạn đã thành thạo các kỹ năng cần học trước Traversal."* | `3 / 3 / 1 / 3` |
| **S3** (`S3_NEEDS_REVIEW`) | Bài 1 (`KC-LL-01`): 3 đúng<br>Bài 2 (`KC-LL-02`): 3 sai | `proficient` / `needs_review` / `insufficient_data` *(Khớp)* | `review_skill` → `KC-LL-02` (`4444...4402`) *(Khớp)* | `RECENT_ERRORS`<br>*"Nên ôn lại Traversal vì hai lượt làm gần nhất đều sai."* | `6 / 6 / 2 / 6` |
| **S4** (`S4_PREREQUISITE_GATE_BLOCK`) | Bài 1 (`KC-LL-01`): 3 sai<br>Bài 2 (`KC-LL-02`): 1 sai | `needs_review` / `insufficient_data` / `insufficient_data` *(Khớp)* | `review_skill` → `KC-LL-01` (`4444...4401`) *(Khớp)* | `RECENT_ERRORS`<br>*"Nên ôn lại Node & Pointer vì hai lượt làm gần nhất đều sai."* | `4 / 4 / 2 / 4` |

---

## 2. Kiểm chứng Idempotency & toàn vẹn dữ liệu ở `QUIZ-02`

Kiểm tra trực tiếp bằng `POST /api/v1/questions/66666666-6666-4666-8666-666666666601/attempts` từ trạng thái sạch:

| Thao tác | `Idempotency-Key` | Payload (`selectedOptionId`) | HTTP Status & Kết quả thực tế | Số bản ghi DB (`Attempt / Event / State / Policy`) |
|---|---|---|---|---|
| 1. Nộp lần đầu hợp lệ | `key-1` (UUID v4 mới) | `option-a` (đúng) | `201 Created`, `isCorrect: true` | `1 / 1 / 1 / 1` |
| 2. Gửi lại y nguyên | `key-1` (giữ nguyên) | `option-a` (giữ nguyên) | `200 OK`, JSON body trùng khớp hoàn toàn lần 1 | `1 / 1 / 1 / 1` *(không tăng)* |
| 3. Đổi đáp án giữ nguyên key | `key-1` (giữ nguyên) | `option-b` (đổi) | `409 Conflict`, `error.code: "IDEMPOTENCY_CONFLICT"` | `1 / 1 / 1 / 1` *(không ghi thêm/ghi đè)* |

---

## 3. Kiểm chứng tiên quyết gián tiếp (`Node → Duyệt → Chèn`) & tính read-only của GET

Kiểm tra trên chuỗi phụ thuộc 3 tầng `KC-LL-01 (Hiểu Node) → KC-LL-02 (Duyệt danh sách) → KC-LL-03 (Chèn phần tử)` qua API thật:

1. **Vững `Duyệt` (`KC-LL-02`: 3/3 đúng) nhưng thiếu dữ liệu `Node` (`KC-LL-01`: `insufficient_data`)**:
   - `LEARN-01`: `KC-LL-01 = insufficient_data`, `KC-LL-02 = proficient`, `KC-LL-03 = insufficient_data`.
   - `ADAPT-01`: Trả về `action = "mini_pretest"`, `targetSkillId = KC-LL-01`, `reasonCode = "SKILL_EVIDENCE_NEEDED"`. Hệ thống **chặn nhảy sang `KC-LL-03` (Chèn phần tử)** và kéo người học quay lại `KC-LL-01` (Hiểu Node).
2. **Vững `Duyệt` (`KC-LL-02`: 3/3 đúng) nhưng `Node` yếu (`KC-LL-01`: 3/3 sai → `needs_review`)**:
   - `ADAPT-01`: Trả về `action = "review_skill"`, `targetSkillId = KC-LL-01`, `reasonCode = "RECENT_ERRORS"`, tiếp tục chặn `KC-LL-03`.
3. **Hoàn thành cả `Node` và `Duyệt` (`KC-LL-01 = proficient`, `KC-LL-02 = proficient`)**:
   - `ADAPT-01`: Trả về `action = "next_lesson"`, `targetSkillId = KC-LL-03` (Head Insertion), `reasonCode = "PREREQUISITES_MASTERED"`.
4. **Gọi lặp 3 lần liên tiếp `GET /learner-state` và `GET /next-action`**:
   - Cả 3 lần đều trả `200 OK` với JSON giống hệt nhau; tổng bản ghi trong PostgreSQL giữ nguyên (`6 QuizAttempt`, `6 LearningEvent`, `2 LearnerSkillState`, `6 PolicyDecision`).

---

## 4. So sánh Gợi ý Học Thích Ứng vs. Thứ tự Lesson Cố định

| Kịch bản | Bài hiện tại | Nếu đi theo thứ tự cố định (`position + 1`) | Bước SopiSkill gợi ý thực tế (`ADAPT-01`) | Khác biệt & Lý do giải thích |
|---|---|---|---|---|
| **S1** (`S1_INSUFFICIENT_DATA`) | Bài 1 (`KC-LL-01`, 1/1 đúng) | Chuyển sang **Bài 2** (`position: 2`) | Ở lại **Bài 1** (`mini_pretest` → `KC-LL-01`, `SKILL_EVIDENCE_NEEDED`) | **Có.** Mới có 1 bằng chứng (< ngưỡng 3 lượt của `rule-v1`), chưa đủ cơ sở kết luận nắm vững để mở Bài 2. |
| **S2** (`S2_PROFICIENT_ADVANCE`) | Bài 1 (`KC-LL-01`, 3/3 đúng) | Chuyển sang **Bài 2** (`position: 2`) | Mở khóa **Bài 2** (`next_lesson` → `KC-LL-02`, `PREREQUISITES_MASTERED`) | **Khớp hướng đi.** Tiên quyết `KC-LL-01` đạt `proficient` nên cho phép học tiếp `KC-LL-02`. |
| **S3** (`S3_NEEDS_REVIEW`) | Bài 2 (`KC-LL-01` 3/3, `KC-LL-02` 0/3) | Đẩy sang **Bài 3** (`position: 3`) | **Chặn Bài 3**, ôn **Bài 2** (`review_skill` → `KC-LL-02`, `RECENT_ERRORS`) | **Có.** 2 lượt gần nhất của `KC-LL-02` đều sai (`needs_review`); cần củng cố trước khi sang Bài 3. |
| **S4** (`S4_PREREQUISITE_GATE_BLOCK`) | Bài 2 (`KC-LL-01` 0/3, `KC-LL-02` 0/1) | Đẩy sang **Bài 3** (`position: 3`) | **Chặn Bài 3**, quay về **Bài 1** (`review_skill` → `KC-LL-01`, `RECENT_ERRORS`) | **Có.** Lỗ hổng nằm ở kỹ năng nền `KC-LL-01` (`needs_review`), nên hệ thống ưu tiên vá gốc trước khi làm Bài 2 hoặc Bài 3. |

> **Giới hạn của kết quả đối chiếu:** Toàn bộ số liệu và hành vi trên được đo trực tiếp trên **dữ liệu demo seed** (`[DEMO] Danh sách liên kết đơn trong C++`, gồm 3 bài học, 3 KC, 9 câu hỏi, dùng chính sách `rule-v1` + `adaptive-v1`). Kết quả chứng minh hệ thống thực thi đúng đặc tả kỹ thuật và quy tắc học thích ứng theo đồ thị KC, **chưa phải thử nghiệm thực địa trên người học thật** nên không dùng để khẳng định hiệu quả cải thiện điểm số nhân quả (tuân thủ `PRODUCT_SCOPE.md`).

---

## 5. Kết quả chạy test hồi quy và hướng dẫn chạy lại

Các lệnh đã chạy thành công trên nhánh `docs/w4-adapt-verification` với PostgreSQL 16 (`127.0.0.1:55432`):

```bash
npm run seed:demo -w @sopiskill/backend
npm run seed:demo -w @sopiskill/backend
npm test -w @sopiskill/shared
npm run typecheck -w @sopiskill/db
npm run typecheck -w @sopiskill/backend
npm test -w @sopiskill/backend
```

| Hạng mục kiểm tra | Kết quả thực tế |
|---|---|
| `seed:demo` chạy 2 lần liên tiếp | **PASS** (idempotent, không tạo trùng bản ghi) |
| `@sopiskill/shared` (`tests/contracts.test.ts`) | **1/1 file PASS — 30/30 tests PASS** |
| `@sopiskill/db` typecheck (`tsc --noEmit`) | **PASS** |
| `@sopiskill/backend` typecheck (`tsc --noEmit`) | **PASS** |
| `@sopiskill/backend` regression suite (`vitest run`) | **15/15 files PASS — 105/105 tests PASS** |

<details>
<summary>Chi tiết 15 test file đã chạy trong @sopiskill/backend (105/105 PASS)</summary>

- `tests/w4-adaptive-verification.test.ts` (3 tests) — PASS
- `tests/adaptive-demo.test.ts` (6 tests) — PASS
- `tests/adaptive-policy.test.ts` (8 tests) — PASS
- `tests/rule-mastery.test.ts` (7 tests) — PASS
- `tests/skill-dag.test.ts` (5 tests) — PASS
- `tests/quiz-attempt.test.ts` (14 tests) — PASS
- `tests/knowledge-quiz.test.ts` (6 tests) — PASS
- `tests/courses.test.ts` (15 tests) — PASS
- `tests/lessons.test.ts` (5 tests) — PASS
- `tests/auth-login.test.ts` (6 tests) — PASS
- `tests/auth-refresh.test.ts` (9 tests) — PASS
- `tests/auth-logout.test.ts` (5 tests) — PASS
- `tests/auth-me.test.ts` (5 tests) — PASS
- `tests/auth-register.test.ts` (6 tests) — PASS
- `tests/auth-session.test.ts` (5 tests) — PASS

</details>

