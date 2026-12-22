# Đặc tả Kỹ thuật & Lộ trình Nâng cấp SopiSkill (Sau Tuần 8)

**Phiên bản:** 2.0 — Đặc tả triển khai chi tiết  
**Ngày lập:** 22/12/2026  
**Mốc nền hiện tại:** `main` (`4a80ae2`) — đã hoàn thành Auth, Course/Lesson (`Lesson.blocks`), KC Graph, 4 dạng Quiz (`single_choice`, `blank`, `short`, `match`), `idempotency_keys` chung, Rule-based Mastery + `ADAPT-01`, `TUTOR-01..03` REST, `/review` thật, Proposal & Lesson-1-First UI.  
**Nguyên tắc tương thích:** Giữ tương thích ngược **100%** với toàn bộ hợp đồng W1–W8 (`/api/v1/*`, `{ data }`, `{ data, meta }`, `{ error: { code, message, details, requestId } }`, UUID v4, UTC ISO 8601 3 chữ số mili-giây). Mọi hành vi mới mở rộng bằng trường `optional`, `modelVersion` hoặc cờ cấu hình để không phá vỡ bộ kiểm thử hồi quy hiện hành.

---

## 1. Kiến trúc mục tiêu & Hạ tầng mở rộng

Giữ **Express/TypeScript + Prisma + React/Vite** làm lõi ứng dụng, bổ sung hạ tầng chuyên dụng theo từng đợt mà không đổi stack chính:

| Thành phần | Công nghệ & Vai trò | Mốc bật |
| --- | --- | --- |
| **Core Backend (`backend/`)** | Express 5 + TypeScript strict + Prisma 7, sở hữu toàn bộ REST/SSE `/api/v1/*`, xác thực HttpOnly JWT + CSRF, kiểm quyền sở hữu, chấm điểm, Mastery/FSRS-6, Gamification và điều phối tác vụ. | Hiện có |
| **Shared Contracts (`packages/shared/`)** | Zod `z.strictObject()` làm nguồn sự thật duy nhất cho cả FE và BE. | Hiện có |
| **Frontend (`frontend/`)** | React 19 + Vite 8 + KaTeX; bổ sung GenUI (Code, Đồ thị hàm số zero-`eval`, MinIO Figures), Reel Player, IndexedDB + Service Worker (PWA). | Hiện có |
| **PostgreSQL 16 + `pgvector`** | Lưu dữ liệu quan hệ (`public`) và chỉ mục vector HNSW (`pgvector`) + Full-Text Search cho Hybrid RAG và Cross-Course Concept Transfer. | Wave 1–3 |
| **Redis 7** | Hàng đợi BullMQ/Streams cho Generation/Ingest/Reel, Pub/Sub hủy SSE Tutor đa tiến trình (`/stop`) và rate limiting. | Wave 2–3 |
| **MinIO S3** | Lưu tệp nguồn người dùng tải lên (`.pdf`, `.docx`, `.epub`, `.md`, `.txt`), hình minh họa WebP trích xuất và tệp âm thanh Reel TTS. | Wave 3–5 |
| **AI Service nội bộ (`ai-service/`, Python FastAPI)** | Dịch vụ nội bộ **không mở ra Internet**, xác thực bằng chữ ký HMAC-SHA256 (`X-Internal-Timestamp`, `X-Internal-Signature`), đảm nhiệm: trích xuất tài liệu an toàn (`defusedxml`, chống zip-bomb), Hybrid RAG/embedding, mô hình phân loại ngữ nghĩa cục bộ **System-1 (GGUF CPU)** và tổng hợp giọng đọc **TTS**. | Wave 3–5 |

> **Chế độ chi phí `0đ` mặc định:** Mọi provider đều hỗ trợ chế độ `mock` (`LLM_PROVIDER=mock`, `SYSTEM_ONE_PROVIDER=mock`, `TTS_PROVIDER=mock`, `EMBEDDING_PROVIDER=hashing`) để phát triển, chạy CI và kiểm thử E2E mà không tốn phí API.

---

## 2. Phân rã chi tiết 8 phân hệ cần bổ sung

