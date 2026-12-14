# SopiSkill — Product Scope & MVP 4 tuần

**Phiên bản:** 0.1 — DRAFT để nhóm 3 người phê duyệt  
**Ngày soạn:** 22/11/2026  
**Trạng thái:** Đề xuất phạm vi và tiêu chí nghiệm thu; **không phải chứng nhận đã triển khai**.  
**Phạm vi tài liệu:** Monorepo SopiSkill mới (React/Vite + Express/TypeScript + Prisma/PostgreSQL), không suy diễn tiến độ từ codebase công nghệ cũ.

## 1. Căn cứ và thứ tự ưu tiên

Tài liệu tham chiếu:

1. `SopiSkill_Dinh_huong_Cong_nghe_Thuat_toan_va_Cai_tien_2026.docx` (11/11/2026): tầm nhìn, hành trình học, đề xuất Tutor, Verified RAG, KC và đánh giá thuật toán.
2. `docs/API_CONTRACTS.md` (thiết kế v1.0 ngày 21/11/2026): phạm vi endpoint MVP và phân biệt hạng mục hoãn.
3. `docs/DATA_CONTRACTS.md`, `docs/ERD.md`, `docs/SHARED_CONTRACTS.md`, `docs/ARCHITECTURE.md`: các hợp đồng cần đối chiếu trong repository thực tế.

**Nguyên tắc:** Giữ tầm nhìn học tập thích ứng của tài liệu định hướng; đối với **việc lập trình trong 4 tuần**, ưu tiên hợp đồng API của Monorepo hiện tại. Các khác biệt chưa thống nhất được ghi tại mục 9 để nhóm chốt, không tự giả định đã duyệt.

## 2. Vấn đề và giá trị sản phẩm

SopiSkill là nền tảng hỗ trợ tự học theo chủ đề/tài liệu: xây lộ trình kỹ năng (Knowledge Components — KC), cung cấp học liệu và quiz, ghi nhận bằng chứng học tập, cập nhật trạng thái kỹ năng và gợi ý bước học tiếp theo có thể giải thích.

**Khác biệt cốt lõi:** Không chỉ là chatbot trả lời câu hỏi hoặc website xem bài học. Chức năng Adaptive Learning phải dùng dữ liệu học tập thực và KC mapping có kiểm tra.

## 3. Hành trình người học mục tiêu

1. Người học đăng ký/đăng nhập.
2. Nhập chủ đề hoặc cung cấp tài liệu học được phép sử dụng.
3. Trả lời phỏng vấn cá nhân hóa (trong định hướng gốc: 5 câu) và/hoặc pre-test KC — **cần chốt API/độ ưu tiên**.
4. Xem đề cương, mục tiêu và các KC tiên quyết; kiểm tra/chỉnh sửa và phê duyệt khi luồng generation được triển khai.
5. Học Lesson, làm Quiz với đáp án được giữ phía server; có thể hỏi Tutor theo lesson khi module Tutor sẵn sàng.
6. Hệ thống ghi nhận LearningEvent, cập nhật mastery trạng thái từng KC và gợi ý nội dung học/ôn tiếp theo kèm lý do.

Để demo MVP, toàn bộ hệ thống phải chứng minh được **một chu trình** từ Course/Lesson → Quiz → LearningEvent → Mastery → Next Action. Generation/Tutor là lớp làm giàu trải nghiệm và có cổng phê duyệt riêng, không được làm hỏng vòng học cốt lõi.

## 4. In-scope: phần lõi bắt buộc của MVP 4 tuần (P0)

| Nhóm | Chức năng | Điều kiện nghiệm thu sản phẩm |
|---|---|---|
| AUTH | Register, Login, Refresh, Logout, Me | Quyền truy cập được xác thực; access token không lưu lâu trong browser; refresh dùng HttpOnly cookie; kiểm tra CSRF cho luồng cookie theo thiết kế |
| COURSE | Tạo draft, danh sách/chi tiết Course của người dùng | Người A không đọc/sửa được Course của B; tạo draft không tự kích hoạt LLM |
| LESSON | Liệt kê và xem Lesson của Course | Nội dung chỉ truy cập khi thuộc Course được phép |
| KC GRAPH | Danh sách kỹ năng và prerequisites theo mapping version | DAG không self-loop/cycle/dangling/cross-course; chỉ phục vụ mapping approved theo contract |
| QUIZ | Lấy câu hỏi; nộp câu trả lời single-choice | GET không lộ answerKey/isCorrect; chấm điểm phía server; xử lý Idempotency-Key không tạo attempt trùng |
| LEARNING | Ghi LearningEvent và đọc LearnerSkillState | Bằng chứng lưu có phiên bản câu hỏi/mapping; không nhân đôi event khi retry |
| ADAPTIVE | Rule-based mastery và next action có lý do | Gợi ý dựa trên KC, prerequisites và lịch sử quiz; API GET next-action không tạo side effects |
| QUALITY | Tests, build, API validation, auth/ownership | Có thử nghiệm người dùng A/B, dữ liệu sai, luồng thành công; không log secrets |

