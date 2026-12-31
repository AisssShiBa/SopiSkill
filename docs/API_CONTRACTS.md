# SopiSkill – API Contracts v1.0

| Thuộc tính | Giá trị |
|---|---|
| Phiên bản tài liệu | **1.0.0 – đề xuất phê duyệt** |
| Trạng thái | **MVP IMPLEMENTED** (Auth/Course/Lesson/Quiz/Learner State); Generation; Tutor chỉ có hợp đồng/schema trong W7, chưa có route |
| Ngày | 21/11/2026 |
| Người quản lý | Project Leader / Technical Lead |
| Phạm vi | MVP 4 tuần: Auth, Course, Lesson, Quiz, KC Graph, Learning State, Adaptive Policy; AI Generation qua worker |
| Tài liệu gốc | `docs/DATA_CONTRACTS.md`, `docs/ERD.md`, `docs/ARCHITECTURE.md` |
| Stack | React + Vite + Axios; Express + TypeScript; PostgreSQL + Prisma; BullMQ + Redis; npm workspaces |

> **Mục đích:** Đây là **hợp đồng thiết kế**, không phải source code API. Frontend có thể dùng JSON ví dụ để dựng UI/mock; Backend dựa vào đây để triển khai; AI/Algorithms dựa vào đây để biết đầu vào/đầu ra. Không cài package hay tạo Prisma migrations từ tài liệu này.
>
> **Quy tắc phạm vi:** 13 thực thể trong `ERD.md` là lõi. `RefreshSession`, metadata AI Generation Job và Tutor Conversation **chưa nằm trong 13 thực thể**, phải bổ sung thiết kế dữ liệu tương ứng trước khi code các luồng đó.

---

## 1. Quy ước chung

### 1.1. API base và dữ liệu

- Base path: **`/api/v1`**.
- JSON fields: `camelCase`; tên kiểu TypeScript: `PascalCase`.
- ID thực thể: **UUID v4**; ví dụ `550e8400-e29b-41d4-a716-446655440000`.
- Timestamp: chuỗi **ISO 8601 UTC**, ví dụ `2026-11-21T08:30:00.000Z`.
- Client **không được gửi `userId` để tự xác định danh tính** trên các endpoint yêu cầu đăng nhập. Backend lấy user từ Access Token.
- Mọi dữ liệu người dùng, tham số URL, JSON từ LLM được validate server-side.
- Nội dung ví dụ (`title`, ID, skill, câu hỏi, v.v.) là **dữ liệu giả lập cho thiết kế**, không phải dữ liệu đang tồn tại trong PostgreSQL.

### 1.2. Headers và Authentication

| Header/cookie | Dùng khi nào | Quy định |
|---|---|---|
| `Authorization: Bearer <accessToken>` | Endpoint bảo vệ | JWT access token sống ngắn, phía React giữ trong memory |
| `Content-Type: application/json` | Request có JSON body | Trừ upload/stream |
| `Idempotency-Key: <uuid-v4>` | Submit Quiz, gửi tác vụ AI | Một khóa cho **một thao tác logic**; retry giữ nguyên khóa |
| HttpOnly Refresh Cookie | `POST /auth/refresh`, `/auth/logout` | Browser gửi cookie; token không đọc qua JS |
| `X-Request-ID` | Tùy chọn khi gửi | Backend tạo/chuẩn hóa request ID để đối chiếu log |

**Scope idempotency chung (đề xuất chờ Hữu/Đạt duyệt):**

| scope | Nguồn request | Mục đích |
|---|---|---|
| `quiz_submit` | QUIZ-02 | Cùng user/key/payload replay |
| `generation_create` | GEN-01 | Cùng user/key/payload replay Job Proposal |
| `tutor_message` | TUTOR-03 | Cùng session/key/payload replay cặp tin nhắn |
| `review-submit` | W10 REVIEW-SUBMIT | Cùng user/key/payload replay kết quả ôn tập; scope của W10 chờ Đạt duyệt |

Bảng `idempotency_keys` không có API công khai. `requestHash` là SHA-256 hex cua JSON chuan hoa request; service sau nay so sanh va tra `409 IDEMPOTENCY_CONFLICT` neu cung user/scope/key ma hash khac. TTL mac dinh 24 gio; responseBody tối đa 64 KB là giới hạn đề xuất, service kiểm sau. Các cột idempotency riêng lẻ hiện có cùng tồn tại và di chuyển dần thuộc W8-BE-MULTI-GEN.

**Auth policy được chọn:** `jsonwebtoken` + `bcryptjs`; Access Token trong memory; Refresh Token trong HttpOnly cookie. Session/rotation/revocation phải được thiết kế riêng trước khi triển khai Auth. Khi dùng cookie cần cấu hình `SameSite`, `Secure`, CORS, CSRF phù hợp môi trường thật; CORS không phải biện pháp chống CSRF.

### 1.3. Response thành công

**Tài nguyên đơn:**

```json
{
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "title": "Cấu trúc dữ liệu C++"
  }
}
```

**Danh sách có phân trang:**

```json
{
  "data": [],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 0,
    "totalPages": 0
  }
}
```

`page` mặc định **1**; `limit` mặc định **20**, tối đa **100**; sắp xếp mặc định mới nhất trước, phá hòa bằng ID. Không dùng pagination cho graph KC trừ khi có thay đổi contract riêng. `204 No Content` **không có JSON body**.

### 1.4. Response lỗi

```json
{
  "error": {
    "code": "COURSE_NOT_FOUND",
    "message": "Không tìm thấy khóa học",
    "details": null,
    "requestId": "550e8400-e29b-41d4-a716-446655440001"
  }
}
```

`error.code` là mã máy đọc được, ổn định; `message` để hiển thị; `details` đã lọc thông tin nhạy cảm; `requestId` phục vụ truy log. Không xuất stack trace, JWT, hash mật khẩu, SQL hoặc prompt nội bộ ra client.

| HTTP | Dùng cho |
|---|---|
| `200` | Đọc hoặc xử lý thành công |
| `201` | Tạo thực thể/lượt nộp thành công |
| `202` | Yêu cầu bất đồng bộ đã được nhận |
| `204` | Thành công, không trả nội dung |
| `400` | Dữ liệu/cú pháp request không hợp lệ |
| `401` | Chưa xác thực/access token sai/hết hạn |
| `403` | Không có quyền thao tác |
| `404` | Tài nguyên không tồn tại **hoặc** không được phép tiết lộ sự tồn tại |
| `409` | Request trùng không tương thích, xung đột trạng thái |
| `422` | Không đáp ứng ràng buộc nghiệp vụ |
| `429` | Rate limit |
| `500` | Lỗi server |
| `503` | Phụ thuộc thiết yếu không sẵn sàng |

**Validation:** API mô tả những field bắt buộc và chỉ nhận field công khai đã quy định. Không để JSON tùy ý quyết định cột DB, course owner, `isCorrect`, `skillId` của evidence, v.v.

---

## 2. Danh mục endpoint theo mức ưu tiên

### 2.1. MVP bắt buộc

| ID | Method | Endpoint | Auth | Response | Mục đích |
|---|---|---|---|---|---|
| AUTH-01 | POST | `/auth/register` | Không | 201 | Đăng ký; có test đăng ký/validation |
| AUTH-02 | POST | `/auth/login` | Không | 200 + cookie | Đăng nhập; có test login/cookie |
| AUTH-03 | POST | `/auth/refresh` | Cookie | 200 + cookie | Refresh/rotate; có test reuse/CSRF/origin |
| AUTH-04 | POST | `/auth/logout` | Cookie | 204 | Thu hồi refresh; có test logout |
| AUTH-05 | GET | `/auth/me` | Bearer | 200 | Người dùng hiện tại; có test bearer/me |
| COURSE-01 | POST | `/courses` | Bearer | 201 | Tạo draft; có test auth/owner/validation |
| COURSE-02 | GET | `/courses` | Bearer | 200 | Liệt kê của mình; có test auth/pagination |
| COURSE-03 | GET | `/courses/:courseId` | Bearer | 200 | Chi tiết; có test auth/ID/ownership |
| COURSE-04 | GET | `/courses/:courseId/lessons` | Bearer | 200 | Danh sách lesson; có test riêng |
| COURSE-05 | GET | `/lessons/:lessonId` | Bearer | 200 | Nội dung lesson; có test riêng |
| KC-01 | GET | `/courses/:courseId/skills` | Bearer | 200 | Graph KC; có test route/mapping |
| QUIZ-01 | GET | `/lessons/:lessonId/questions` | Bearer | 200 | Câu hỏi công khai; có test riêng |
| QUIZ-02 | POST | `/questions/:questionId/attempts` | Bearer + Idempotency-Key | 201 (hoặc 200 khi retry) | Nộp/chấm; có test riêng |
| LEARN-01 | GET | `/courses/:courseId/learner-state` | Bearer | 200 | Trạng thái KC; có test riêng |
| ADAPT-01 | GET | `/courses/:courseId/next-action` | Bearer | 200 | Gợi ý gần nhất; có test riêng |

### 2.2. Khi triển khai Course Generation (cần thiết kế Job metadata trước)