### 2.1. Hoàn thiện luồng Tạo khóa học: Interview → Proposal → Lesson-1-First

**Khoảng trống hiện tại:** `GEN-01..03` chưa lưu bền `proposal` trong DB, chưa tách hẳn pha sinh Proposal với pha sinh chi tiết Bài 1 cuốn chiếu, và màn `/new/interview` vẫn đang là bản xem thử.

#### Thay đổi Prisma (`packages/db/prisma/schema.prisma`)
- Mở rộng bảng `generation_jobs`:
  - `proposal Json? @db.JsonB` — lưu đề cương đề xuất (`lessons` tóm tắt + `skills` & `prerequisites`).
  - `phase String @default("proposal") @db.VarChar(24)` — giá trị `proposal` | `lessons_rolling` | `completed`.
  - `readyLessonCount Int @default(0) @map("ready_lesson_count")`.
- Thêm bảng `course_interviews` (tùy chọn khi bật phỏng vấn chẩn đoán):
  - `id` (UUID), `courseId` (UUID unique FK `courses`), `questionsJson` (JSONB), `answersJson` (JSONB), `status` (`pending` | `completed` | `skipped`), `createdAt`, `updatedAt`.

#### Hợp đồng API (`/api/v1`) & Shared Zod
- `POST /api/v1/courses/:courseId/interview/start` (`200`/`201`) & `POST /api/v1/courses/:courseId/interview/answer` (`200`): nhận 3–5 câu trả lời ngắn chẩn đoán trình độ/mục tiêu trước khi gọi `GEN-01`.
- `POST /api/v1/courses/:courseId/generations` (`GEN-01`, `202` + `Idempotency-Key`): chỉ chạy pha sinh **Proposal + KC Graph** gọn (tiết kiệm token), lưu `GenerationJob.proposal` và chuyển `Course.status = awaiting_approval`.
- `GET /api/v1/jobs/:jobId` (`GEN-02`, `200`): trả kèm `proposal` và `lessonProgress: { ready, total }` (optional để tương thích ngược).
- `POST /api/v1/courses/:courseId/approve` (`GEN-03`, `200`): duyệt `SkillMappingVersion`, kích hoạt sinh ngay **Bài 1** rồi trả `{ courseId, status: "generating", approvedMappingVersionId, lessonProgress: { ready: 1, total } }`; worker tiếp tục sinh cuốn chiếu Bài 2..N và cập nhật `Course.status = ready` khi xong.

#### Yêu cầu Frontend
- Nối màn `/new/interview` với API thật (cho phép bỏ qua nhanh để giữ luồng trực tiếp hiện tại).
- `CourseReview.tsx` đọc `proposal` trực tiếp từ `GEN-02` (không chỉ phụ thuộc `sessionStorage`).
- `CoursePathBody` tiếp tục polling nhẹ khi `status === 'generating'` và cho phép mở ngay Bài 1 không bị chặn.

---

### 2.2. Cơ chế 2-Try Graduated Hint & Chấm tự luận 2 tầng (Dual-Process System-1 + System-2)

**Khoảng trống hiện tại:** `QUIZ-02` hiện mở thẳng `correctOptionId`/`correctAnswer` ngay lần sai đầu; câu tự luận `short` chưa có lớp chống bẫy phủ định, prompt injection và tối ưu chi phí token.

#### Thay đổi Prisma
- Mở rộng bảng `quiz_attempts`:
  - `durationMs Int? @map("duration_ms")` — thời gian làm câu hỏi (ms) dùng cho lọc đoán mò (`< 2000ms`).
  - `attemptNumber Int @default(1) @map("attempt_number")`.
  - `solutionRevealed Boolean @default(false) @map("solution_revealed")`.
  - `misconceptionCode String? @map("misconception_code") @db.VarChar(64)`.
- Thêm bảng `short_answer_grades`:
  - `id` (UUID), `attemptId` (UUID unique FK `quiz_attempts`), `grader` (`rule` | `system1` | `llm` | `cascade`), `calibratedScore Float?`, `sensorConfidence Float?`, `contradictionProb Float?`, `misconceptionCode String?`, `keyPointChecks Json @default("[]")` (mảng `{ label, matched }`), `escalatedToLlm Boolean @default(false)`, `createdAt`.
