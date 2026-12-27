# SopiSkill - Entity Relationship Design (ERD)

| Thuộc tính | Giá trị |
|---|---|
| Phiên bản | **2.0.0** |
| Trạng thái | **Đã đối chiếu schema, chờ review nhóm** |
| Người quản lý | Project Leader / Technical Lead |
| Phạm vi | MVP Backend-first: Auth, Course/Lesson, KC/DAG, Quiz, LearningEvent, Adaptive rule-based, Generation và Tutor |
| Nguồn chuẩn | `packages/db/prisma/schema.prisma` |

ERD logic dưới đây có **34 model**. Khi tài liệu khác lệch schema, schema hiện hành là chuẩn triển khai.

## 1. Sơ đồ ERD

```mermaid
erDiagram
    User ||--o{ RefreshSession : has
    User ||--o{ Course : owns
    User ||--o{ QuizAttempt : submits
    User ||--o{ LearningEvent : generates
    User ||--o{ LearnerSkillState : has
    User ||--o{ PolicyDecision : receives
    User ||--o{ GenerationJob : requests
    User ||--o{ TutorSession : starts
    User ||--o{ TutorHintEvent : creates
    User ||--o{ IdempotencyKey : owns
    User o|--|| UserStats : has
    User ||--o{ UserMilestone : earns
    User ||--o{ Notification : receives
    User ||--o{ ReviewCard : has
    User ||--o{ LearnerMistake : records

    Course ||--o{ Lesson : contains
    Course ||--o{ Skill : defines
    Course ||--o{ SkillMappingVersion : has
    Course ||--o{ PolicyDecision : pertains_to
    Course ||--o{ GenerationJob : generates
    Course ||--o{ TutorSession : has
    Course o|--o| CourseInterview : interviewed_by
    Course ||--o{ LessonReel : has_reels

    Lesson ||--o{ Question : includes
    Lesson ||--o{ LessonReel : narrated_by
    Lesson ||--o{ MediaCall : synthesizes
    LessonReel ||--o{ MediaCall : clips
    Question ||--o{ QuestionVersion : has
    QuestionVersion ||--o{ QuestionSkill : maps
    QuestionVersion ||--o{ QuizAttempt : attempted
    QuestionVersion ||--o{ LearningEvent : evidence_for
    QuestionVersion o|--o{ TutorHintEvent : hints_for
    QuestionVersion o|--o{ ReviewCard : recalled_by
    QuestionVersion o|--o{ LearnerMistake : mistaken_on

    SkillMappingVersion ||--o{ SkillPrerequisite : defines
    SkillMappingVersion ||--o{ QuestionSkill : maps
    SkillMappingVersion ||--o{ QuizAttempt : snapshot
    SkillMappingVersion ||--o{ LearningEvent : snapshot
    Skill ||--o{ SkillPrerequisite : dependent
    Skill ||--o{ SkillPrerequisite : prerequisite
    Skill ||--o{ QuestionSkill : assesses
    Skill ||--o{ LearningEvent : evidence
    Skill ||--o{ LearnerSkillState : tracks
    Skill o|--o{ PolicyDecision : targets
    Skill o|--o{ TutorHintEvent : hint_skill
    Skill o|--o{ ReviewCard : reviews
    Skill o|--o{ LearnerMistake : mistake_skill

    QuizAttempt ||--o| LearningEvent : produces
    QuizAttempt o|--o| ShortAnswerGrade : graded_by
    TutorSession ||--o{ TutorMessage : contains
    TutorSession ||--o{ TutorHintEvent : records
    TutorMessage o|--o| TutorHintEvent : source
    QuizAttempt o|--o{ LearnerMistake : first_attempt
    User o|--o{ Source : owns
    Source ||--o{ SourceChunk : contains
    Source ||--o{ SourceFigure : exposes
    Course ||--o{ CourseSource : includes
    Source ||--o{ CourseSource : used_by
    Lesson ||--o{ LessonCitation : cites
    Source ||--o{ LessonCitation : cited_source
    SourceChunk ||--o{ LessonCitation : cited_chunk
    User ||--o{ LearnerMemoryNote : remembers
    Course o|--o{ LearnerMemoryNote : scopes
```

## 2. Danh sach 30 model

### 2.1 User -> `users`

`id UUID PK`, `email VARCHAR(320) UNIQUE`, `displayName VARCHAR(80)?`, `passwordHash TEXT`, `createdAt/updatedAt TIMESTAMPTZ(3)`. Quan he: Course, RefreshSession, QuizAttempt, LearningEvent, LearnerSkillState, PolicyDecision, GenerationJob, TutorSession, TutorHintEvent, IdempotencyKey.