| ID | Method | Endpoint | Auth | Response | Mục đích |
|---|---|---|---|---|---|
| GEN-01 | POST | `/courses/:courseId/generations` | Bearer + Idempotency-Key | 202 | Yêu cầu sinh nội dung qua BullMQ |
| GEN-02 | GET | `/jobs/:jobId` | Bearer | 200 | Đọc trạng thái job |
| GEN-03 | POST | `/courses/:courseId/approve` | Bearer | 200 | Phê duyệt học liệu + mapping sau validator |

### 2.3. Hoãn đến khi thiết kế bổ sung

- AI Tutor route và LLM adapter thật thuộc W7-TUTOR-LLM; Hợp đồng TUTOR-01..03 được đề xuất ở mục Tutor bên dưới và đang chờ Hữu/Đạt duyệt.
- Verified PDF RAG: chỉ sau Adaptive Core; cần nguồn tài liệu, phiên bản, chunk, citation, quyền truy cập riêng.
- BKT/PFA: chạy offline/shadow, **không** tự xuất API tính mastery production trước khi có đánh giá.

---

## 2.4. Tutor Contracts – đề xuất TUTOR-01..03

> W7-TUTOR-SCHEMA chỉ chốt hợp đồng và Prisma/Shared, chưa cài route Tutor hoặc gọi LLM thật. Hợp đồng này cần Hữu và Đạt duyệt trong PR.

### TUTOR-01: `POST /api/v1/courses/:courseId/tutor-sessions`

**Auth:** Bearer. **Body strict:** `{ "lessonId"?: "<uuid-v4>" }`. Thành công:

- `201` khi tạo phiên mới.
- `200` khi trả phiên mở gần nhất của chính user cho khóa đó.
- Chỉ chủ khóa được truy cập. Khóa của người khác trả `404 COURSE_NOT_FOUND`.
- `lessonId` nếu có phải thuộc course.

Response: `{ "data": { "id", "courseId", "title": null, "createdAt", "updatedAt" } }`.

### TUTOR-02: `GET /api/v1/tutor-sessions/:sessionId`

**Auth:** Bearer. Trả phiên và lịch sử tin nhắn theo thời gian, giới hạn cứng tối đa 100 message trong response MVP.

Chỉ chủ phiên được truy cập. Người khác trả `404 TUTOR_SESSION_NOT_FOUND`.

### TUTOR-03: `POST /api/v1/tutor-sessions/:sessionId/messages`

**Auth:** Bearer. **Header bắt buộc:** `Idempotency-Key: <uuid-v4>`.
**Body strict:** `{ "content": "1..2000 ký tự sau trim", "lessonId"?: "<uuid-v4>", "questionVersionId"?: "<uuid-v4>" }`.

Thành công trả `{ "data": { "userMessage": ..., "assistantMessage": ... } }` với role `user|assistant`, kind `chat|hint`, content và createdAt.

- Replay cùng key và cùng content: trả kết quả cũ, không nhân đôi tin nhắn.
- Cùng key với content khác: `409 IDEMPOTENCY_CONFLICT`.
- Thiếu/sai Idempotency-Key: `400 INVALID_INPUT`.
- Field thừa hoặc content 2001 ký tự: `400 INVALID_INPUT`.
- Key của A không dùng cho phiên của B.
- Schema lưu `idempotencyKey UUID?` và unique `(sessionId, idempotencyKey)` để replay trong tung phien.
- Schema lưu `requestHash VARCHAR(128)?`; route TUTOR-LLM tinh `requestHash` tu bam chuan hoa `{ content, lessonId, questionVersionId }`, khong tin gia tri gui len.
- Schema lưu `replyMessageId UUID? UNIQUE`; route dung cột này để truy van va replay tra lai dung cap `{ userMessage, assistantMessage }`, day du ca khi hai request gui song song.

**Chính sách hint-first:** DTO/public response không có `answerKey`, `correctOptionId`, `isCorrect` hoặc `explanation` của QuestionVersion ở bất kỳ vị trí nào. `hintsUsed` do server tính từ `TutorHintEvent`, không nhận từ client.

**Ví dụ displayName/blocks/progress:**

```json
{ "displayName": "Nguyen" }
```

`displayName: null` hoặc thiếu thì client/backend fallback phần trước `@` của email. Khi chuỗi non-null: 1–80 ký tự.

```json
{
  "blocks": {
    "sections": [{ "heading": "Node", "body": "Nội dung bài." }],
    "takeaway": "Ghi nhớ cấu trúc Node.",
    "terms": [{ "term": "next", "definition": "Con trỏ tới Node kế tiếp." }]
  },
  "progress": { "completed": 1, "total": 3, "percent": 33 },
  "resumeLessonId": "550e8400-e29b-41d4-a716-446655440201"
}
```

`lessonBlocksSchema` strict: tối đa 20 section, heading 1–200 ký tự, body 1–5000 ký tự, takeaway 1–2000 ký tự, tối đa 100 term, term 1–200 ký tự và definition 1–2000 ký tự.

| Test | Kết quả hiện tại |
|---|---|
| `T-TUTOR-SCHEMA-*` shared strict/compatibility | Có test thật trong shared contracts |
| `T-TUTOR-OWNERSHIP-*` route | NOT_RUN khi chưa có route; fixture/test todo trong `backend/tests/tutor-ownership.test.ts` |

---

## 3. Wave 3 – Sources, Learner Memory và Tutor SSE

### 3.1. Mã lỗi Wave 3

| HTTP | Mã lỗi | Dùng cho |
|---|---|---|
| 400 | `INVALID_INPUT` | UUID/query/header/body hoặc PATCH memory không hợp lệ |
| 401 | `UNAUTHORIZED` | Thiếu hoặc sai access token |
| 404 | `SOURCE_NOT_FOUND` | Source không tồn tại hoặc tài nguyên thuộc người dùng khác |
| 404 | `MEMORY_NOT_FOUND` | Memory không tồn tại hoặc không thuộc người dùng |
| 404 | `FIGURE_NOT_FOUND` | Hình không tồn tại hoặc không được phép truy cập |
| 404 | `TUTOR_SESSION_NOT_FOUND` | Phiên Tutor không tồn tại hoặc không thuộc người dùng |
| 409 | `IDEMPOTENCY_CONFLICT` | Cùng key nhưng payload khác hoặc scope/key chéo |
| 413 | `PAYLOAD_TOO_LARGE` | Nguồn tải lên vượt 25 MB |
| 415 | `UNSUPPORTED_SOURCE_TYPE` | Định dạng nguồn không thuộc pdf/docx/epub/md/txt |

### 3.2. Sources

| Method | Endpoint | Trạng thái | Hợp đồng |
|---|---|---|---|
| POST | `/sources/upload` | 201 | `sourceUploadRequestSchema`; tối đa 25 MB; trả presigned URL |
| POST | `/sources/:sourceId/ingest` | 202 | Bắt buộc `Idempotency-Key`; scope `source-ingest` |
| GET | `/sources?page=1&limit=20` | 200 | Chỉ source của người dùng và source công khai được phép hiển thị |
| GET | `/sources/:sourceId` | 200 | `404 SOURCE_NOT_FOUND` kể cả source của người khác |
| GET | `/sources/discover` | 200 | Chỉ source công khai |
| GET | `/library/figures/:sourceId/:figureId` | 200 image/webp | Proxy MinIO sau kiểm tra owner hoặc `isPublic` |

`sourceItemSchema` strict không chứa `objectKey` và `sha256`. Hai trường này chỉ được phép xuất hiện trong `sourceUploadResponseSchema` (`objectKey?`), riêng `sha256` không nằm trong bất kỳ response công khai nào. `ownerId` và `sourceId` không được client tự gán khi upload.

### 3.3. Learner Memory

| Method | Endpoint | Trạng thái |
|---|---|---|
| GET | `/me/memories` | 200 danh sách của chính user |
| PATCH | `/me/memories/:id` | 200; body strict, ít nhất một trong `enabled`, `userLocked`, `content` |
| DELETE | `/me/memories/:id` | 204 |

`PATCH` chỉ nhận `enabled`, `userLocked`, `content`; `content` 1–280 ký tự sau trim. Người dùng khác đọc/sửa/xóa nhận `404 MEMORY_NOT_FOUND`.

### 3.4. Tutor SSE

`POST /tutor-sessions/:sessionId/messages/stream` trả `text/event-stream`, yêu cầu `Idempotency-Key` và hỗ trợ `Last-Event-ID`. Mỗi frame có `id` tăng dần.

Union `tutorStreamEventSchema`:

- `meta`: kind chat/hint.
- `delta`: đoạn nội dung an toàn.
- `visual`: một `tutorVisualSchema` loại `plot|code|diagram`.
- `done`: chứa tin nhắn cuối đã lưu.
- `error`: chứa `code/message/details/requestId` theo `errorResponseSchema`.

Response SSE không được chứa `answerKey`, `correctOptionId`, `answerPayload`, `explanation`. `POST /tutor-sessions/:sessionId/stop` chỉ chủ phiên mới nhận `204`; người không sở hữu nhận `404 TUTOR_SESSION_NOT_FOUND`.

### 3.5. Hợp đồng HMAC nội bộ đề xuất (chờ Đạt duyệt)

Dãy ký chuẩn:

`HMAC-SHA256(secret, timestamp + "\n" + METHOD + "\n" + path + "\n" + sha256(body))`