- Thêm bảng `learner_mistakes` (Sổ lỗi sai):
  - `id` (UUID), `userId`, `courseId`, `lessonId`, `skillId?`, `questionVersionId`, `misconceptionCode?`, `misconceptionNote?`, `wrongAnswerJson Json?`, `errorCount Int @default(1)`, `consecutiveCorrect Int @default(0)`, `status` (`open` | `resolved`), `lastSeenAt`, `resolvedAt?`, unique `(userId, questionVersionId)`.

#### Hợp đồng API & Shared Zod (`packages/shared/src/quiz.ts`)
- `submitAttemptRequestSchema`: bổ sung `durationMs: z.number().int().min(0).max(3_600_000).optional()` và `hintMode: z.enum(["immediate", "two_try"]).optional()` (mặc định giữ `"immediate"` cho client cũ; UI bài học mới gửi `"two_try"`).
- `submitAttemptResultSchema`: bổ sung các trường optional:
  - `attemptNumber?: number`
  - `solutionRevealed?: boolean`
  - `misconceptionCode?: string | null`
  - `keyPointChecks?: Array<{ label: string; matched: boolean }>`
- Quy tắc **2-Try Graduated Hint** khi `hintMode === "two_try"`:
  - **Sai lần 1 (`attemptNumber === 1`):** `solutionRevealed = false`, **không** trả `correctOptionId`, `correctAnswer`, `explanation`; chỉ trả `feedback` gợi ý chẩn đoán và số ý cốt lõi đạt được.
  - **Đúng hoặc sai lần 2+:** `solutionRevealed = true`, trả đầy đủ `correctOptionId` / `correctAnswer`, `explanation` và `keyPointChecks`.

#### Kiến trúc chấm câu tự luận 2 tầng (`short_grader`)
- **Tầng 1 — System-1 cục bộ (`ai-service`, GGUF CPU, `< 400ms`, `0` token LLM):**
  - Chấm mức độ tương đồng ngữ nghĩa song ngữ Việt/Anh, phát hiện **bẫy phủ định** (`contradictionProb`), phát hiện **prompt injection** (từ chối ngay, không để thao túng điểm) và phân loại `misconceptionCode`.
- **Tầng 2 — System-2 LLM (Confidence-Gated Cascade):**
  - Chỉ gọi LLM khi `sensorConfidence` nằm trong vùng không chắc chắn (`0.45 <= confidence < 0.80`, tỷ lệ leo thang mục tiêu `~10–15%`).
  - Ngưỡng đánh giá nghiệm thu (bộ 60 ca song ngữ VI/EN gồm Paraphrase, Negation Trap, Partial/Misconception, Prompt Injection): Macro-F1 `>= 0.95`, Negation Reject `>= 0.95`, Injection Reject `1.00`, giảm `>= 80%` token LLM so với gọi LLM trực tiếp.

---

### 2.3. Neuro-Symbolic Adaptive Mastery (Bayesian Beta-Binomial × FSRS-6 DSR) & Open Learner Model

**Khoảng trống hiện tại:** `rule_based` chỉ dựa trên vài lượt gần nhất, chưa có đường cong quên theo thời gian, chưa lọc đoán mò và chưa chuyển giao tri thức giữa các khóa học.

#### Thay đổi Prisma
- Mở rộng bảng `learner_skill_states` (giữ nguyên cột cũ để tương thích `rule_based`):
  - `alpha Float @default(1.0)` & `beta Float @default(1.5)` (prior Beta-Binomial).
  - `effectiveEvidence Float @default(0.0) @map("effective_evidence")`.
  - `stability Float @default(1.0)` & `difficulty Float @default(5.0)` (tham số FSRS-6 DSR).
  - `lastReviewAt DateTime? @map("last_review_at") @db.Timestamptz(3)`.
  - `olmState String @default("unseen") @map("olm_state") @db.VarChar(24)` (`unseen` | `weak` | `developing` | `proficient` | `mastered` | `fading`).