### 2.2 RefreshSession -> `refresh_sessions`

`id UUID PK`, `userId UUID FK -> users.id RESTRICT`, `tokenHash VARCHAR(128) UNIQUE`, `createdAt`, `expiresAt`, `revokedAt?`, `rotatedAt? TIMESTAMPTZ(3)`. Index `(userId, expiresAt)`. Chi luu hash token.

### 2.3 Course -> `courses`

`id UUID PK`, `ownerId UUID FK -> users.id RESTRICT`, `title VARCHAR(200)`, `description TEXT?`, `status CourseStatus`, `createdAt/updatedAt`. Index `(ownerId, createdAt DESC)`. Status: draft, awaiting_approval, generating, ready, failed, archived.

### 2.4 Lesson -> `lessons`

`id UUID PK`, `courseId UUID FK -> courses.id RESTRICT`, `title VARCHAR(200)`, `position Int`, `content TEXT`, `blocks JSONB?`, `reelStatus VARCHAR(16) default 'none'` (`none|pending|ready|failed`), `reelVersion Int default 0`, timestamps. Unique `(courseId, position)`. Hai cột Reel mới có default để các dòng cũ vẫn hợp lệ.

### 2.5 Question -> `questions`

`id UUID PK`, `lessonId UUID FK -> lessons.id RESTRICT`, `status QuestionStatus`, `createdAt`. Status: draft, active, archived. Index `(lessonId)`.

### 2.6 QuestionVersion -> `question_versions`

`id UUID PK`, `questionId UUID FK -> questions.id RESTRICT`, `versionNumber Int`, `type QuestionType`, `prompt TEXT`, `options JSONB`, `answerKey VARCHAR(128) PRIVATE`, `promptPayload JSONB?`, `answerPayload JSONB? PRIVATE`, `explanation TEXT?`, `createdAt`. Unique `(questionId, versionNumber)`. Cho non-single-choice, `options=[]`, `answerKey=""` va noi dung cong khai nam trong `promptPayload`; `answerPayload` chi backend duoc doc va khong ra QUIZ-01.

### 2.7 Skill -> `skills`

`id UUID PK`, `courseId UUID FK -> courses.id RESTRICT`, `skillKey VARCHAR(100)`, `name VARCHAR(200)`, `description TEXT?`. Unique `(courseId, skillKey)`.

### 2.8 SkillMappingVersion -> `skill_mapping_versions`

`id UUID PK`, `courseId UUID FK -> courses.id RESTRICT`, `versionNumber Int`, `status MappingStatus`, `approvedAt?`, `createdAt`. Unique `(courseId, versionNumber)`. Status: draft, approved, retired.

### 2.9 SkillPrerequisite -> `skill_prerequisites`

`id UUID PK`, `mappingVersionId FK`, `skillId FK` la dependent skill, `prerequisiteSkillId FK` la skill tien quyet. Unique `(mappingVersionId, skillId, prerequisiteSkillId)`; index `skillId`, `prerequisiteSkillId`.

### 2.10 QuestionSkill -> `question_skills`

`id UUID PK`, `mappingVersionId`, `questionVersionId`, `skillId`, `isPrimary Boolean`. Unique `(mappingVersionId, questionVersionId, skillId)`; index `(mappingVersionId, questionVersionId)`, `(skillId)`. MVP yeu cau dung mot mapping primary moi cap phat.

### 2.11 QuizAttempt -> `quiz_attempts`

`id UUID PK`, `userId`, `questionVersionId`, `mappingVersionId`, `idempotencyKey UUID`, `selectedOptionId VARCHAR(128)`, `isCorrect`, `hintsUsed`, `submittedAt`, `durationMs Int?`, `attemptNumber Int default 1`, `solutionRevealed Boolean default false`, `misconceptionCode VARCHAR(64)?`. Unique `(userId, idempotencyKey)`; index `(userId, submittedAt DESC)`, `(questionVersionId)`.

### 2.12 LearningEvent -> `learning_events`

`id UUID PK`, `attemptId UUID UNIQUE`, `userId`, `questionVersionId`, `skillId`, `mappingVersionId`, `isCorrect`, `hintsUsed`, `occurredAt`. Index `(userId, skillId, occurredAt DESC)`, `(mappingVersionId)`. Append-only.

### 2.13 LearnerSkillState -> `learner_skill_states`

