# Hướng dẫn làm việc với SopiSkill

Áp dụng cho toàn bộ repository. Khi bắt đầu một task, kiểm tra branch, thay đổi đang có và mã nguồn liên quan. Đối chiếu yêu cầu với Issue hoặc checklist được giao nếu có, rồi chọn tài liệu ở bảng dưới.

## Hướng đi của dự án

SopiSkill là nền tảng học thích ứng. Luồng lõi là Auth → Course/Lesson → Knowledge Component (KC) → Quiz → LearningEvent → mastery theo kỹ năng → gợi ý bước học tiếp có lý do.

- Giai đoạn hiện tại là **Backend-first**. Ưu tiên REST API với Express/TypeScript, PostgreSQL/Prisma, Shared Zod Contracts, kiểm thử và thuật toán KC/Adaptive. Triển khai giao diện sau khi Đạt duyệt thiết kế Stitch và nhóm mở phạm vi Frontend.
- Đi theo roadmap Backend hiện hành: Auth, Course, KC/DAG và câu hỏi công khai → Lesson, nộp Quiz, LearningEvent và rule-based mastery → Adaptive Policy, so sánh baseline và kiểm thử tích hợp.
- Chờ nhóm chốt phạm vi trước khi mở AI Generation/worker, AI Tutor, PDF RAG hoặc benchmark LLM. Dùng `rule_based` cho mastery trong MVP. BKT/PFA thuộc hướng nghiên cứu offline khi có đủ dữ liệu.

## Đọc tài liệu theo việc đang làm

| Khi cần | Mở |
| --- | --- |
| Phạm vi Backend-first, roadmap và cách xử lý góp ý | [Backend Scope](docs/BACKEND_SCOPE.md) |
| Thiết lập môi trường, phối hợp và bàn giao | [README](README.md), [CONTRIBUTING](CONTRIBUTING.md), [Team README](docs/SopiSkill%20%E2%80%93%20TEAM_README%20%28Backend-first%29.docx) |
| Kiến trúc và chiều phụ thuộc | [ARCHITECTURE](docs/ARCHITECTURE.md) |
| Quy ước dữ liệu, auth, ownership và idempotency | [DATA_CONTRACTS](docs/DATA_CONTRACTS.md) |
| Endpoint, HTTP status, mã lỗi và hành vi | [API_CONTRACTS](docs/API_CONTRACTS.md) và route/test hiện hành |
| DTO và Zod | [SHARED_CONTRACTS](docs/SHARED_CONTRACTS.md), [source](packages/shared/src/index.ts) và [contract tests](packages/shared/tests/contracts.test.ts) |
| Quan hệ dữ liệu và lưu trữ | [ERD](docs/ERD.md), [Prisma schema](packages/db/prisma/schema.prisma) và [migrations](packages/db/prisma/migrations/) |

Dùng Backend Scope để xác định việc thuộc đợt hiện tại và nhận biết các góp ý đang chờ chốt. Dùng mã nguồn, migration và test để xác nhận hành vi đã triển khai. Khi tài liệu, schema và code lệch nhau, chỉ rõ chỗ lệch và đưa điểm ảnh hưởng hợp đồng hoặc phạm vi cho Đạt/nhóm chốt trước khi đổi. Với thay đổi hợp đồng đã thống nhất, cập nhật tài liệu, schema và test liên quan trong cùng PR.

## Cách tổ chức và viết code