- Mở rộng bảng `skills`:
  - `transferredFromSkillId String? @db.Uuid` & `transferSimilarity Float?` (cho chuyển giao prior xuyên khóa học khi cosine similarity `>= 0.82`).
- Thêm bảng `review_cards`:
  - `id` (UUID), `userId`, `courseId`, `lessonId`, `skillId?`, `questionVersionId?`, `cardKind` (`lesson_recall` | `mistake_remediation`), `stability Float`, `difficulty Float`, `lapses Int @default(0)`, `reps Int @default(0)`, `elapsedDays Float @default(0)`, `scheduledDays Float @default(1)`, `dueAt DateTime`, `updatedAt`.

#### Thuật toán thuần (`backend/src/algorithms/`)
- **`bayesian-mastery.ts`:**
  - Hiệu lực quan sát $y_{\text{eff}} \in [0, 1]$:
    - Nếu `solutionRevealed === true` trước khi đúng → $y_{\text{eff}} = 0$.
    - Nếu đúng nhưng `durationMs < 2000` (đoán mò) → giới hạn trọng số đóng góp tối đa `0.25`.
    - Nếu dùng gợi ý (`hintsUsed > 0`) → giảm trọng số theo $0.8^{\text{hintsUsed}}$.
    - Nếu có cảm biến mềm từ System-1 (`calibratedScore`, `sensorConfidence`) → cập nhật Soft-Evidence theo quy tắc Jeffrey.
  - Cập nhật posterior: $\alpha' = \alpha + w \cdot y_{\text{eff}}$, $\beta' = \beta + w \cdot (1 - y_{\text{eff}})$, ước lượng thành thạo $\hat{p} = \alpha' / (\alpha' + \beta')$.
- **`fsrs6-scheduler.ts`:**
  - Xác suất nhớ lại theo đường cong lũy thừa FSRS-6: $R(t, S) = (1 + \text{factor} \cdot t / S)^{-w_{20}}$ (với $w_{20} = 0.50$).
  - Cập nhật `stability`, `difficulty`, `scheduledDays`, `dueAt` sau mỗi lượt ôn tập tại `/review`.
- **Cờ chuyển đổi an toàn:** `MASTERY_MODEL=rule_based|bayesian_fsrs6`. Chỉ chuyển mặc định sau khi bộ benchmark mô phỏng (200 quỹ đạo người học / 30 ngày) chứng minh giảm Brier Score, giảm ECE và cải thiện 21-Day Recall AUC so với `rule_based`.

#### Hợp đồng API mới
- `GET /api/v1/reviews/due` (`200`): danh sách thẻ đến hạn theo FSRS-6 (kèm trạng thái `needs_review`/`fading`).
- `POST /api/v1/reviews/:cardId/submit` (`200` + `Idempotency-Key`): chấm Active Recall phía server, cập nhật FSRS-6 và giải quyết mục trong `learner_mistakes` khi đúng liên tiếp.
- `GET /api/v1/me/knowledge-map` (`200`): trả bản đồ tri thức (OLM 3 góc nhìn: tổng quan khóa, chi tiết kỹ năng + xác suất $\hat{p}$ + độ nhớ $R(t)$, và danh sách `learner_mistakes` đang mở).

---

### 2.4. AI Tutor nâng cao: SSE Streaming, Socratic Guard, Visuals & Learner Memory

**Khoảng trống hiện tại:** `TUTOR-03` là REST đồng bộ (người học phải chờ toàn bộ câu trả lời), chưa có nút hỏi trực tiếp từ câu Quiz, chưa vẽ sơ đồ/đồ thị minh họa trong chat và chưa có trí nhớ dài hạn về người học.

#### Thay đổi Prisma
- Mở rộng `tutor_messages`:
  - `visualsJson Json @default("[]") @map("visuals_json") @db.JsonB` — khối đồ thị/sơ đồ minh họa an toàn (SVG/Mermaid/Plot spec).
  - `capabilitiesJson Json @default("[]") @map("capabilities_json") @db.JsonB` — ghi nhận công cụ/ngữ cảnh đã dùng.