`id UUID PK`, `userId`, `skillId`, `status MasteryStatus`, `modelType VARCHAR(50) default rule_based`, `modelVersion VARCHAR(50) default rule-v1`, `alpha DOUBLE default 1`, `beta DOUBLE default 1`, `effectiveEvidence DOUBLE default 0`, `stability DOUBLE?`, `difficulty DOUBLE?`, `lastReviewAt TIMESTAMPTZ(3)?`, `olmState JSONB?`, `updatedAt`. Unique `(userId, skillId)`. `modelType` hợp đồng Shared chấp nhận `rule_based` và `bayesian_fsrs6`.

### 2.14 PolicyDecision -> `policy_decisions`

`id UUID PK`, `userId`, `courseId`, `targetSkillId?`, `action PolicyAction`, `reasonCode VARCHAR(100)`, `message TEXT?`, `policyVersion VARCHAR(50)`, `createdAt`. Index `(userId, courseId, createdAt DESC)`, `(targetSkillId)`.

### 2.15 GenerationJob -> `generation_jobs`

`id UUID PK`, `courseId`, `userId`, `idempotencyKey UUID`, `learningGoal TEXT`, `targetLevel TargetLevel`, `lessonCount Int`, `status GenerationJobStatus`, `progress Int`, `errorCode?`, `provider?`, `modelName?`, `proposal JSONB?`, `phase VARCHAR(24) default proposal`, `readyLessonCount Int default 0`, timestamps va start/finish. Unique `(userId, idempotencyKey)`; index `(courseId, createdAt DESC)`, `(status, createdAt)`.

### 2.16 TutorSession -> `tutor_sessions`

`id UUID PK`, `userId`, `courseId`, `title VARCHAR(200)?`, timestamps. Index `(userId, courseId, createdAt DESC)`.

### 2.17 TutorMessage -> `tutor_messages`

`id UUID PK`, `sessionId`, `role TutorRole`, `kind TutorMessageKind default chat`, `content TEXT`, `visualsJson JSONB NOT NULL default '[]'`, `capabilitiesJson JSONB NOT NULL default '[]'`, `idempotencyKey UUID?`, `requestHash VARCHAR(128)?`, `replyMessageId UUID? UNIQUE`, `createdAt`. Index `(sessionId, createdAt)`. Unique `(sessionId, idempotencyKey)`. NULL khong tham gia xung dot unique. `replyMessageId` tro den tin nhan assistant de replay tra dung cap `userMessage`/`assistantMessage`; quan he tu tham chieu dung RESTRICT.

### 2.18 TutorHintEvent -> `tutor_hint_events`

`id UUID PK`, `sessionId`, `userId`, `messageId UUID UNIQUE?`, `questionVersionId?`, `skillId?`, `createdAt`. Index `(userId, questionVersionId, createdAt)`.

### 2.19 IdempotencyKey -> `idempotency_keys`

`id UUID PK`, `userId UUID FK -> users.id RESTRICT`, `scope VARCHAR(64)`, `key UUID`, `requestHash VARCHAR(128)`, `statusCode Int?`, `responseBody JSONB?`, `createdAt`, `expiresAt`. Unique `(userId, scope, key)`; index `(expiresAt)`. Bang chung nay ton tai cung cac cot idempotency rieng cua QuizAttempt, GenerationJob va TutorMessage; migration/backend se chuyen dan sang bang chung o task W8-BE-MULTI-GEN.

### 2.20 UserStats -> `user_stats`

`userId UUID PK/FK -> users.id RESTRICT`, `totalXp Int default 0`, `streakDays Int default 0`, `lastActiveDate DATE?`, `updatedAt TIMESTAMPTZ(3)`. Một người dùng chỉ có tối đa một dòng thống kê.

### 2.21 UserMilestone -> `user_milestones`

`id UUID PK`, `userId UUID FK -> users.id RESTRICT`, `milestoneCode VARCHAR(64)`, `earnedAt TIMESTAMPTZ(3) default now()`. Unique `(userId, milestoneCode)`; index `(userId)`.

### 2.22 Notification -> `notifications`

`id UUID PK`, `userId UUID FK -> users.id RESTRICT`, `kind VARCHAR(32)`, `title VARCHAR(200)`, `body TEXT`, `actionUrl VARCHAR(500)?`, `readAt TIMESTAMPTZ(3)?`, `createdAt TIMESTAMPTZ(3)`. `kind` hợp lệ: `review_due`, `course_ready`, `milestone`. Index `(userId, createdAt DESC)` và `(userId, readAt)`.

### 2.23 ReviewCard -> `review_cards`