Header bắt buộc:

- `X-Internal-Timestamp`: epoch milliseconds hoặc ISO timestamp đã thống nhất.
- `X-Internal-Signature`: hex HMAC-SHA256.

Máy chủ kiểm tra lệch thời gian tối đa 60 giây, từ chối replay trong cửa sổ timestamp và so sánh chữ ký bằng so sánh thời gian không đổi (constant-time). Đề xuất này chưa được triển khai trong Wave 3 schema.
| `T-TUTOR-HINT-*` | Test schema ngay; test payload LLM E2E NOT_RUN chờ route/adapter Tutor |
| `T-TUTOR-IDEMPOTENCY-*` route | NOT_RUN chờ route; schema shared test nội dung/strict đã chạy |

---

## 3. Auth Contracts – chi tiết

> Những endpoint này là **hợp đồng dự kiến**, chưa triển khai. `RefreshSession`/refresh token rotation cần bản thiết kế Auth DB riêng.

### AUTH-01: `POST /api/v1/auth/register`

**Auth:** Public. **HTTP success:** `201 Created`.

**Request:**

```json
{
  "email": "student@example.com",
  "password": "ExamplePassword123!"
}
```

- `email`: email, trim/normalize; không chứa khoảng trắng đầu/cuối.
- `password`: required, giới hạn độ dài byte hợp lý và kiểm tra chính sách mật khẩu; không ghi log.
- Backend dùng `bcryptjs` để băm mật khẩu; password không đưa vào DTO trả về.

**Response:**

```json
{
  "data": {
    "user": {
      "id": "550e8400-e29b-41d4-a716-446655440010",
      "email": "student@example.com",
      "createdAt": "2026-11-21T08:30:00.000Z"
    }
  }
}
```

**Errors:** `400 INVALID_INPUT`, `409 EMAIL_ALREADY_EXISTS`, `429 RATE_LIMITED`, `500 INTERNAL_ERROR`.

### AUTH-02: `POST /api/v1/auth/login`

**Auth:** Public. **HTTP success:** `200 OK`. Tạo phiên refresh, đặt HttpOnly cookie.

**Request:**

```json
{
  "email": "student@example.com",
  "password": "ExamplePassword123!"
}
```

**Response:**

```json
{
  "data": {
    "accessToken": "<jwt-access-token>",
    "tokenType": "Bearer",
    "expiresIn": 900,
    "user": {
      "id": "550e8400-e29b-41d4-a716-446655440010",
      "email": "student@example.com"
    }
  }
}
```

`expiresIn` tính bằng **giây**; Access Token chỉ lưu trong memory frontend. Refresh Token **chỉ** được phát qua cookie HttpOnly, không xuất trong JSON. **Errors:** `400 INVALID_INPUT`, `401 INVALID_CREDENTIALS`, `429 RATE_LIMITED`.

### AUTH-03: `POST /api/v1/auth/refresh`

**Auth:** Refresh Cookie + bảo vệ CSRF phù hợp. **HTTP success:** `200 OK` + cookie mới. **Request body:** không bắt buộc.

**Response:**

```json
{
  "data": {
    "accessToken": "<new-jwt-access-token>",
    "tokenType": "Bearer",
    "expiresIn": 900
  }
}
```

Rotation: thu hồi phiên cũ, lưu thông tin phiên mới; ngăn sử dụng lại refresh token theo chính sách Auth. **Errors:** `401 REFRESH_TOKEN_INVALID`, `401 REFRESH_TOKEN_EXPIRED`, `403 CSRF_VALIDATION_FAILED`.

### AUTH-04: `POST /api/v1/auth/logout`

**Auth:** Refresh Cookie (kèm bảo vệ CSRF). **HTTP success:** `204 No Content`; xóa cookie và thu hồi phiên nếu tồn tại. Không xuất response JSON. Nếu session đã mất nhưng request hợp lệ, trả `204` theo thiết kế idempotent.

### AUTH-05: `GET /api/v1/auth/me`

**Auth:** Bearer. **HTTP success:** `200 OK`.

```json
{
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440010",
    "email": "student@example.com",
    "createdAt": "2026-11-21T08:30:00.000Z"
  }
}
```

**Errors:** `401 UNAUTHORIZED`.

---

## 4. Course & Lesson Contracts

**Quyền truy cập MVP:** Course là **private**, mỗi Course do một User sở hữu. Backend kiểm tra `Course.ownerId` đối với mọi endpoint liên quan. Các `courseId`, `lessonId`, `questionId` trong URI đều là UUID. Để tránh lộ tài nguyên của người khác, các endpoint có thể trả `404` thay cho `403` theo chính sách đã duyệt.

### COURSE-01: `POST /api/v1/courses`

**Auth:** Bearer. **HTTP success:** `201 Created`. Tạo bản ghi Course **draft**, **chưa** tự gọi LLM.

**Request:**

```json
{
  "title": "Danh sách liên kết đơn trong C++",
  "description": "Mục tiêu: học Node, Traversal và Insertion"
}
```

**Response:**

```json
{
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440101",
    "title": "Danh sách liên kết đơn trong C++",
    "description": "Mục tiêu: học Node, Traversal và Insertion",
    "status": "draft",
    "createdAt": "2026-11-21T08:31:00.000Z"
  }
}
```

`ownerId` được lấy từ JWT, không nhận từ body. **Errors:** `400 INVALID_INPUT`, `401 UNAUTHORIZED`.

### COURSE-02: `GET /api/v1/courses?page=1&limit=20`

**Auth:** Bearer. **HTTP success:** `200 OK`. Chỉ trả Course thuộc người dùng hiện tại.

```json
{
  "data": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440101",
      "title": "Danh sách liên kết đơn trong C++",
      "status": "ready",
      "createdAt": "2026-11-21T08:31:00.000Z"
    }
  ],
  "meta": { "page": 1, "limit": 20, "total": 1, "totalPages": 1 }
}
```

**Errors:** `401 UNAUTHORIZED`, `400 INVALID_PAGINATION`.

### COURSE-03: `GET /api/v1/courses/:courseId`

**Auth:** Bearer. **HTTP success:** `200 OK`.

```json
{
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440101",
    "title": "Danh sách liên kết đơn trong C++",
    "description": "Mục tiêu: học Node, Traversal và Insertion",
    "status": "ready",
    "lessonCount": 3,
    "createdAt": "2026-11-21T08:31:00.000Z",
    "updatedAt": "2026-11-21T09:10:00.000Z"
  }
}
```

`description` trả `null` khi Course không có mô tả. Đây là giá trị hợp đồng công khai, không dùng chuỗi rỗng.

**Errors:** `401 UNAUTHORIZED`, `404 COURSE_NOT_FOUND`.

### COURSE-04: `GET /api/v1/courses/:courseId/lessons`

**Auth:** Bearer. **HTTP success:** `200 OK`. Sắp xếp theo `position` tăng dần.

```json
{
  "data": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440201",
      "courseId": "550e8400-e29b-41d4-a716-446655440101",
      "title": "Node và Pointer",
      "position": 1
    }
  ]
}
```

Không trả content đầy đủ ở endpoint danh sách. **Errors:** `404 COURSE_NOT_FOUND`.

### COURSE-05: `GET /api/v1/lessons/:lessonId`

**Auth:** Bearer. **HTTP success:** `200 OK`.

```json
{
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440201",
    "courseId": "550e8400-e29b-41d4-a716-446655440101",
    "title": "Node và Pointer",
    "position": 1,
    "content": "Trong danh sách liên kết, mỗi Node lưu dữ liệu và con trỏ tới Node kế tiếp."
  }
}
```

**Errors:** `404 LESSON_NOT_FOUND` (gồm cả trường hợp lesson thuộc course của người khác).

---

## 5. Knowledge Components (KC) Contract

### KC-01: `GET /api/v1/courses/:courseId/skills`

**Auth:** Bearer. **HTTP success:** `200 OK`.

Trả graph của **mapping hiện hành**, tức phiên bản có `versionNumber` lớn nhất trong số các mapping `approved` của Course. Chỉ trả cạnh tiên quyết thuộc phiên bản này. Một Course `ready` phải có bản approved tương ứng.

```json
{
  "data": {
    "courseId": "550e8400-e29b-41d4-a716-446655440101",
    "mappingVersionId": "550e8400-e29b-41d4-a716-446655440301",
    "mappingVersionNumber": 1,
    "skills": [
      {
        "id": "550e8400-e29b-41d4-a716-446655440401",
        "skillKey": "KC-LL-01",
        "name": "Node & Pointer"
      },
      {
        "id": "550e8400-e29b-41d4-a716-446655440402",
        "skillKey": "KC-LL-02",
        "name": "Traversal"
      }
    ],
    "prerequisites": [
      {
        "skillId": "550e8400-e29b-41d4-a716-446655440402",
        "prerequisiteSkillId": "550e8400-e29b-41d4-a716-446655440401"
      }
    ]
  }
}
```

**Quy tắc DAG:** `skillId` là kỹ năng cần học; `prerequisiteSkillId` là kỹ năng phải nắm trước. Không có self-loop, cross-course hoặc chu trình. Validator chạy trước khi duyệt mapping, không dựa vào việc frontend vẽ graph để kiểm tra.