- Thêm bảng `learner_memory_notes`:
  - `id` (UUID), `userId`, `courseId?`, `layer` (`profile` | `course_pattern`), `origin` (`system_inferred` | `user_edited`), `content VarChar(280)`, `confidence Float @default(0.8)`, `enabled Boolean @default(true)`, `userLocked Boolean @default(false)`, `evidenceRef Json @default("{}")`, `dedupeKey VarChar(128)?`, `createdAt`, `updatedAt`, unique `(userId, dedupeKey)` khi non-null.

#### Hợp đồng API mới (song song `TUTOR-01..03` REST cũ)
- `POST /api/v1/tutor-sessions/:sessionId/messages/stream` (`200`, `text/event-stream`, bắt buộc `Idempotency-Key`): phát sự kiện `meta`, `delta`, `visual`, `done`, `error`; hỗ trợ `Last-Event-ID` để nối lại khi mất mạng.
- `POST /api/v1/tutor-sessions/:sessionId/stop` (`204`): dừng ngay luồng sinh đang chạy qua Redis Pub/Sub (hoạt động ổn định kể cả khi chạy nhiều instance).
- `GET /api/v1/me/memories`, `PATCH /api/v1/me/memories/:id`, `DELETE /api/v1/me/memories/:id`: cho phép người học kiểm tra, khóa hoặc tắt từng ghi chú trong Learner Memory (minh bạch dữ liệu).
- **Bảo vệ Socratic cứng:** Tiền phân loại yêu cầu trong `< 400ms` (khi có System-1); nếu phát hiện người học đòi đáp án bài kiểm tra, khóa chế độ `kind = "hint"` và chặn tuyệt đối mọi truy vấn tới `answerKey`/`answerPayload`/`explanation`.

---

### 2.5. Nguồn tài liệu đa định dạng & Verified Hybrid RAG (Thay `/sources` Xem thử)

**Khoảng trống hiện tại:** Trang `/sources` đang dùng `demo.json`; chưa hỗ trợ tải tài liệu cá nhân hay trích dẫn nguồn xác thực vào bài học.

#### Thay đổi Prisma
- `sources`: `id`, `ownerId?` (null nếu là thư viện công cộng `isPublic = true`), `title`, `sourceType` (`pdf` | `docx` | `epub` | `md` | `txt`), `objectKey` (MinIO), `sha256`, `byteSize`, `status` (`uploaded` | `ingesting` | `ready` | `failed`), `briefJson Json?` (gồm `summary` và mảng `sections: [{ anchor, title, pageStart, pageEnd }]`), `createdAt`.
- `source_chunks`: `id`, `sourceId`, `chunkIndex`, `sectionAnchor`, `pageNumber?`, `content Text`, `embedding vector(384/768)` (chỉ mục HNSW), `tsv tsvector` (chỉ mục GIN), `createdAt`.
- `source_figures`: `id`, `sourceId`, `figureKey`, `pageNumber?`, `caption`, `objectKey` (WebP trên MinIO), `width`, `height`.
- `course_sources`: `courseId`, `sourceId`, `role` (`primary` | `reference`), `selectedSectionAnchors Json @default("[]")`.
- `lesson_citations`: `id`, `lessonId`, `sourceId`, `chunkId`, `pageNumber?`, `quote`, `verified Boolean`.