`id UUID PK`, `userId UUID FK -> users.id RESTRICT`, `skillId UUID FK -> skills.id RESTRICT`, `questionVersionId UUID? FK -> question_versions.id RESTRICT`, `stability DOUBLE default 1`, `difficulty DOUBLE default 5`, `state VARCHAR(16) default new`, `dueAt TIMESTAMPTZ(3)`, `lastReviewAt TIMESTAMPTZ(3)?`, `scheduledDays Int default 0`, `reps Int default 0`, `lapses Int default 0`, `createdAt/updatedAt`. Có hai loại thẻ: `lesson_recall` theo kỹ năng/bài với `questionVersionId = NULL`, và `mistake_remediation` theo câu hỏi với `questionVersionId` có giá trị. Unique `(userId, skillId, questionVersionId)` giữ cho thẻ câu hỏi; partial unique `(userId, skillId) WHERE questionVersionId IS NULL` bảo đảm tối đa một thẻ kỹ năng cho mỗi user/skill. Partial unique index được quản lý trực tiếp bằng SQL migration, không biểu diễn trong Prisma schema. Index `(userId, dueAt)` và `(userId, skillId)`. State hợp lệ: `new`, `learning`, `review`, `relearning`.

### 2.24 LearnerMistake -> `learner_mistakes`

`id UUID PK`, `userId UUID FK -> users.id RESTRICT`, `skillId UUID FK -> skills.id RESTRICT`, `questionVersionId UUID FK -> question_versions.id RESTRICT`, `firstAttemptId UUID? FK -> quiz_attempts.id RESTRICT`, `occurrenceCount Int default 1`, `consecutiveCorrect Int default 0`, `status VARCHAR(16) default open`, `lastWrongAt TIMESTAMPTZ(3)`, `resolvedAt TIMESTAMPTZ(3)?`, `createdAt/updatedAt`. Unique `(userId, questionVersionId)`; index `(userId, status)`. Status hợp lệ: `open`, `resolved`.

### 2.25 LearnerMemoryNote -> `learner_memory_notes`

`id UUID PK`, `userId UUID FK -> users.id RESTRICT`, `courseId UUID? FK -> courses.id RESTRICT`, `layer VARCHAR(16)`, `origin VARCHAR(16)`, `content VARCHAR(280)`, `confidence DOUBLE PRECISION default 0.8`, `enabled Boolean default true`, `userLocked Boolean default false`, `evidenceRef JSONB default '{}'`, `dedupeKey VARCHAR(128)?`, timestamps. Unique `(userId, dedupeKey)`; PostgreSQL coi NULL khác nhau, nên nhiều dòng không dedupe key vẫn hợp lệ. Index `(userId, enabled)`.

### 2.26 Source -> `sources`

`id UUID PK`, `ownerId UUID? FK -> users.id RESTRICT`, `title VARCHAR(300)`, `sourceType VARCHAR(16)`, `objectKey VARCHAR(512)`, `sha256 VARCHAR(64)`, `byteSize INT`, `status VARCHAR(16)`, `isPublic Boolean`, `briefJson JSONB?`, `errorCode VARCHAR(100)?`, timestamps. Owner NULL dành cho tài liệu công khai. Unique `(ownerId, sha256)` cho phép hai user cùng file; với owner NULL unique chuẩn cho phép nhiều dòng vì NULL khác nhau. Index `(ownerId, createdAt DESC)` và `(isPublic, status)`.

### 2.27 SourceChunk -> `source_chunks`

`id UUID PK`, `sourceId UUID FK -> sources.id RESTRICT`, `chunkIndex Int`, `sectionAnchor VARCHAR(200)`, `pageNumber Int?`, `content TEXT`, `embedding vector(384)?`, `tsv tsvector GENERATED ALWAYS AS to_tsvector('simple', content) STORED`, `createdAt`. Unique `(sourceId, chunkIndex)`. HNSW cosine index trên embedding và GIN index trên tsv. Prisma dùng `Unsupported` cho hai cột này; backend dùng `$queryRaw`.

### 2.28 SourceFigure -> `source_figures`

`id UUID PK`, `sourceId UUID FK -> sources.id RESTRICT`, `figureKey VARCHAR(128)`, `pageNumber Int?`, `caption TEXT`, `objectKey VARCHAR(512)`, `width Int`, `height Int`, `createdAt`. Unique `(sourceId, figureKey)`.

### 2.29 CourseSource -> `course_sources`