**Errors:** `400 INVALID_INPUT`, `401 UNAUTHORIZED`, `404 COURSE_NOT_FOUND` (gồm Course của người khác), `409 MAPPING_NOT_APPROVED`.

---

## 6. Quiz & Learning Evidence Contracts

### W8: Hop dong QUIZ-01/02 da dang

`Question.type` mo rong thanh `single_choice | blank | short | match`.

- `blank`: public `promptPayload { template, blankCount }`; request `{ answer: { type:"blank", values:string[] } }`; toi da 10 gia tri.
- `short`: public `promptPayload { maxLength }`; request `{ answer:{ type:"short", text:string } }`; text toi da 500 ky tu.
- `match`: public `promptPayload { left:[{id,text}], right:[{id,text}] }`; request `{ answer:{ type:"match", pairs:[{leftId,rightId}] } }`; 2-10 cap.

Public DTO khong bao gio co `answerKey`, `answerPayload`, `correctOptionId`, `isCorrect`, `explanation`. `correctOptionId` van bat buoc cho ket qua single_choice; doi voi loai moi de xuat de `correctOptionId` nullable va `correctAnswer` optional theo tung loai sau khi cham. Single_choice request/response cu duoc giu nguyen.

### QUIZ-01: `GET /api/v1/lessons/:lessonId/questions`

**Auth:** Bearer. **HTTP success:** `200 OK`.

Chỉ trả câu hỏi `active` thuộc Lesson được yêu cầu. Dùng `QuestionSkill` của **cùng mapping hiện hành với KC-01** để chọn phiên bản được phép làm. Mỗi `Question` có tối đa một `QuestionVersion` trong một mapping đã duyệt. API loại `answerKey`, `isCorrect`, đáp án đúng và giải thích sau chấm. Lesson hợp lệ chưa có câu hỏi phù hợp trả `200 { "data": [] }`.

```json
{
  "data": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440501",
      "questionVersionId": "550e8400-e29b-41d4-a716-446655440502",
      "versionNumber": 1,
      "type": "single_choice",
      "prompt": "Một Node của danh sách liên kết đơn thường chứa gì?",
      "options": [
        { "id": "option-a", "text": "Dữ liệu và con trỏ next" },
        { "id": "option-b", "text": "Chỉ số thứ tự" }
      ]
    }
  ]
}
```

`id` là `Question.id` (định danh logic), còn `questionVersionId` là bản nội dung cụ thể. **Không expose** bất kỳ khóa đáp án nào trong endpoint này. `type=single_choice` là loại câu hỏi MVP; phải bổ sung enum khi mở rộng.

**Errors:** `400 INVALID_INPUT`, `401 UNAUTHORIZED`, `404 LESSON_NOT_FOUND` (gồm Lesson thuộc Course của người khác), `409 COURSE_NOT_READY`, `409 MAPPING_NOT_APPROVED` (Course `ready` thiếu mapping đã duyệt).

### QUIZ-02: `POST /api/v1/questions/:questionId/attempts`

**Auth:** Bearer. **Headers:** `Idempotency-Key: <UUID-v4>` và `Content-Type: application/json`.

**Request:**

```json
{
  "questionVersionId": "550e8400-e29b-41d4-a716-446655440502",
  "selectedOptionId": "option-b"
}
```

- `questionId` từ path và `questionVersionId` từ body **phải cùng một câu hỏi**.
- `selectedOptionId` phải nằm trong `QuestionVersion.options`.
- Không nhận `userId`, `isCorrect`, `hintsUsed`, `skillId`, `mappingVersionId` từ client.
- Backend xác định **approved Mapping Version thực sự dùng**, KC chính và `hintsUsed` từ lịch sử server; chấm bằng `answerKey` nội bộ.
- Một QuizAttempt = một lần nộp **một câu hỏi** trong MVP.
- `QuizAttempt`, `LearningEvent` và cập nhật trạng thái liên quan phải đảm bảo toàn vẹn bằng transaction/idempotency. Nếu tính PolicyDecision bất đồng bộ thì thiết kế retry và trạng thái nhất quán riêng.

**Response khi lần đầu nộp thành công (`201 Created`):**

```json
{
  "data": {
    "attemptId": "550e8400-e29b-41d4-a716-446655440601",
    "questionId": "550e8400-e29b-41d4-a716-446655440501",
    "questionVersionId": "550e8400-e29b-41d4-a716-446655440502",
    "isCorrect": false,
    "correctOptionId": "option-a",
    "explanation": "Mỗi Node lưu dữ liệu và con trỏ next.",
    "feedback": "Hãy xem lại cấu trúc Node.",
    "skill": {
      "id": "550e8400-e29b-41d4-a716-446655440401",
      "skillKey": "KC-LL-01",
      "name": "Node & Pointer"
    },
    "masteryStatus": "insufficient_data",
    "submittedAt": "2026-11-21T09:20:00.000Z"
  }
}
```

**Idempotency behavior:**

- Key chưa có: xử lý, trả `201`.
- Cùng user + key + **cùng payload**: không tạo thêm attempt/event; trả lại kết quả với `200`.
- Cùng user + key nhưng **payload khác**: trả `409 IDEMPOTENCY_CONFLICT`.
- Chuyển tiếp retry qua Redis/BullMQ không được tạo thêm bằng chứng học tập.

**Errors:** `400 INVALID_INPUT`, `401 UNAUTHORIZED`, `404 QUESTION_NOT_FOUND`, `409 COURSE_NOT_READY`, `409 MAPPING_NOT_APPROVED`, `409 IDEMPOTENCY_CONFLICT`, `409 QUESTION_VERSION_OUTDATED`, `422 OPTION_NOT_IN_QUESTION`.

Khi nộp mới, backend dùng cùng quy tắc chọn mapping hiện hành với QUIZ-01. Nếu `QuestionVersion` thuộc đúng câu hỏi nhưng đã rời mapping hiện hành, backend trả `409 QUESTION_VERSION_OUTDATED` để client tải lại đề. Nếu bản nội dung vẫn được dùng trong mapping hiện hành, ghi đúng mapping đã chọn khi chấm. Thử lại một lượt đã lưu vẫn đọc kết quả của lượt đó sau khi mapping thay đổi.

QUIZ-02 giữ `masteryStatus: "insufficient_data"` trong phản hồi lượt nộp để giữ kết quả replay của hợp đồng hiện tại. Mức thành thạo đang có được đọc qua LEARN-01. Backend ghi `hintsUsed: 0` khi luồng hint theo lượt nộp chưa được triển khai.

Sau khi chấm, response cũng có `correctOptionId` và `explanation: string | null`, lấy trực tiếp từ `QuestionVersion.answerKey` và `QuestionVersion.explanation`. Hai trường này không xuất hiện trong QUIZ-01.

---

## 7. Learner State & Adaptive Policy Contracts

### LEARN-01: `GET /api/v1/courses/:courseId/learner-state`

**Auth:** Bearer. **HTTP success:** `200 OK`. Dữ liệu tính theo `User` hiện tại và chỉ các Skill trong Course của người đó.

```json
{
  "data": {
    "courseId": "550e8400-e29b-41d4-a716-446655440101",
    "modelType": "rule_based",
    "modelVersion": "rule-v1",
    "skills": [
      {
        "skillId": "550e8400-e29b-41d4-a716-446655440401",
        "skillKey": "KC-LL-01",
        "name": "Node & Pointer",
        "status": "proficient",
        "updatedAt": "2026-11-21T09:30:00.000Z"
      },
      {
        "skillId": "550e8400-e29b-41d4-a716-446655440402",
        "skillKey": "KC-LL-02",
        "name": "Traversal",
        "status": "needs_review",
        "updatedAt": "2026-11-21T09:30:00.000Z"
      }
    ]
  }
}
```

**Quy tắc `rule-v1`:** Dùng tối đa 5 LearningEvent gần nhất của cùng người học và kỹ năng. Xếp theo thời điểm sự kiện giảm dần và dùng ID sự kiện để phá hòa. Áp dụng quy tắc theo thứ tự trong bảng.

| Điều kiện | Trạng thái |
| --- | --- |
| Dưới 3 sự kiện | `insufficient_data` |
| Hai lượt gần nhất đều sai | `needs_review` |
| Tỷ lệ đúng ít nhất 80% trong cửa sổ | `proficient` |
| Các trường hợp còn lại | `learning` |

Lần nộp mới cập nhật `LearnerSkillState` cùng giao dịch với `QuizAttempt` và `LearningEvent`. Gửi lại lượt đã lưu chỉ đọc kết quả cũ. GET chỉ đọc. Với dữ liệu cũ chưa có trạng thái của model hiện hành, GET tính từ sự kiện sẵn có và dùng thời điểm sự kiện gần nhất cho `updatedAt`. Với kỹ năng chưa có sự kiện, GET trả `insufficient_data` và dùng thời điểm tạo Course làm mốc thời gian ổn định.

**Không đưa xác suất mastery dưới danh nghĩa BKT** khi sản phẩm chưa dùng BKT production. **Errors:** `404 COURSE_NOT_FOUND`.

### ADAPT-01: `GET /api/v1/courses/:courseId/next-action`

**Auth:** Bearer. **HTTP success:** `200 OK`.