API prefix `/api/v1`; JSON `camelCase`; UUID v4; thời gian UTC ISO 8601. Response thành công `{ data: ... }`; lỗi `{ error: { code, message, details, requestId } }`. DTO công khai không chứa `passwordHash`, `answerKey`, refresh token. Chi tiết contract xem `docs/API_CONTRACTS.md` và `packages/shared`.

## 5. AI Generation — mục tiêu có điều kiện, không làm giả chức năng

Tầm nhìn yêu cầu sinh course/lesson/quiz có cấu trúc từ chủ đề. API Contracts v1.0 đưa luồng này vào nhóm **triển khai sau khi thiết kế Job metadata**:

- `POST /courses/:courseId/generations` → nhận job, trả `202`.
- `GET /jobs/:jobId` → đọc trạng thái.
- `POST /courses/:courseId/approve` → chỉ phê duyệt khi mapping và nội dung đạt validator.
- Worker dự kiến dùng BullMQ/Redis, provider-neutral LLM adapter, output schema validation; quản lý retry, chi phí và idempotency.

**Điều kiện mở Issue triển khai:** hợp đồng Job/status, policy khi generation lỗi, phiên bản lesson/question/mapping, khóa đáp án và validation được nhóm duyệt. Không gọi `POST /courses` là 'AI Course Generator'. Nếu dùng học liệu seed/fixture để demo vòng học cốt lõi, phải ghi rõ là **demo data**, không quảng bá là AI sinh thật.

## 6. AI Tutor và Verified PDF RAG — mục tiêu định hướng, quyết định phạm vi còn mở

Tài liệu định hướng 11/11 ưu tiên Tutor grounded theo Lesson và PDF RAG có citation, nhưng API Contracts 21/11 đặt Tutor/PDF RAG trong nhóm **chờ thiết kế bổ sung**.

**Đề xuất ưu tiên của bản DRAFT này:**

- Nếu vòng học cốt lõi và Generation đã ổn định: thử **Tutor tối thiểu**, hint-first, dựa trên lesson được phép, có ownership và giới hạn nội dung.
- **Verified PDF RAG** chỉ bắt đầu khi nhóm phê duyệt thời gian, nguồn PDF có phép, mô hình source/chunk/version, truy xuất và citation validator; không gắn citation giả.
- Không cam kết cả Tutor hoàn chỉnh, Verified RAG đầy đủ và thuật toán nâng cao chỉ trong 4 tuần mà chưa có đánh giá năng lực/chi phí.

Đây là **đề xuất cắt phạm vi** để nhóm duyệt, không phải việc tự sửa mục tiêu ban đầu.

## 7. Out-of-scope cho bản triển khai lõi

- BKT/PFA chạy production hoặc dùng điểm heuristic làm xác suất nắm vững (có thể đánh giá offline/shadow sau baseline).
- IRT, DKT, full reinforcement learning, contextual bandit, tự train/fine-tune LLM.
- Web crawl diện rộng, ingest nguồn không có quyền, billing/thanh toán.
- Đánh giá hiệu quả học tập bằng khẳng định nhân quả khi chưa có dữ liệu thực.

## 8. Trạng thái đã biết tại thời điểm soạn

Những kết quả đã được người triển khai báo cáo trong quá trình thiết lập Monorepo:

| Thành phần | Trạng thái ghi nhận |
|---|---|
| Monorepo React/Vite + Express/TS + packages/shared + packages/db | Đã tạo |
| Shared Zod/DTO | Build/typecheck và 30/30 tests đã báo cáo thành công |
| PostgreSQL Docker | Healthy; Prisma schema 18 models validate |
| Prisma Client | Generate/build/import `createPrismaClient` thành công |
| Express backend | Đã in log khởi động port 4100 và kết nối PostgreSQL |
| Health GET qua HTTP | Chưa có bằng chứng `curl` trong đối thoại gần nhất |
| Auth/Course/Quiz/Adaptive chức năng thật | Chưa có bằng chứng nghiệm thu trong Monorepo mới |

Không yêu cầu viết lại những phần đã có. Trước khi code nhiệm vụ mới, kiểm tra source/branch mới nhất.