`courseId UUID FK -> courses.id RESTRICT`, `sourceId UUID FK -> sources.id RESTRICT`, `role VARCHAR(16)`, `selectedSectionAnchors JSONB`, `createdAt`; PK `(courseId, sourceId)`, role `primary|reference`.

### 2.30 LessonCitation -> `lesson_citations`

`id UUID PK`, `lessonId UUID FK -> lessons.id RESTRICT`, `sourceId UUID FK -> sources.id RESTRICT`, `chunkId UUID FK -> source_chunks.id RESTRICT`, `pageNumber Int?`, `quote TEXT`, `verified Boolean default false`, `createdAt`. Index `(lessonId)` và `(chunkId)`.

### 2.31 CourseInterview -> `course_interviews`

`id UUID PK`, `courseId UUID UNIQUE FK -> courses.id RESTRICT`, `questionsJson JSONB default []`, `answersJson JSONB default []`, `status VARCHAR(16) default pending`, `createdAt/updatedAt TIMESTAMPTZ(3)`. `status` hợp lệ: `pending`, `completed`, `skipped`. Một khóa học tối đa một interview.

### 2.32 ShortAnswerGrade -> `short_answer_grades`

`id UUID PK`, `attemptId UUID UNIQUE FK -> quiz_attempts.id RESTRICT`, `grader VARCHAR(16)`, `calibratedScore DOUBLE PRECISION?`, `sensorConfidence DOUBLE PRECISION?`, `contradictionProb DOUBLE PRECISION?`, `misconceptionCode VARCHAR(64)?`, `keyPointChecks JSONB default []`, `escalatedToLlm Boolean default false`, `createdAt TIMESTAMPTZ(3)`. `grader` hợp lệ: `rule`, `system1`, `llm`, `cascade`. Ba score cho phép NULL và trong khoảng `[0,1]`.

### 2.33 LessonReel -> `lesson_reels`

`id UUID PK`, `lessonId UUID FK -> lessons.id RESTRICT`, `courseId UUID FK -> courses.id RESTRICT`, `contentVersion Int`, `language VARCHAR(8)`, `status VARCHAR(16) default 'pending'`, `durationMs Int?` (`>= 0`), `manifestJson JSONB?`, `createdAt/updatedAt TIMESTAMPTZ(3)`. `status` hợp lệ: `pending`, `scripting`, `synthesizing`, `ready`, `failed`. Unique `(lessonId, contentVersion, language)`. Index `(courseId)`.

### 2.34 MediaCall -> `media_calls`

`id UUID PK`, `lessonId UUID FK -> lessons.id RESTRICT`, `reelId UUID FK -> lesson_reels.id RESTRICT`, `provider VARCHAR(32)`, `voice VARCHAR(64)?`, `clipId VARCHAR(64)`, `objectKey VARCHAR(512)?`, `contentType VARCHAR(64)?`, `byteSize Int?` (`>= 0`), `durationMs Int?` (`>= 0`), `status VARCHAR(16) default 'pending'`, `createdAt/updatedAt TIMESTAMPTZ(3)`. `status` hợp lệ: `pending`, `ready`, `failed`. Unique `(reelId, clipId)`. Index `(lessonId)`. Không lưu secret của TTS provider.

## 3. Ràng buộc quan trọng

- User-owned private Course: mọi truy cap Course/Job/Approve phai kiem tra owner tren server.
- `QuestionVersion.answerKey` khong xuat hien trong QUIZ-01; chi dung sau khi QUIZ-02 cham.
- QuizAttempt, LearningEvent va cap nhat mastery lien quan dung trong transaction; replay cung user/key tra ket qua cu.
- SkillMappingVersion approved la snap-shot bat bien; mapping snapshot duoc luu tren attempt/event.
- GenerationJob dung `(userId, idempotencyKey)`; job/body co the replay cung payload cho cung user.
- Refresh token chi luu hash.
- Tutor hint event duoc ghi server-side; MVP chua co hint theo tung attempt.

## 4. Enum va chi muc theo schema

- CourseStatus: draft, awaiting_approval, generating, ready, failed, archived.
- QuestionStatus: draft, active, archived.
- QuestionType: single_choice, blank, short, match.
- MappingStatus: draft, approved, retired.
- MasteryStatus: insufficient_data, learning, proficient, needs_review.
- PolicyAction: review_skill, practice_skill, next_lesson, mini_pretest, continue_learning.
- GenerationJobStatus: queued, running, succeeded, failed, cancelled.
- TargetLevel: beginner, intermediate, advanced.
- TutorRole: user, assistant, system.
- TutorMessageKind: chat, hint.