GET chỉ đọc `PolicyDecision` mới nhất của người gọi trong khóa họ sở hữu, hoặc trả `data: null`. Backend ghi quyết định `adaptive-memory-v1` trong giao dịch Quiz sau khi tính mastery theo `rule-v1` và sau khi cập nhật thẻ trong giao dịch Review nếu có mapping đã duyệt. Review giữ nguyên mastery. Gửi lại cùng khóa và nội dung không tạo thêm quyết định. Thời gian trôi làm thay đổi danh sách `reviews/due`, còn gợi ý đã lưu giữ nguyên cho tới sự kiện tiếp theo.

Chỉ xét kỹ năng có toàn bộ tiên quyết trực tiếp và gián tiếp đã `proficient`. Thẻ đến hạn phải thuộc người học và gắn với kỹ năng chính qua phiên bản câu hỏi hiện hành trong mapping đã duyệt. Trong nhóm ưu tiên cao nhất, chọn xác suất nhớ FSRS thấp nhất, sau đó hạn sớm nhất rồi `skillKey` tăng dần. Nếu thiếu xác suất của bất kỳ thẻ nào trong nhóm, bỏ tiêu chí xác suất cho cả nhóm. Khi không có thẻ phù hợp, dùng thứ tự của `adaptive-v1` từ `RECENT_ERRORS` trở xuống và phân định bằng `skillKey` tăng dần.

| Điều kiện | Hành động | `reasonCode` |
| --- | --- | --- |
| Thẻ đến hạn có lỗi mở | `review_skill` | `OPEN_MISTAKE_DUE` |
| Thẻ đến hạn khác | `review_skill` | `REVIEW_DUE` |
| Kỹ năng cần ôn | `review_skill` | `RECENT_ERRORS` |
| Kỹ năng đang học | `practice_skill` | `WEAK_SKILL_PREREQUISITES_MET` |
| Kỹ năng chưa đủ dữ liệu có các kỹ năng tiên quyết đã thành thạo | `next_lesson` | `PREREQUISITES_MASTERED` |
| Kỹ năng nền chưa đủ dữ liệu | `mini_pretest` | `SKILL_EVIDENCE_NEEDED` |
| Toàn bộ kỹ năng trong Course đã thành thạo | `continue_learning` | `ALL_SKILLS_PROFICIENT` |

```json
{
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440701",
    "courseId": "550e8400-e29b-41d4-a716-446655440101",
    "action": "practice_skill",
    "targetSkillId": "550e8400-e29b-41d4-a716-446655440402",
    "reasonCode": "WEAK_SKILL_PREREQUISITES_MET",
    "message": "Nên luyện lại kỹ năng Traversal trước khi sang bài tiếp theo.",
    "policyVersion": "adaptive-memory-v1",
    "createdAt": "2026-11-21T09:31:00.000Z"
  }
}
```

Trường `message` là bản diễn giải hiển thị, **không thay thế `reasonCode`**. `targetSkillId` có thể `null` cho hành động không có mục tiêu KC cụ thể. Giá trị `PolicyAction`: `review_skill`, `practice_skill`, `next_lesson`, `mini_pretest`, `continue_learning`.

**Không có gợi ý:**

```json
{ "data": null }
```

**Errors:** `404 COURSE_NOT_FOUND`.

---

## 8. AI Course Generation Contracts (chờ thiết kế Job data)

> **Chỉ triển khai phần này sau khi có thiết kế Job/GenerationRun và queue contract.** Các endpoint dưới đây được ghi để frontend/backend thống nhất trước, chưa yêu cầu cài SDK LLM. Provider sẽ chọn sau benchmark 2 model, ngân sách dưới 10 USD/tháng.

**State machine Proposal đa dạng W8 (đề xuất chờ Hữu/Đạt duyệt):** `draft → generating` cho Proposal, sau khi job `succeeded` thì Course `awaiting_approval` để xem Proposal. GEN-03 duyệt Proposal → `generating` và sinh Lesson-1-First; khi bài 1 sẵn sàng người học có thể bắt đầu, các bài sau tiếp tục sinh; đủ bài → `ready`. Cách runtime hiện tại vẫn trả `ready`/`generating` cho đến khi W8-BE-MULTI-GEN triển khai.

**Job status riêng:** `queued → running → succeeded / failed / cancelled`. Không được đồng nhất Job status với Course status.

### GEN-01: `POST /api/v1/courses/:courseId/generations`

**Auth:** Bearer. **Headers:** `Idempotency-Key: <UUID-v4>`.

**Request:**

```json
{
  "learningGoal": "Hiểu và thao tác danh sách liên kết đơn trong C++",
  "targetLevel": "beginner",
  "lessonCount": 3
}
```

**HTTP success:** `202 Accepted`.

```json
{
  "data": {
    "courseId": "550e8400-e29b-41d4-a716-446655440101",
    "jobId": "550e8400-e29b-41d4-a716-446655440801",
    "jobStatus": "queued",
    "courseStatus": "generating"
  }
}
```

**Rule:** Backend xác thực ownership và trạng thái Course; enqueue BullMQ job, lưu metadata cần thiết và ngăn retry sinh trùng. **Errors:** `404 COURSE_NOT_FOUND`, `409 COURSE_STATE_CONFLICT`, `409 IDEMPOTENCY_CONFLICT`, `503 QUEUE_UNAVAILABLE`.

### GEN-02: `GET /api/v1/jobs/:jobId`

**Auth:** Bearer. **HTTP success:** `200 OK`. Chỉ người sở hữu job có quyền đọc.

Chỉ job `failed` mới có thể trả trường tùy chọn `errorCode` với giá trị `INVALID_CITATION`. Không công khai mã lỗi nội bộ của nhà cung cấp.

```json
{
  "data": {
    "jobId": "550e8400-e29b-41d4-a716-446655440801",
    "courseId": "550e8400-e29b-41d4-a716-446655440101",
    "status": "succeeded",
    "progress": 100,
    "finishedAt": "2026-11-21T09:50:00.000Z"
  }
}
```

`progress` từ 0–100 nếu worker có thể cung cấp; không giả lập tiến độ như kết quả chính xác. **Errors:** `404 JOB_NOT_FOUND`.

GEN-02 cũ không có `proposal` vẫn hợp lệ. Khi job `succeeded` va Course dang `awaiting_approval`, response co the them `proposal`:

```json
{
  "lessons": [{ "position": 1, "title": "Node", "summary": "Cau truc co ban" }],
  "skills": [{ "skillKey": "KC-01", "name": "Node", "prerequisites": [] }]
}
```

### GEN-03: `POST /api/v1/courses/:courseId/approve`

**Auth:** Bearer, chủ sở hữu. **HTTP success:** `200 OK`.

**Request body:** không cần body trong MVP. Chỉ cho phép khi Course `awaiting_approval`. Backend kiểm tra `SkillMappingVersion`, DAG không chu trình, `QuestionSkill` mỗi câu có đúng một KC chính, học liệu/câu hỏi hợp lệ. Khi duyệt, khóa version và cập nhật Course `ready` nguyên tử trong phạm vi DB transaction thích hợp.

```json
{
  "data": {
    "courseId": "550e8400-e29b-41d4-a716-446655440101",
    "status": "ready",
    "approvedMappingVersionId": "550e8400-e29b-41d4-a716-446655440301"
  }
}
```

**Errors:** `404 COURSE_NOT_FOUND`, `409 COURSE_STATE_CONFLICT`, `422 INVALID_SKILL_GRAPH`, `422 INCOMPLETE_QUESTION_MAPPING`, `422 INVALID_CITATION`.

Với khóa từ tài liệu, backend đối chiếu các dấu `[sec-N]` trong `blocks.sections[].body` với đoạn đã gửi để sinh bài thuộc nguồn và chương được chọn. Backend tự tạo `lesson_citations` với tối đa 500 ký tự trích từ đoạn gốc. Khi duyệt, kiểm tra lại quyền đọc, nguồn, chương, dấu và nội dung trích. Chi tiết bài lấy trích dẫn từ bản ghi đã xác minh. Xác minh này chỉ chứng minh đoạn trích tồn tại trong nguồn. Khi hỏi Tutor về tài liệu, câu trả lời tra cứu kèm đoạn và dấu nguồn, hoặc thông báo thiếu căn cứ nếu không khớp từ khóa.

---

## 9. Phần chưa chốt/không tạo API trong v1.0

| Phần | Lý do chưa chốt | Khi nào bổ sung |
|---|---|---|
| Tutor chat/SSE | Đã có đề xuất hợp đồng TUTOR-01..03 ở mục 2.4; route/LLM adapter chưa triển khai và cần Hữu/Đạt duyệt | W7-TUTOR-SCHEMA đã có schema/test; W7-TUTOR-LLM implement route |
| RAG upload/search | Chưa có bảng source/version/chunk, file access policy và citation format | Sau Adaptive Core |
| BKT/PFA production | Chưa có dữ liệu và promotion gate | Sau offline evaluation |
| Refresh Token DB | `ERD.md` hiện chỉ bao gồm 13 thực thể lõi | Trước khi code Auth |
| AI Generation Job DB | Cần lưu job owner/status/retry/usage/cost và thống nhất với BullMQ | Trước khi code GEN-01 |
| Chỉnh sửa Course/Question | Cần policy về published version và kiểm tra tác động lịch sử | Khi thiết kế chức năng edit |