## 9. Quyết định cần chốt trong kickoff

- [ ] **SCOPE-01:** Sử dụng một vòng học dữ liệu seed trước, hay bắt buộc AI Generation thật trong demo đầu tiên? Đề xuất: demo vòng học thực trước; tích hợp generation có validator sau.
- [ ] **SCOPE-02:** Phỏng vấn 5 câu/pre-test có bắt buộc trong MVP 4 tuần không? Định hướng có, nhưng API Contracts chưa đặc tả endpoint.
- [ ] **SCOPE-03:** AI Tutor mức tối thiểu trong tuần 4 hay đưa vào phiên bản sau? Cần contract, ownership và policy hint-first.
- [ ] **SCOPE-04:** Verified PDF RAG có thời gian triển khai/đánh giá riêng hay hoãn sau MVP? Định hướng ưu tiên nhưng API hiện hoãn.
- [ ] **SCOPE-05:** Chi phí LLM, provider, mock/fallback và nội dung có phép do ai duyệt?

## 10. Phân công đề xuất — 3 người cùng Full-stack

Thay vì chia cứng Frontend/Backend/AI, chia theo **luồng chức năng có API + UI + tests**:

| Người | Luồng chức năng chính | Nhiệm vụ tuần 1 | Ranh giới tích hợp |
|---|---|---|---|
| Thành viên 1 | Auth + giao diện nền / onboarding | S1-01: Auth Foundation | Quyết định JWT/cookie/CSRF do cả nhóm duyệt; cung cấp middleware auth cho người khác |
| Thành viên 2 | Course + Lesson + generation | S1-02: Course Foundation | Dùng auth identity/middleware chung; không tự tạo giải pháp auth khác |
| Thành viên 3 | KC + Quiz + Learning + Adaptive | S1-03: KC & Quiz Foundation | Dùng DTO/version đã thống nhất; không lộ đáp án, không gán điểm bằng LLM |

Các vai trò trên là **đề xuất phân công**, không phải đánh giá năng lực từng thành viên. Một lần/tuần rà soát độ khó và chuyển hỗ trợ/test để cân bằng khối lượng. Leader cũng code và chịu trách nhiệm review các thay đổi shared/schema/chung; không có nghĩa Leader làm toàn bộ backend.

## 11. Quy trình Git / Issue tối giản

- 1 GitHub Issue lớn/người/đợt (khoảng 2–5 ngày), checklist bên trong; không tạo Issue cho từng dòng code.
- Có thể dùng 3 nhánh cá nhân lâu dài (`dev/member-1`, `dev/member-2`, `dev/member-3`); mỗi PR nên nhỏ, chỉ chứa một thay đổi có thể review; sync `main` sau merge.
- Mọi thay đổi API/DTO/schema phải được người tiêu thụ cùng review trước khi merge.
- GitHub Issues/PR là nguồn theo dõi công việc; tài liệu này là nguồn phạm vi/tiêu chí sản phẩm.
- Nếu PR chứa nhiều nhiệm vụ chưa xong, chia PR/cherry-pick thay vì merge chức năng dở dang.

## 12. Mốc 4 tuần và tiêu chí demo

| Tuần | Kết quả kỳ vọng |
|---|---|
| 1 | 3 slice nền tảng độc lập: Auth, Course, KC/Quiz, có unit/API tests và giao diện tối thiểu |
| 2 | Tích hợp Auth/Course/Lesson/Quiz submit, ghi LearningEvents, ownership được kiểm thử |
| 3 | Mastery rule-based + Next Action; Generation worker nếu contract đã duyệt; demo vòng học hoàn chỉnh |
| 4 | Ổn định, integration/E2E, đo chất lượng; cân nhắc Tutor/PDF RAG dựa trên gate ở mục 9; báo cáo và demo |

**Definition of Done:** Có PR được review, build/typecheck/tests liên quan, contract và docs không sai lệch, không lộ secrets, không làm hỏng flow đã hoạt động, đã merge `main` và có bằng chứng demo/test.

**Demo đạt tối thiểu:** Người A đăng nhập → xem/tạo khóa học của mình (được cung cấp lesson + KC hợp lệ) → làm quiz → server chấm và ghi sự kiện đúng một lần → learner mastery thay đổi → nhận khuyến nghị bước tiếp theo có lý do. Người B không truy cập được dữ liệu của A.

---

**Chưa khóa phạm vi:** Leader cần cho ba thành viên review, đánh dấu các mục SCOPE-01..05 và lưu quyết định trong Issue kickoff trước khi chuyển tài liệu từ DRAFT sang APPROVED.