#### Hợp đồng API (`/api/v1`)
- `POST /api/v1/sources/upload` (`201`): kiểm tra định dạng & dung lượng (`<= 25 MB`), cấp presigned URL tải lên MinIO.
- `POST /api/v1/sources/:sourceId/ingest` (`202` + `Idempotency-Key`): đẩy job sang Redis cho `ai-service` trích xuất an toàn (`defusedxml`, chống zip-bomb), cắt chunk, tạo embedding + FTS và sinh `briefJson.sections`.
- `GET /api/v1/sources` (`200` phân trang) & `GET /api/v1/sources/:sourceId` (`200`): danh sách & chi tiết tài liệu của chính user (chặn truy cập chéo user).
- `GET /api/v1/sources/discover` (`200`): tìm tài liệu trong kho công cộng (`isPublic = true`).
- `GET /api/v1/library/figures/:sourceId/:figureId` (`200` image/webp): proxy hình minh họa từ MinIO có kiểm tra quyền sở hữu hoặc `isPublic`.
- Mở rộng `POST /api/v1/courses` & `GEN-01`: cho phép truyền optional `sourceId` và `selectedSectionAnchors: string[]` để Proposal và Lesson Generator bám sát đúng chương/mục đã tick.
- **Hybrid Retrieval & Citation Validator:** kết hợp `pgvector` HNSW + PostgreSQL FTS theo RRF (hỗ trợ cầu nối truy vấn Việt ↔ Anh); mọi trích dẫn gắn vào bài học bắt buộc qua kiểm định tất định tồn tại `chunkId` + thuộc đúng `sourceId` hợp lệ của khóa học.

---

### 2.6. Multimodal GenUI & 2-Phase Narrated Reel Engine

**Khoảng trống hiện tại:** `LessonBlocksView.tsx` mới hỗ trợ `sections` văn bản + `takeaway` + `terms`; chưa có khối code, đồ thị tương tác, hình minh họa từ tài liệu và chế độ xem bài dạng Reel có giọng đọc.

#### Mở rộng `lessonBlocksSchema` (`packages/shared/src/course.ts`, tương thích ngược)
Bổ sung các trường optional vào `lessonBlocksSchema`:
- `codeExamples?: Array<{ title: string; language: string; code: string; caption?: string }>`
- `plots?: Array<{ title: string; caption?: string; expression: string; xRange: [number, number]; params?: Array<{ name: string; min: number; max: number; defaultValue: number }> }>` — biểu thức toán học được phân tích bằng parser an toàn (tuyệt đối **không dùng `eval` / `new Function`**).
- `figures?: Array<{ sourceId: string; figureId: string; caption: string }>` — hiển thị qua `/api/v1/library/figures/:sourceId/:figureId`.
- `citations?: Array<{ sourceTitle: string; pageNumber?: number; quote: string }>`.

#### 2-Phase Narrated Reel Engine (Wave 5)
- Bảng Prisma: `lesson_reels` (`id`, `lessonId`, `courseId`, `contentVersion`, `language`, `status`, `durationMs`, `manifestJson`), `media_calls` (`id`, `lessonId`, `reelId`, `provider`, `voice`, `clipId`, `objectKey`, `contentType`, `byteSize`, `durationMs`, `status`), và cột `reelStatus`, `reelVersion` trên `lessons`.
- API:
  - `POST /api/v1/lessons/:lessonId/reel` (`202` + `Idempotency-Key`): biên dịch kịch bản 11 loại scene + tổng hợp audio TTS lưu MinIO.
  - `GET /api/v1/lessons/:lessonId/reel` (`200`): trả `manifestJson` kèm mốc thời gian từng từ cho phụ đề karaoke.
  - `GET /api/v1/lessons/:lessonId/reel/audio/:clipId` (`200`, `audio/wav`/`audio/mpeg`, hỗ trợ HTTP `Range`): phát âm thanh đã kiểm quyền sở hữu.

---

### 2.7. Gamification thật, Thông báo thật & Ngoại tuyến (Offline PWA)

**Khoảng trống hiện tại:** Biểu đồ 7 ngày trên Home, chỉ số Streak/XP/Milestones trên Profile, Bảng xếp hạng (`/league`) và Hộp thư Thông báo trên `AppFrame`/`Overlays` vẫn dùng `demo.json`.

#### Thay đổi Prisma
- `user_stats`: `userId` (PK), `totalXp Int @default(0)`, `streakDays Int @default(0)`, `lastActiveDate Date?`, `updatedAt`.
- `user_milestones`: `id`, `userId`, `milestoneCode`, `earnedAt`, unique `(userId, milestoneCode)`.
- `notifications`: `id`, `userId`, `kind` (`review_due` | `course_ready` | `milestone`), `title`, `body`, `actionUrl`, `readAt DateTime?`, `createdAt`.