**Các quyết định còn phải review giữa ba thành viên (không tự ngầm hiểu là đã triển khai):**

1. Có dùng **một** KC chính ở Quiz MVP; chốt cách chọn version nếu mapping thay đổi giữa lúc xem và nộp câu.
2. MVP ghi `PolicyDecision` đồng bộ sau chấm theo ADAPT-01. `GET /next-action` chỉ đọc.
3. Chốt định nghĩa `Course.ready`: chỉ sau **chủ course phê duyệt** đề cương/KC/quiz, không phải worker tự đặt ready.
4. Hoàn thiện Auth RefreshSession/CSRF để khớp mô hình JWT đã chọn.
5. Hoàn thiện bảng GenerationRun/job metadata; Redis queue không thay thế bền vững cho audit của quá trình sinh nội dung.
6. Xác nhận các trường request/response vừa đủ cho giao diện trong một tháng; mọi thay đổi cần Pull Request cập nhật tài liệu.

---

## 10. Contract Test Plan

| Test ID | Endpoint | Kịch bản tối thiểu | Kết quả | Trạng thái |
|---|---|---|---|---|
| T-ROUTE-MATRIX | Tất cả route thực trong Express app và bảng protected/public | Inventory đọc `app.router.stack`/subrouter; route thật chưa có trong bảng, hoặc mục trong bảng không còn trong app, đều làm test đỏ; không token; token sai/hết hạn/sửa; ID sai; public không trả `UNAUTHORIZED`; owner/outsider cho từng route | `401 UNAUTHORIZED`/`400 INVALID_INPUT` đúng route; public dùng contract riêng; owner `200/201`, outsider `404` theo tài nguyên | Đã có test trong `backend/tests/security-route-matrix.test.ts` |
| T-AUTH-01 | `POST /auth/login` | Sai mật khẩu | `401 INVALID_CREDENTIALS`, không rò rỉ mật khẩu | Đã có test |
| T-AUTH-02 | `GET /auth/me` | Không có Bearer | `401 UNAUTHORIZED` | Đã có test |
| T-AUTH-03 | `POST /auth/refresh` | CSRF thiếu/sai, Origin ngoài allowlist, reuse, hết hạn, revoked | `403 CSRF_VALIDATION_FAILED` hoặc `401 REFRESH_TOKEN_INVALID/EXPIRED` | Đã có test |
| T-AUTH-04 | `POST /auth/logout` | Cookie hợp lệ và sau logout refresh lại | `204`; refresh sau đó `401 REFRESH_TOKEN_INVALID` | Đã có test |
| T-AUTH-05 | Refresh giữa hai user | Dùng refresh/cookie A để thao tác với B | Không làm thay đổi session của B; mismatch CSRF bị từ chối | Đã có test |
| T-AUTH-06 | `GET /courses/:id/learner-state` và `GET /courses/:id/next-action` | Chủ course dùng access token từ login và access token sau refresh; user khác dùng token login thật | Cả hai API trả `200` + Zod cho token login/refresh; user khác trả `404 COURSE_NOT_FOUND` | Đã có test trong `backend/tests/auth-learning-access.test.ts` |
| T-COURSE-01 | `GET /courses/:id` | Course thuộc người khác | `404 COURSE_NOT_FOUND` | Đã có test |
| T-COURSE-02 | `POST /courses` | Gửi `ownerId` giả hoặc field ngoài schema | `400 INVALID_INPUT`; owner lấy từ token | Đã có test |
| T-KC-01 | `GET /courses/:id/skills` | Course của mình/mapping khác owner/mapping chưa approved | `200` đúng graph hoặc `404/409` đúng contract | Đã có test |
| T-QUIZ-01 | `GET /lessons/:id/questions` | Lấy câu hỏi | Không có `answerKey` và `explanation` | Đã có test |
| T-QUIZ-02 | `POST /questions/:id/attempts` | Cùng Idempotency-Key + cùng payload hai lần | Tối đa một QuizAttempt/LearningEvent; replay trả `correctOptionId`/`explanation` | Đã có test |
| T-QUIZ-03 | `POST /questions/:id/attempts` | Cùng key nhưng payload khác | `409 IDEMPOTENCY_CONFLICT` | Đã có test |
| T-QUIZ-04 | `POST /questions/:id/attempts` | QuestionVersion không thuộc Question/mapping không còn hiện hành | `400 INVALID_INPUT`, `404 QUESTION_NOT_FOUND` hoặc `409 QUESTION_VERSION_OUTDATED` theo contract | Đã có test |
| T-LEARN-01 | `GET /learner-state` | Chưa có lượt làm | Tất cả skill `insufficient_data` | Đã có test |
| T-ADAPT-01 | `GET /next-action` | Gọi liên tục | Không ghi thêm PolicyDecision | Đã có test |
| T-GEN-01 | `POST /generations` | Retry cùng key | Chưa triển khai | NOT_IMPLEMENTED |
| T-W8-SHARED-QUIZ | Shared Zod Quiz | Legacy single-choice + blank/short/match strict | Nhánh cu va moi parse; field nhay cam/field thua bi tu choi | Da co test |
| T-W8-PROPOSAL | Shared Zod Generation | Proposal strict, course approval generating/ready | Proposal va lessonProgress parse dung; JOB cu khong co proposal van hop le | Da co test |
| T-W8-QV-SCHEMA | Prisma QuestionVersion | Default va 3 loai moi | single_choice + payload NULL; blank/short/match tao duoc | Da co test |
| T-W8-IDEMPOTENCY-SCHEMA | Prisma IdempotencyKey | Scope/key/user/hash/status/expiry | P2002 duplicate, cross-scope/user, pending-update, cleanup expiry | Da co test |

Các cơ chế `/429` và rate limit: code hiện tại **chưa cài middleware hoặc store giới hạn số request**, vì vậy tài liệu không được mô tả như một cơ chế đã hoạt động. Body JSON được giới hạn `1mb` trong Express và đã có test kích thước vượt limit. Nếu tài nguyên DB không sẵn sàng, các test integration cần `NOT_RUN` thay vì báo PASS.

---

## 11. Quy trình thay đổi và phê duyệt

- **Owner:** Project Leader / Technical Lead quản lý baseline.
- **Backend reviewer:** kiểm tra quyền, transaction, dữ liệu và schema.
- **Frontend reviewer:** kiểm tra JSON, pagination, loading/error, việc không lộ answerKey.
- **AI/Algorithm reviewer:** kiểm tra KC version, event evidence, state và policy decision.
- Mỗi thay đổi contract cần cập nhật tài liệu, DTO/Zod (khi đã có code), test và Pull Request.
- **Definition of Done cho bản tài liệu:** Không có endpoint mô tả mâu thuẫn ERD; ba vai trò cùng review; ghi nhận quyết định version/trạng thái; chốt các mục bổ sung trước khi lập trình tính năng tương ứng.

### Ký duyệt

- **Technical Lead:** Chưa ký duyệt.
- **Frontend Reviewer:** Chưa review.
- **AI/Algorithm Reviewer:** Chưa review.
- **Next step:** Review `API_CONTRACTS.md` → thống nhất DTO/Zod → chuyển ERD thành Prisma Schema theo module → tạo API khi giao nhiệm vụ.

---

## 9. Wave 1 (Tuần 9) – Hợp đồng schema và route chờ backend

> Mục này chốt schema/contract cho W9-WAVE1-SCHEMA. Route runtime và service thuộc W9-WAVE1-BE; tài liệu không được hiểu là route đã tồn tại.

### 9.1. PATCH `/api/v1/auth/me`

**Auth:** Bearer. **Body strict:** `{ displayName: "chuỗi 1–80 ký tự sau trim" }`. Field thừa `email`, `id`, `passwordHash`, `role` bị `400 INVALID_INPUT`. Success `200` dùng lại schema của `GET /auth/me`; không trả `passwordHash`.

Mã lỗi: `400 INVALID_INPUT`, `401 UNAUTHORIZED`, `404 NOT_FOUND`, `500 INTERNAL_ERROR`.

### 9.2. GET `/api/v1/me/stats`

**Auth:** Bearer. Response:

```json
{
  "data": {
    "streakDays": 5,
    "totalXp": 420,
    "accuracyPercent": 86,
    "totalAttempts": 14,
    "milestonesEarned": 2,
    "milestonesTotal": 4,
    "weekActivity": [
      { "date": "2026-12-22", "dayOfWeek": 2, "xpEarned": 90, "isToday": true }
    ],
    "milestones": [
      { "id": "m1", "title": "Hoàn thành bài học đầu tiên", "earned": true }
    ]
  }
}
```

`weekActivity` tối đa 7 phần tử, `dayOfWeek` 1–7. Mã lỗi: `401 UNAUTHORIZED`, `404 NOT_FOUND`, `500 INTERNAL_ERROR`.

### 9.3. GET `/api/v1/notifications`

**Auth:** Bearer. Query `page>=1`, `limit 1..100` (mặc định `1/20`). Response `{ data: Notification[], meta }`. Chỉ lọc theo user hiện tại, sắp xếp `createdAt DESC`.