- Giữ npm workspaces và kiến trúc modular monolith. Quản lý `package-lock.json` tại root. Bám phiên bản Node/npm đã ghi trong README. Việc đổi dependency, schema hoặc migration cần được nhóm thống nhất theo `CONTRIBUTING.md`. Thay đổi kiến trúc cần Issue và Leader duyệt.
- `backend/` giữ HTTP, middleware, auth, nghiệp vụ và điều phối dữ liệu. Theo cách đang dùng, khai báo Express Router theo chức năng ở `src/routes/`, đăng ký trong `app.ts` và giữ khởi động/kết nối/tắt server ở `server.ts`. Giữ route gọn, đưa nghiệp vụ có nhiều quy tắc hoặc cần test riêng vào service hay hàm thuần. Dùng Prisma instance từ `backend/src/lib/prisma.ts`.
- `packages/shared/` chứa hợp đồng công khai. Khai báo Zod schema theo domain, dùng `z.strictObject()` cho shape đóng, suy kiểu qua `z.infer`, tái sử dụng helper trong `common.ts` và export qua `src/index.ts`. Giữ contract tests kiểm tra cả dữ liệu hợp lệ và field thừa/nhạy cảm.
- `packages/db/` sở hữu Prisma schema, migration và factory tạo client. Import `@sopiskill/shared` và `@sopiskill/db` qua package exports, giữ mã generated do Prisma quản lý và giữ nguyên migration đã commit. Frontend chỉ dùng API và hợp đồng công khai, giữ các thuật toán độc lập với Express/React và tránh circular dependencies. Kiểm tra cây thư mục trước khi tạo module hoặc workspace mới.
- Theo TypeScript strict và ESM/NodeNext. Giữ đuôi `.js` cho import tương đối trong các workspace này. Dùng `camelCase` cho biến, field TS/JSON, `PascalCase` cho type/interface và model Prisma, `snake_case` cho database và giá trị enum nhiều từ theo hợp đồng. Bám tên domain đã có và dùng comment ngắn cho quyết định nghiệp vụ khó thấy từ code.

## Hợp đồng và tính toàn vẹn

- Dùng prefix `/api/v1`, UUID v4 cho ID nghiệp vụ công khai, timestamp UTC ISO 8601 với đúng 3 chữ số mili-giây. Thành công trả `{ data }`, danh sách phân trang thêm `meta`, lỗi trả `{ error: { code, message, details, requestId } }`. Giữ nguyên HTTP status và ngoại lệ của từng endpoint, ví dụ logout `204` không body.
- Validate params, query, body và header theo hợp đồng. Lấy danh tính/ownership từ auth đã xác minh, kiểm tra quyền ở server và map sang DTO công khai. Giữ `passwordHash`, refresh token, secret, stack trace và `answerKey` khỏi response JSON. Dùng `.env.example` khi cần xem biến cấu hình, giữ `.env` và secrets ngoài Git.
- KC graph dùng mapping version đã duyệt. Kiểm tra node và cạnh đúng course/version, self-loop, chu trình, cạnh trùng và node không tồn tại. Giữ mapping đã duyệt và được dùng để chấm điểm bất biến.
- Chấm Quiz ở server. Lưu version câu hỏi và mapping thực tế đã dùng. Bảo đảm QuizAttempt, LearningEvent và cập nhật đồng bộ liên quan bằng transaction và ràng buộc duy nhất. Với QUIZ-02, cùng user/key/payload trả lại kết quả cũ, cùng key nhưng payload khác trả `409 IDEMPOTENCY_CONFLICT`.
- Adaptive Policy dùng learning evidence và prerequisite, trả `reasonCode` và ghi nhận version của model/policy theo hợp đồng. `GET /next-action` chỉ đọc, có thể trả `{ data: null }`.

## Kiểm tra và bàn giao

- Chạy lệnh từ root theo workspace liên quan. Kiểm tra script trong `package.json` vì tài liệu onboarding có thể cũ hơn code. Dùng `npm ci` khi cần cài theo lockfile. Build các workspace phụ thuộc trước khi kiểm tra backend nếu thiếu output.
- Shared Contracts dùng `npm test -w @sopiskill/shared`. Typecheck dùng `npm run typecheck -w backend` và `npm run typecheck -w @sopiskill/db` theo phạm vi. Chạy Vitest/Supertest khi suite backend đã được thiết lập, kiểm tra cả validation, ownership, response shape và retry nếu task liên quan. Script test placeholder chưa phải bộ kiểm thử.
- Khi cần chạy tích hợp local, dùng `docker compose up -d postgres` và `npm run dev -w backend`. Backend đọc biến từ `packages/db/.env` qua dev script. Kiểm tra `/api/v1/health` hoặc `/api/v1/health/db` tùy mục tiêu. Làm theo README khi áp dụng migration đã commit cho DB phát triển.
- Giữ mỗi branch/PR tập trung một Issue. Theo `CONTRIBUTING.md`, dùng `feature|fix|chore|docs/<issue-id>-<description>` và commit `type(scope): description`. Bàn giao kèm kết quả kiểm tra và blocker thực tế. Nghiệm thu theo checklist của nhóm sau khi PR được người khác review và merge. Dùng Google Sheet được dẫn trong README cho giao việc và nghiệm thu.