#### Hợp đồng API (`/api/v1`)
- `PATCH /api/v1/auth/me` (`200`): cập nhật `displayName` thật vào PostgreSQL.
- `GET /api/v1/me/stats` (`200`): trả `streakDays`, `totalXp`, `accuracyPercent`, `weekActivity` (7 ngày gần nhất từ `LearningEvent`), `milestones`.
- `GET /api/v1/notifications` (`200` phân trang) & `POST /api/v1/notifications/read-all` (`204`): thay thế hoàn toàn thông báo mẫu trong `AppFrame.tsx` và `Overlays.tsx`.
- **Offline PWA (Wave 5):** Service Worker + IndexedDB cache bài học đã mở (`Lesson.blocks` + `Reel` manifest/audio) cho phép đọc lại khi mất mạng và đồng bộ lượt nộp Quiz kèm `Idempotency-Key` khi có mạng trở lại.

---

### 2.8. Bảo mật, Độ tin cậy & Đánh giá chất lượng

Mọi phân hệ mới phải tuân thủ các cổng kiểm soát sau trước khi merge vào `main`:
1. **Cô lập quyền sở hữu:** Kiểm thử ma trận User A / User B cho mọi endpoint mới (`sources`, `figures`, `reels`, `memories`, `reviews`, `notifications`, `tutor/stream`). Truy cập chéo user trả `404` chuẩn theo hợp đồng.
2. **An toàn dữ liệu & chống tấn công:**
   - Không lộ `answerKey`, `answerPayload`, `passwordHash`, refresh token hay provider API key trong response và log.
   - Chặn SSRF nếu hỗ trợ nạp URL, chặn zip-bomb & XML External Entity (`defusedxml`) khi đọc `.docx`/`.epub`.
   - Chặn prompt injection ở tầng chấm câu `short` và tầng Tutor.
   - Xác thực HMAC-SHA256 + kiểm tra chênh lệch thời gian (`<= 60s`) cho mọi gọi nội bộ từ `backend/` sang `ai-service/`.
3. **Idempotency & Rate Limiting:** Mọi thao tác ghi có retry (`QUIZ-02`, `GEN-01`, `TUTOR-03`, `reviews/submit`, `sources/ingest`, `lessons/reel`) đều dùng bảng `idempotency_keys` chung (replay trả nguyên trạng `statusCode + responseBody`; khác `requestHash` trả `409 IDEMPOTENCY_CONFLICT`).
4. **Kiểm thử tự động & Đánh giá học thuật:**
   - Shared contract tests (`npm test -w @sopiskill/shared`) cho mọi schema mới.
   - Backend unit + Supertest integration + security route matrix.
   - Bộ đánh giá offline `0đ`: ablation Adaptive ITS (`M0..M4`) và benchmark chấm tự luận song ngữ (`G0..G3`).
   - Frontend lint (`eslint .`), build (`tsc -b && vite build`), Vitest client tests và Playwright E2E (kèm kiểm tra khả năng truy cập cơ bản).

---

## 3. Kế hoạch triển khai tổng thể theo 5 đợt (Wave 1 → Wave 5)