`kind`: `review_due | course_ready | milestone`. `actionUrl` chỉ nhận đường dẫn nội bộ bắt đầu `/`, không nhận URL ngoài hoặc `javascript:`. Mã lỗi: `400 INVALID_INPUT`, `401 UNAUTHORIZED`, `500 INTERNAL_ERROR`.

### 9.4. POST `/api/v1/notifications/read-all`

**Auth:** Bearer. Success `204` không body. Chỉ đánh dấu thông báo của user hiện tại. Gọi lại vẫn `204` (idempotent tự nhiên). Mã lỗi: `401 UNAUTHORIZED`, `500 INTERNAL_ERROR`.

### 9.5. Quy tắc 2-Try và QUIZ-02

Request thêm optional `durationMs` (0–3_600_000) và `hintMode=immediate|two_try`; thiếu `hintMode` nghĩa là `immediate`.

- `hintMode=two_try`, sai lần 1: `attemptNumber=1`, `solutionRevealed=false`, không có `correctOptionId`, `correctAnswer`, và `explanation=null`.
- Đúng hoặc sai từ lần 2: `solutionRevealed=true`, trả đáp án/giải thích đầy đủ khi hợp đồng câu hỏi yêu cầu.
- **Bất biến bắt buộc:** khi `solutionRevealed=false` không được lộ `correctOptionId`, `correctAnswer` hoặc `explanation` khác `null`.
- `durationMs` là telemetry; không tin số đoạn thời gian do client gửi để quyết định toàn bộ scoring.

### 9.6. GenUI lesson blocks

`lessonBlocksSchema` giữ nguyên `sections/takeaway/terms` và thêm optional `codeExamples` (tối đa 10) và `plots` (tối đa 6). Plot dùng `expression`, `xRange=[min,max]`, optional params (tối đa 5, tên không trùng). Expression chỉ là hợp đồng bổ sung; parser frontend `mathExpression.ts` zero-`eval` là nguồn quyết định khi vẽ.

### 9.7. GEN-02 state

`generationJobPublicSchema` giữ `proposal` optional và thêm optional `phase=proposal|lessons_rolling|completed` và `lessonProgress={ready,total}`.

Job cũ: `phase=proposal` mặc định nhưng `status` mới là nguồn sự thật; consumer chỉ dùng `phase` khi `proposal !== null`. Đây là quy ước đề xuất cần Hữu và Đạt duyệt.

### 9.8. Bảng test Wave 1

| Test | Kết quả |
|---|---|
| `T-W9-SHARED-*` | Shared contract tests đã tồn tại và chạy bằng `npm test -w @sopiskill/shared` |
| `T-W9-SCHEMA-*` | DB isolation test đã tồn tại tại `backend/tests/wave1-schema-isolation.test.ts` |
| `T-W9-ROUTE-*` | NOT_RUN cho route; khung ở `backend/tests/wave1-ownership.test.ts`, chờ W9-WAVE1-BE |

---

## 10. Wave 2 – Bayesian/FSRS-6, Knowledge Map và Review

### 10.1. GET `/api/v1/me/knowledge-map`

Yêu cầu Bearer. Có thể truyền `courseId` dạng UUID v4. Nếu bỏ qua, server chọn khóa ready cập nhật gần nhất của người đang đăng nhập. Mã sai định dạng trả 400 INVALID_INPUT, thiếu xác thực trả 401, khóa ngoài quyền sở hữu hoặc không tồn tại trả 404 COURSE_NOT_FOUND.

Response `{ data: { courseId, modelType, modelVersion, skills } }`. Mỗi kỹ năng có `skillId`, `skillKey`, `name`, `description` có thể null, `courseId`, `pHat` và `retrievability` trong [0,1], `masteryStatus`, `lastReviewAt` và `nextDueAt` có thể null, `openMistakes`, `prerequisiteSkillIds` và `quizQuestions`. Hai mảng cuối lấy theo mapping approved có versionNumber lớn nhất trong khóa. Nếu chưa duyệt, cả hai mảng rỗng.

Mỗi phần tử `quizQuestions` chỉ có `lessonId` và `questionVersionId` của câu active gắn KC chính trong cùng khóa ready. UI kiểm tra chuỗi tiên quyết và dùng các mã này để chọn tối đa ba câu của bài đích. Mỗi lượt nộp dùng QUIZ-02. Điểm của khóa cũ chỉ dùng để gợi ý, không ghi vào khóa đích.

### 10.2. GET `/api/v1/reviews/due`

**Auth:** Bearer. Query dùng `paginationQuerySchema`: `page>=1`, `limit 1..100`. Response dùng `paginationMetaSchema`.

Mỗi thẻ có `cardId`, `skillId`, `skillName`, `state`, `dueAt`, `stability`, `difficulty` và `question`. `question` dùng DTO public Active Recall: không có `answerKey`, `correctOptionId`, `isCorrect`, `explanation` hoặc `answerPayload`. DTO này không được tiết lộ đáp án đúng.

Mỗi user chỉ có tối đa một thẻ `lesson_recall` theo kỹ năng cho mỗi `skillId` (`questionVersionId = NULL`). Tạo thẻ trong W10-WAVE2-BE phải dùng upsert hoặc bắt lỗi `P2002`, không chèn mù. Thẻ `mistake_remediation` được phân biệt bằng `questionVersionId` có giá trị.

**Errors:** `400 INVALID_INPUT`, `401 UNAUTHORIZED`, `500 INTERNAL_ERROR`.

### 10.3. POST `/api/v1/reviews/:cardId/submit`

**Auth:** Bearer. **Header bắt buộc:** `Idempotency-Key: <uuid-v4>`. **Scope đề xuất:** `review-submit` trong bảng `idempotency_keys`, chờ Đạt duyệt.

**Request strict:**

```json
{
  "answer": { "selectedOptionId": "option-b" },
  "durationMs": 2500,
  "hintMode": "two_try"
}
```

`answer` đồng dạng Union QUIZ-02: single-choice dùng `selectedOptionId`; blank/short/match dùng `type` và payload tương ứng. `durationMs` 0..3_600_000, `hintMode` optional `immediate|two_try`.

**Response:**

```json
{
  "data": {
    "correct": true,
    "rating": "good",
    "nextDueAt": "2026-12-30T08:30:00.000Z",
    "stability": 4.5,
    "difficulty": 4.2,
    "scheduledDays": 7,
    "mistakeResolved": true
  }
}
```

`rating`: `again|hard|good|easy`. Đáp án đúng chỉ được chấm và sử dụng phía server; không được trả trong danh sách thẻ đến hạn.

**Errors:** `400 INVALID_INPUT`, `401 UNAUTHORIZED`, `404 REVIEW_CARD_NOT_FOUND`, `409 IDEMPOTENCY_CONFLICT`.

**Route đang chờ:** ba route Wave 2 thuộc W10-WAVE2-BE của Đạt. Chưa bổ sung route hoặc frontend trong nhiệm vụ schema này.

### 10.4. Bảng nghiệm thu Wave 2

| Hạng mục | Trạng thái |
|---|---|
| Migration Bayesian/FSRS-6 và `learner_skill_states` | Có migration riêng |
| Migration `review_cards`/`learner_mistakes` | Có migration riêng |
| Shared/Zod knowledge map và review | Có contract test |
| Route knowledge map/due/submit | NOT_RUN, chờ W10-WAVE2-BE |

## 11. Wave 4/W12 – Course Interview và Short-Answer Grading

### 11.1. `POST /api/v1/courses/:courseId/interview/start`

- Body tùy chọn `{ language?: "vi" | "en" }` (chặn field thừa với `400`).
- Trả `3–5` câu hỏi interview công khai gắn sát chủ đề khóa học (và đoạn trích tài liệu nếu có); gọi lại trên cùng khóa trả `200` idempotent.
- Mỗi câu có `id` UUID, `prompt` tối đa 500 ký tự, cùng trường tùy chọn tương thích ngược `kind?: "single" | "multi" | "freeform"` và `choices?: string[]` (2–6 phương án, mỗi phương án tối đa 200 ký tự).

### 11.2. `POST /api/v1/courses/:courseId/interview/answer`

- Body tối đa 5 câu trả lời, mỗi `text` tối đa 500 ký tự.
- `skip` là optional; response `status` chỉ nhận `completed|skipped`.
- Route/backend thuộc W12-BE-ALGO của Đạt.

### 11.3. Mã lỗi đề xuất chờ Đạt duyệt

| HTTP | Code | Điều kiện |
|---|---|---|
| 404 | `INTERVIEW_NOT_FOUND` | Không tìm thấy interview thuộc course hoặc khóa học thuộc người khác |

Mã lỗi trên là đề xuất cho W12 schema; chưa phải hợp đồng đã duyệt và route chưa được triển khai trong nhiệm vụ này.

## 12. Wave 5/W13 – 2-Phase Narrated Reel Engine

> Mục này chốt schema và hợp đồng `@sopiskill/shared` cho W13-WAVE5-SCHEMA. Route runtime, TTS, lưu audio và Range 206 thuộc W13-WAVE45-BE (Đạt); player và Offline PWA thuộc W13-WAVE5-FE (Hữu).

### 12.1. Mở rộng Lesson response (tương thích ngược)

