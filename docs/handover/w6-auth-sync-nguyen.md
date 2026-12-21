# Bàn giao Tuần 6 - W6-AUTH-SYNC - Nguyên

## Đã merge

- Merged `origin/main` vào `nguyen` thành công trước khi làm.
- SHA main đã merge: `d6ea28b`.
- Không có xung đột.

## Commit theo tiêu chí

| Tiêu chí | Trạng thái | Commit | Nội dung |
|---|---|---|---|
| 1 - ERD và shared contract tồn đọng | Hoàn tất | `146f99c` | ERD đủ 18 model, đã đối chiếu schema |
| 2 - QUIZ-02 graded result | Hoàn tất | `3fb7c56` | Thêm `correctOptionId`, `explanation`, QUIZ-01 giữ kín đáp án |
| 3 - Ownership GEN-01..03 | Hoàn tất | `6cd8153`, `d5c5370` | Bổ sung ca 401/400, ownership, cross-user idempotency độc lập |
| 4 - Log và validation | Hoàn tất | `ff8b018`, `a5d260a`, `b174396` | Sanitize log, kiểm tra register/login và lỗi 500 |
| 5 - Kiểm tra cuối và bàn giao | Hoàn tất | `fd39fb3` | Regression và workspace checks PASS |

## Kiểm tra

| Lệnh | Kết quả |
|---|---|
| `git fetch origin` + merge `origin/main` | PASS |
| `docker compose up -d postgres` | PASS: container healthy trên `127.0.0.1:55432` |
| `npm exec -w @sopiskill/db -- prisma migrate deploy` với DB `sopiskill_test` | PASS: không còn migration chờ áp dụng |
| `npm run typecheck -w @sopiskill/shared` | PASS |
| `npm run typecheck -w @sopiskill/db` | PASS |
| `npm run typecheck -w backend` | PASS |
| `npm run build -w frontend` | PASS |
| `npm test -w @sopiskill/shared` | PASS: 1 file, 30 tests |
| Targeted QUIZ/GEN/security tests | PASS: 5 files, 34 tests |
| `npm test -w backend -- --no-file-parallelism` trên `sopiskill_test` | PASS: 24 files, 150 tests |
| `tests/generation-ownership.test.ts` sau chỉnh cross-user Idempotency-Key | PASS: 1 file, 4 tests |

Database dùng: `sopiskill_test`. Không chạy test trên `sopiskill_dev`.

## Tồn đọng contract đã xử lý

- Password: `TextEncoder().encode(password).length <= 72` trong `packages/shared/src/auth.ts`; test byte UTF-8 trong shared contract test.
- Course: `description: z.string().nullable()` trong `packages/shared/src/course.ts`; tài liệu API ghi `null`.
- QUIZ-02: thêm `correctOptionId` và `explanation: string | null` vào shared result schema; backend lấy từ `QuestionVersion.answerKey`/`explanation`.
- QUIZ-01 không thay response công khai.

## Thử nghiệm đỏ

- QUIZ-01: tạm thêm `explanation` vào toàn bộ response; test đỏ đúng do `questionListResponseSchema` strict từ chối field thừa. Đã hoàn nguyên.
- GEN approve: tạm bỏ filter owner trong truy vấn course; test đỏ đúng (outsider nhận 422 thay vì 404). Đã hoàn nguyên.
- Log: tạm log nguyên Error object; test đỏ đúng và bắt được password, token, cookie, DATABASE_URL. Đã hoàn nguyên.

## Cần Hữu và Đạt biết

- Contract QUIZ-02 đã thay đổi: lần nộp thành công có `correctOptionId` và `explanation`.
- Frontend hiện có lớp tương thích `gradedResponse` trong `frontend/src/features/learning/api.ts`. Sau merge, Hữu/Đạt có thể bỏ lớp này và dùng trực tiếp `submitAttemptResponseSchema`; không sửa trong PR này.
- Hữu/Đạt nên review thay đổi shared contract và ownership; không merge khi chưa chạy integration trên `sopiskill_test`.

## Chưa làm

- Không còn integration NOT_RUN trong phạm vi test backend đã chạy.
- Không thay đổi Prisma schema.
- Không push, không merge, không sửa frontend logic hiển thị.

## Nội dung PR dự kiến

- Tiêu đề: `feat(auth-sync): sync auth, quiz and generation contracts`
- Mô tả: đồng bộ ERD 18 model, hoàn tất QUIZ-02 graded response, bổ sung ownership/log tests và tài liệu handover.
- Reviewer đề xuất: Hữu hoặc Đạt.