| Đợt | Trọng tâm chính | Hạ tầng thêm | Tiêu chí nghiệm thu (Definition of Done) |
| --- | --- | --- | --- |
| **Wave 1 (Tuần 9)** | Lưu bền `GenerationJob.proposal` + `Lesson-1-First` thật; **2-Try Graduated Hint**; `PATCH /auth/me` + `GET /me/stats` + `Notifications` thật (dọn `demo.json` ở Home/Profile/Bell); block `code` & đồ thị zero-`eval` | Không | E2E tạo khóa duyệt Proposal → học ngay Bài 1 → Quiz sai lần 1 ẩn đáp án, sai lần 2 mở đáp án → Home/Profile hiển thị stats thật; 100% test W1–W8 vẫn PASS. |
| **Wave 2 (Tuần 10)** | Thuật toán **Bayesian Beta-Binomial (`y_eff`) + FSRS-6 DSR**; `review_cards`, `learner_mistakes`, `GET /me/knowledge-map`, `GET /reviews/due`, `POST /reviews/:id/submit`; nút "Hỏi Sopi về câu này" (`questionVersionId`) | Không | Script ablation offline chứng minh giảm Brier Score & lỗi đoán mò so với `rule_based`; `/review` chấm Active Recall thật và cập nhật FSRS-6; OLM hiển thị trên UI. |
| **Wave 3 (Tuần 11)** | **Redis + MinIO + `ai-service` (Python HMAC)**; Tutor **SSE Streaming + `/stop` + Learner Memory**; **Upload tài liệu đa định dạng + `sourceBrief` chọn chương/mục + Verified Hybrid RAG (`pgvector` + FTS)** | `pgvector`, Redis 7, MinIO S3, `ai-service` | Upload `.pdf`/`.docx`/`.md` → tick chọn mục → tạo khóa có trích dẫn & hình minh họa xác thực; kiểm thử cô lập User A/B & citation validator PASS; Tutor stream mượt + dừng tức thì; gỡ toàn bộ `demo.json` ở `/sources`. |
| **Wave 4 (Tuần 12)** | **Dual-Process System-1 (GGUF CPU) + System-2 Cascade** cho câu `short` và tiền phân loại Socratic `< 400ms`; **Interview chẩn đoán đầu vào** trước Proposal | Model GGUF trong `ai-service` | Bộ 60 ca song ngữ VI/EN đạt Macro-F1 `>= 0.95`, chặn 100% prompt injection, tỷ lệ leo thang LLM `<= 15%`; luồng Interview → Proposal → Lesson-1-First chạy thông suốt trên trình duyệt thật. |
| **Wave 5 (Mở rộng)** | **2-Phase Narrated Reel Engine** (11 scene + TTS karaoke trên MinIO); **Offline PWA** (IndexedDB + Service Worker); biểu diễn/đóng gói triển khai production | TTS provider (mock/local/cloud) | Phát Reel mượt đồng bộ phụ đề karaoke, hỗ trợ HTTP Range audio; đọc lại bài đã tải khi offline và tự đồng bộ nộp Quiz khi có mạng. |

---

## 4. Phân công khởi động ngay cho Wave 1 (Tuần 9 — Nhóm 3 người)

- **Thành viên 1 (Schema, Contracts & Security):**
  - Viết migration nullable: `GenerationJob.proposal`/`phase`/`readyLessonCount`, cột telemetry trên `QuizAttempt` (`durationMs`, `attemptNumber`, `solutionRevealed`), và bảng `user_stats`, `user_milestones`, `notifications`.
  - Mở rộng `@sopiskill/shared` (`quiz.ts`, `auth.ts`, `course.ts`, `learning.ts`) với toàn bộ trường mới ở dạng tương thích ngược + contract tests + kiểm thử ownership ma trận A/B.
- **Thành viên 2 (Backend Core):**
  - Tách 2 pha `GEN-01` (Proposal) → `GEN-03` (Lesson-1-First cuốn chiếu) trong `generation.service.ts`.
  - Cài **2-Try Graduated Hint** trong `quiz-attempt.service.ts` (giữ mặc định tương thích client cũ khi không gửi `hintMode: "two_try"`).
  - Cài `PATCH /api/v1/auth/me`, `GET /api/v1/me/stats`, `GET /api/v1/notifications`, `POST /api/v1/notifications/read-all` + Supertest suite.
- **Thành viên 3 (Frontend UX & E2E):**
  - Cập nhật `LessonQuizSection.tsx` hỗ trợ 2-Try Hint (lần 1 gợi ý, lần 2 mở đáp án) và nút "Hỏi Sopi về câu này".
  - Nâng cấp `LessonBlocksView.tsx` render block `codeExamples` và đồ thị hàm số an toàn (`FunctionPlotSvg` zero-`eval`).
  - Nối `PATCH /auth/me` ở `/settings`, thay `demo.json` ở Home (`WeekChart`), Profile (`stats`/`milestones`) và Notification Bell bằng API thật; chạy Playwright E2E + lint/build.