`lessonSummarySchema` và `lessonDetailSchema` bổ sung hai trường `optional`:
- `reelStatus?: "none" | "pending" | "ready" | "failed"`
- `reelVersion?: number` (`int >= 0`)

Response cũ không có hai trường này vẫn hợp lệ 100%.

### 12.2. `POST /api/v1/lessons/:lessonId/reel`

- **Auth:** Bearer. Truy cập bài học thuộc khóa học của người khác phải trả `404` chuẩn (không phải `403`) và không tạo bản ghi `lesson_reels`/`media_calls`.
- **Header bắt buộc:** `Idempotency-Key: <uuid-v4>` (không đặt trong body).
- **Scope idempotency đề xuất:** `REEL_GENERATE` trong bảng `idempotency_keys` (chờ Đạt duyệt). Cùng user + key + payload trả lại kết quả cũ; cùng key nhưng khác payload trả `409 IDEMPOTENCY_CONFLICT`.
- **Body strict:** `{ "language": "vi" | "en" }` (`language` optional; từ chối mọi field thừa).
- **Success (`202 Accepted`):**

```json
{
  "data": {
    "reelId": "550e8400-e29b-41d4-a716-446655440901",
    "status": "pending",
    "lessonId": "550e8400-e29b-41d4-a716-446655440201"
  }
}
```

### 12.3. `GET /api/v1/lessons/:lessonId/reel`

- **Auth:** Bearer. Truy cập chéo user trả `404` chuẩn.
- **Success (`200 OK`):** trả `{ data: { reelId, status, contentVersion, language, durationMs, manifest } }`.
  - `status`: `pending | scripting | synthesizing | ready | failed`.
  - `durationMs` và `manifest`: `null` khi chưa `ready`.
  - `manifest`: `{ version, language, durationMs, scenes[] }`. Tối đa `60` scene mỗi manifest; mỗi scene gồm `id`, `type` (chuỗi tối đa 32 ký tự; danh sách 11 loại scene chính thức chờ Đạt & Hữu chốt), `startMs`, `endMs` (`endMs > startMs >= 0`), `clipId?` (`[A-Za-z0-9_-]{1,64}`), `text`, và `words[]` (tối đa `400` từ mỗi scene, mỗi phần tử `{ word, startMs, endMs }` tăng dần không chồng lấn).
  - Không được chứa đáp án quiz (`answerKey`, `correctOptionId`, `answerPayload`, `explanation`) hay thông tin người dùng khác.

### 12.4. `GET /api/v1/lessons/:lessonId/reel/audio/:clipId`

- **Auth:** Bearer. Truy cập chéo user trả `404` chuẩn (không phân biệt "không tồn tại" với "của người khác").
- **Params strict:** `lessonId` UUID v4, `clipId` khớp `^[A-Za-z0-9_-]{1,64}$` để chặn path traversal (`../`, `/`).
- **Content-Type:** `audio/wav` hoặc `audio/mpeg` (`REEL_AUDIO_CONTENT_TYPES`).
- **Hợp đồng HTTP Range:**
  - Header phản hồi luôn có `Accept-Ranges: bytes`.
  - Không gửi header `Range` → `200 OK` kèm toàn bộ nội dung audio.
  - Gửi `Range: bytes=a-b` hợp lệ → `206 Partial Content` kèm `Content-Range: bytes a-b/<total>` và `Accept-Ranges: bytes`.
  - Gửi `Range` không hợp lệ / vượt kích thước tệp → `416 Range Not Satisfiable`.

### 12.5. Mã lỗi đề xuất (chờ Đạt duyệt)

| HTTP | Code | Điều kiện |
|---|---|---|
| 404 | `REEL_NOT_FOUND` | Không tìm thấy bài học/Reel hoặc bài học thuộc người khác |
| 409 | `REEL_NOT_READY` | Reel chưa ở trạng thái `ready` khi yêu cầu tài nguyên chỉ có lúc sẵn sàng |
| 416 | `REEL_RANGE_NOT_SATISFIABLE` | Header `Range` không hợp lệ hoặc ngoài phạm vi byte của clip |

Các mã lỗi trên chỉ là đề xuất trong W13-WAVE5-SCHEMA, chờ Đạt duyệt trước khi triển khai runtime.

## Bổ sung ngày 31/12/2026 · Kết quả bài học và ôn tập

### GET `/api/v1/lessons/:lessonId/results`

Bearer bắt buộc. Chủ khóa học ở trạng thái ready nhận HTTP 200 theo `lessonResultsResponseSchema`. Trả lessonId, courseId, title và questions trong data. Mỗi câu có questionId, questionVersionId, prompt và latestAttempt. Chỉ xét câu đang hoạt động của mapping đã duyệt hiện hành. Lấy lượt Quiz mới nhất của người học trong mapping này theo submittedAt giảm dần, sau đó ID giảm dần. latestAttempt là null nếu chưa nộp, nếu có chỉ trả isCorrect và submittedAt. Nộp Review không thay đổi kết quả Quiz.

GET chỉ đọc. ID sai trả 400 INVALID_INPUT, thiếu xác thực trả 401 UNAUTHORIZED, bài không tồn tại hoặc thuộc người khác trả 404 LESSON_NOT_FOUND. Khóa chưa sẵn sàng hoặc chưa có mapping được duyệt trả 409 COURSE_NOT_READY hoặc MAPPING_NOT_APPROVED.

### Ghi nhận và chấm điểm

- Khi Quiz sai, ghi lỗi mở và thẻ đến hạn ngay trong giao dịch Quiz. Sai lại cập nhật cùng thẻ. Ôn đúng đóng lỗi và lên lịch tiếp theo. Review không tạo QuizAttempt hoặc LearningEvent giả. GET reviews/due chỉ đếm thẻ có phiên bản câu hỏi và sắp theo dueAt, ID tăng dần.
- Khi không thể chấm tự luận bằng local hoặc dịch vụ dự phòng, Quiz và Review trả HTTP 503 GRADING_UNAVAILABLE theo envelope lỗi. Không ghi lượt sai hay thay đổi lịch. Thử lại với cùng Idempotency-Key và payload. Trường hợp trùng đáp án chuẩn có thể chấm trực tiếp.
- nextDueAt là mốc UTC chính xác. scheduledDays là phần nguyên của khoảng hẹn tính theo ngày, có thể bằng 0 khi cuộc hẹn cách vài giờ. Thời điểm hiển thị dùng nextDueAt.
- `PUT /api/v1/sources/:sourceId/content` nhận tệp nhị phân qua API nội bộ với Bearer, tối đa 25 MiB, đúng byteSize đã khai báo. Giữ phản hồi 200 `{"ok":true}`. ID hoặc kích thước sai trả 400, thiếu xác thực trả 401, không sở hữu trả 404. Không gửi Bearer ứng dụng tới URL kho lưu trữ bên ngoài.
- Khi sinh khóa theo tài liệu, nguồn phải sẵn sàng và người gọi có quyền đọc. Nguồn ngoài phạm vi trả 404 SOURCE_NOT_FOUND. Chương không có trong nguồn trả 400 INVALID_INPUT. Đổi chương khi gửi lại cùng khóa trả 409 IDEMPOTENCY_CONFLICT.

### Lưu trữ tài liệu riêng tư

Khi thiếu `MINIO_PUBLIC_URL`, backend dùng bộ nhớ tạm cho tệp tải lên qua PUT nội bộ có xác thực. Với MinIO, tạo sẵn bucket `sopiskill`, cấu hình `MINIO_PUBLIC_URL` là origin không kèm đường dẫn mà cả trình duyệt và backend truy cập được, `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY` và `MINIO_REGION` (mặc định `us-east-1`). Trình duyệt PUT bằng URL ký sẵn 900 giây, không gửi Bearer. Backend đọc bằng URL GET ký sẵn 60 giây, giới hạn 15 giây, từ chối chuyển hướng và đối chiếu cả Content-Length lẫn số byte thực tế với `byteSize`. Mã chương PDF và DOCX không đại diện cho số trang.

### API nội bộ POST /embed và xếp hạng E5

Backend ký HMAC như khi gọi /grade-short. Trường provider tùy chọn, mặc định `hashing`. Với `e5`, gửi dim 384 và 1–64 chuỗi, mỗi chuỗi tối đa 4096 ký tự. Ví dụ `{"provider":"e5","dim":384,"texts":["query: LIFO","passage: Ngăn xếp"]}`. Kết quả trả provider, dim và embeddings theo thứ tự đầu vào. Sai kích thước E5 hoặc chuỗi quá dài trả 400. Thiếu chữ ký hoặc chữ ký hết hạn trả 401. Thiếu mô hình hoặc không tải được trả 503.

Khi đặt RAG_RERANKER=e5, SQL lấy tối đa 12 đoạn sau khi lọc quyền, chương và trạng thái. Tutor vẫn yêu cầu khớp từ khóa. E5 mã hóa câu hỏi và các đoạn cùng lúc, sắp lại theo cosine, trả tối đa 5 đoạn. Khi không có đủ hai đoạn, dịch vụ lỗi, quá 5 giây hoặc vector không hợp lệ, dùng thứ tự SQL. Không ghi đè vector hashing trong PostgreSQL. Cấu hình và số đo ở [bàn giao](BAN_GIAO_SESSION.md).
