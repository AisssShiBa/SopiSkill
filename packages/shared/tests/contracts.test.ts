import { describe, expect, it } from "vitest";
import {
  authCredentialsSchema,
  authLoginResponseSchema,
  authMeResponseSchema,
  authRefreshResponseSchema,
  authRegisterResponseSchema,
  courseApprovalResponseSchema,
  courseDetailResponseSchema,
  courseListResponseSchema,
  courseSkillGraphResponseSchema,
  createCourseRequestSchema,
  createCourseResponseSchema,
  errorResponseSchema,
  generationAcceptedResponseSchema,
  generationJobResponseSchema,
  generationJobStatusSchema,
  generationRequestSchema,
  idempotencyKeySchema,
  learnerStateResponseSchema,
  lessonDetailResponseSchema,
  lessonListResponseSchema,
  lessonResultsResponseSchema,
  nextActionResponseSchema,
  paginationQuerySchema,
  questionListResponseSchema,
  questionPublicSchema,
  submitAttemptRequestSchema,
  submitAttemptResponseSchema,
  questionTypeSchema,
  blankPromptPayloadSchema,
  shortPromptPayloadSchema,
  matchPromptPayloadSchema,
  correctAnswerSchema,
  proposalSchema,
  createTutorSessionRequestSchema,
  sendTutorMessageRequestSchema,
  tutorSessionDetailResponseSchema,
  tutorMessageResponseSchema,
  tutorSessionPublicSchema,
  tutorMessagePublicSchema,
  lessonBlocksSchema,
  progressSchema,
  utcTimestampSchema,
  uuidSchema,
  submitAttemptResultSchema,
  updateMeRequestSchema,
  meStatsSchema,
  meStatsResponseSchema,
  notificationItemSchema,
  notificationListResponseSchema,
  knowledgeMapResponseSchema,
  reviewDueResponseSchema,
  reviewSubmitRequestSchema,
  reviewSubmitResponseSchema,
  sourceTypeSchema,
  sourceStatusSchema,
  sourceBriefSchema,
  sourceItemSchema,
  sourceUploadRequestSchema,
  sourceUploadResponseSchema,
  sourceIngestResponseSchema,
  learnerMemoryNoteSchema,
  patchLearnerMemoryRequestSchema,
  tutorVisualSchema,
  tutorStreamEventSchema,
  interviewStartResponseSchema,
  interviewAnswerRequestSchema,
  interviewAnswerResponseSchema,
  shortAnswerGradeSchema,
  REEL_AUDIO_CONTENT_TYPES,
  reelStatusSchema,
  reelJobStatusSchema,
  generateReelRequestSchema,
  generateReelResponseSchema,
  reelManifestSchema,
  getReelResponseSchema,
  reelAudioParamsSchema,
} from "../dist/index.js";

const USER = "550e8400-e29b-41d4-a716-446655440010";
const COURSE = "550e8400-e29b-41d4-a716-446655440101";
const LESSON = "550e8400-e29b-41d4-a716-446655440201";
const MAPPING = "550e8400-e29b-41d4-a716-446655440301";
const SKILL = "550e8400-e29b-41d4-a716-446655440401";
const QUESTION = "550e8400-e29b-41d4-a716-446655440501";
const QUESTION_VERSION = "550e8400-e29b-41d4-a716-446655440502";
const ATTEMPT = "550e8400-e29b-41d4-a716-446655440601";
const POLICY = "550e8400-e29b-41d4-a716-446655440701";
const JOB = "550e8400-e29b-41d4-a716-446655440801";
const TIME = "2026-11-21T08:30:00.000Z";

const question = {
  id: QUESTION,
  questionVersionId: QUESTION_VERSION,
  versionNumber: 1,
  type: "single_choice",
  prompt: "Một Node chứa những gì?",
  options: [
    { id: "option-a", text: "Dữ liệu và next" },
    { id: "option-b", text: "Chỉ số" },
  ],
};

describe("common.ts – quy ước chung", () => {
  it("chỉ nhận UUID v4 đúng dạng", () => {
    expect(uuidSchema.safeParse(USER).success).toBe(true);
    expect(uuidSchema.safeParse("course-001").success).toBe(false);
    expect(uuidSchema.safeParse("550e8400-e29b-11d4-a716-446655440010").success).toBe(false);
  });

  it("Idempotency-Key phải là UUID v4", () => {
    expect(idempotencyKeySchema.safeParse(ATTEMPT).success).toBe(true);
    expect(idempotencyKeySchema.safeParse("attempt-123").success).toBe(false);
  });

  it("timestamp phải là UTC với 3 chữ số mili-giây", () => {
    expect(utcTimestampSchema.safeParse(TIME).success).toBe(true);
    expect(utcTimestampSchema.safeParse("2026-11-21T15:30:00+07:00").success).toBe(false);
    expect(utcTimestampSchema.safeParse("2026-11-21T08:30:00Z").success).toBe(false);
  });

  it("pagination có mặc định và giới hạn", () => {
    expect(paginationQuerySchema.parse({})).toEqual({ page: 1, limit: 20 });
    expect(paginationQuerySchema.parse({ page: "2", limit: "50" })).toEqual({ page: 2, limit: 50 });
    expect(paginationQuerySchema.safeParse({ page: "0" }).success).toBe(false);
    expect(paginationQuerySchema.safeParse({ limit: "101" }).success).toBe(false);
  });

  it("error response bắt buộc code/message/details/requestId", () => {
    const error = {
      error: { code: "COURSE_NOT_FOUND", message: "Không tìm thấy khóa học", details: null, requestId: USER },
    };
    expect(errorResponseSchema.safeParse(error).success).toBe(true);
    expect(errorResponseSchema.safeParse({ ...error, stack: "secret" }).success).toBe(false);
    expect(errorResponseSchema.safeParse({ error: { ...error.error, password: "secret" } }).success).toBe(false);
  });
});

describe("auth.ts – không lộ dữ liệu nhạy cảm", () => {
  it("chấp nhận email hợp lệ và chuẩn hóa chữ thường", () => {
    const result = authCredentialsSchema.parse({ email: "  STUDENT@EXAMPLE.COM  ", password: "ExamplePassword123!" });
    expect(result.email).toBe("student@example.com");
  });

  it("không chấp nhận email lỗi hoặc mật khẩu ngắn", () => {
    expect(authCredentialsSchema.safeParse({ email: "bad", password: "ExamplePassword123!" }).success).toBe(false);
    expect(authCredentialsSchema.safeParse({ email: "student@example.com", password: "123" }).success).toBe(false);
  });

  it("giới hạn bcrypt theo 72 BYTE, không chỉ 72 ký tự", () => {
    expect(authCredentialsSchema.safeParse({ email: "student@example.com", password: "a".repeat(72) }).success).toBe(true);
    expect(authCredentialsSchema.safeParse({ email: "student@example.com", password: "á".repeat(40) }).success).toBe(false);
  });

  it("từ chối field ownerId/passwordHash/role từ request", () => {
    expect(authCredentialsSchema.safeParse({ email: "student@example.com", password: "ExamplePassword123!", role: "ADMIN" }).success).toBe(false);
  });

  it("AUTH-01 public user không chứa passwordHash", () => {
    const response = { data: { user: { id: USER, email: "student@example.com", createdAt: TIME } } };
    expect(authRegisterResponseSchema.safeParse(response).success).toBe(true);
    expect(authRegisterResponseSchema.safeParse({ data: { user: { ...response.data.user, passwordHash: "hash" } } }).success).toBe(false);
    expect(authMeResponseSchema.safeParse({ data: response.data.user }).success).toBe(true);
  });

  it("AUTH-02 login chỉ trả access token và user công khai", () => {
    const response = { data: { accessToken: "jwt", tokenType: "Bearer", expiresIn: 900, user: { id: USER, email: "student@example.com" } } };
    expect(authLoginResponseSchema.safeParse(response).success).toBe(true);
    expect(authLoginResponseSchema.safeParse({ data: { ...response.data, refreshToken: "secret" } }).success).toBe(false);
  });

  it("AUTH-03 refresh không có refreshToken trong JSON", () => {
    expect(authRefreshResponseSchema.safeParse({ data: { accessToken: "jwt2", tokenType: "Bearer", expiresIn: 900 } }).success).toBe(true);
    expect(authRefreshResponseSchema.safeParse({ data: { accessToken: "jwt2", tokenType: "Bearer", expiresIn: 900, refreshToken: "secret" } }).success).toBe(false);
  });
});

describe("course.ts – quyền sở hữu được xác định phía server", () => {
  it("chỉ nhận title và description khi tạo khóa học", () => {
    expect(createCourseRequestSchema.safeParse({ title: "Linked List" }).success).toBe(true);
    expect(createCourseRequestSchema.safeParse({ title: "" }).success).toBe(false);
    expect(createCourseRequestSchema.safeParse({ title: "Linked List", ownerId: USER }).success).toBe(false);
    expect(createCourseRequestSchema.safeParse({ title: "Linked List", status: "ready" }).success).toBe(false);
  });

  it("COURSE-01 tạo draft; COURSE-03 description có thể null", () => {
    expect(createCourseResponseSchema.safeParse({ data: { id: COURSE, title: "Linked List", description: null, status: "draft", createdAt: TIME } }).success).toBe(true);
    expect(courseDetailResponseSchema.safeParse({ data: {
      id: COURSE, title: "Linked List", description: null, status: "ready", lessonCount: 3, createdAt: TIME, updatedAt: TIME,
    } }).success).toBe(true);
  });

  it("COURSE-02 danh sách có metadata phân trang", () => {
    expect(courseListResponseSchema.safeParse({
      data: [{ id: COURSE, title: "Linked List", status: "ready", createdAt: TIME }],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    }).success).toBe(true);
  });

  it("COURSE-04, COURSE-05 phân biệt lesson summary và detail", () => {
    const summary = { id: LESSON, courseId: COURSE, title: "Node", position: 1 };
    expect(lessonListResponseSchema.safeParse({ data: [summary] }).success).toBe(true);
    expect(lessonDetailResponseSchema.safeParse({ data: { ...summary, content: "Nội dung bài học" } }).success).toBe(true);
    expect(lessonListResponseSchema.safeParse({ data: [{ ...summary, content: "Không được trả ở danh sách" }] }).success).toBe(false);
  });
});

describe("knowledge.ts – graph KC", () => {
  it("KC-01 có mapping version, skill và cạnh tiên quyết", () => {
    expect(courseSkillGraphResponseSchema.safeParse({ data: {
      courseId: COURSE, mappingVersionId: MAPPING, mappingVersionNumber: 1,
      skills: [{ id: SKILL, skillKey: "KC-01", name: "Node & Pointer" }],
      prerequisites: [],
    } }).success).toBe(true);
  });

  it("không chấp nhận thiếu mappingVersionId", () => {
    expect(courseSkillGraphResponseSchema.safeParse({ data: {
      courseId: COURSE, mappingVersionNumber: 1,
      skills: [], prerequisites: [],
    } }).success).toBe(false);
  });
  // DAG cycle, cross-course, approved version: TEST ở Backend/Algorithms, không ở đây.
});

describe("quiz.ts – không tiết lộ đáp án", () => {
  it("QUIZ-01 public question không có answerKey", () => {
    expect(questionPublicSchema.safeParse(question).success).toBe(true);
    expect(questionListResponseSchema.safeParse({ data: [question] }).success).toBe(true);
    expect(questionPublicSchema.safeParse({ ...question, answerKey: "option-a" }).success).toBe(false);
    expect(questionPublicSchema.safeParse({ ...question, explanation: "Đáp án A" }).success).toBe(false);
  });

  it("câu hỏi phải có tối thiểu 2 lựa chọn và ID option không trùng", () => {
    expect(questionPublicSchema.safeParse({ ...question, options: [question.options[0]] }).success).toBe(false);
    expect(questionPublicSchema.safeParse({ ...question, options: [question.options[0], question.options[0]] }).success).toBe(false);
  });

  it("QUIZ-02 input chỉ có questionVersionId và selectedOptionId", () => {
    const body = { questionVersionId: QUESTION_VERSION, selectedOptionId: "option-b" };
    expect(submitAttemptRequestSchema.safeParse(body).success).toBe(true);
    expect(submitAttemptRequestSchema.safeParse({ ...body, isCorrect: true }).success).toBe(false);
    expect(submitAttemptRequestSchema.safeParse({ ...body, hintsUsed: 0 }).success).toBe(false);
    expect(submitAttemptRequestSchema.safeParse({ ...body, userId: USER }).success).toBe(false);
    expect(submitAttemptRequestSchema.safeParse({ ...body, skillId: SKILL }).success).toBe(false);
  });

  it("QUIZ-02 response có bằng chứng phiên bản và mastery status hợp lệ", () => {
    const result = { attemptId: ATTEMPT, questionId: QUESTION, questionVersionId: QUESTION_VERSION,
      isCorrect: false, correctOptionId: "option-a", explanation: "Node lưu dữ liệu và con trỏ.",
      feedback: "Ôn lại Node", skill: { id: SKILL, skillKey: "KC-01", name: "Node" },
      masteryStatus: "insufficient_data", submittedAt: TIME };
    expect(submitAttemptResponseSchema.safeParse({ data: result }).success).toBe(true);
    expect(submitAttemptResponseSchema.safeParse({ data: { ...result, masteryStatus: "passed" } }).success).toBe(false);
  });
});

describe("learning.ts – trạng thái và adaptive policy", () => {
  it("LEARN-01 model MVP chỉ rule_based", () => {
    const state = { courseId: COURSE, modelType: "rule_based", modelVersion: "rule-v1", skills: [
      { skillId: SKILL, skillKey: "KC-01", name: "Node", status: "learning", updatedAt: TIME },
    ] };
    expect(learnerStateResponseSchema.safeParse({ data: state }).success).toBe(true);
    expect(learnerStateResponseSchema.safeParse({ data: { ...state, modelType: "bkt" } }).success).toBe(false);
  });

  it("ADAPT-01 trả data null nếu chưa có gợi ý", () => {
    expect(nextActionResponseSchema.safeParse({ data: null }).success).toBe(true);
  });

  it("ADAPT-01 targetSkillId có thể null", () => {
    const policy = { id: POLICY, courseId: COURSE, action: "continue_learning", targetSkillId: null,
      reasonCode: "NO_WEAK_SKILL", message: "Tiếp tục học", policyVersion: "adaptive-v1", createdAt: TIME };
    expect(nextActionResponseSchema.safeParse({ data: policy }).success).toBe(true);
    expect(nextActionResponseSchema.safeParse({ data: { ...policy, action: "invented_action" } }).success).toBe(false);
  });
});

describe("generation.ts – job khác trạng thái Course", () => {
  it("GEN-01 bắt buộc level hợp lệ và lessonCount từ 1 đến 20", () => {
    const request = { learningGoal: "Học Linked List", targetLevel: "beginner", lessonCount: 3 };
    expect(generationRequestSchema.safeParse(request).success).toBe(true);
    expect(generationRequestSchema.safeParse({ ...request, targetLevel: "expert" }).success).toBe(false);
    expect(generationRequestSchema.safeParse({ ...request, lessonCount: 21 }).success).toBe(false);
  });

  it("JobStatus không có giá trị ready của CourseStatus", () => {
    expect(generationJobStatusSchema.safeParse("queued").success).toBe(true);
    expect(generationJobStatusSchema.safeParse("ready").success).toBe(false);
  });

  it("GEN-01 accepted có jobStatus queued, courseStatus generating", () => {
    expect(generationAcceptedResponseSchema.safeParse({ data: {
      courseId: COURSE, jobId: JOB, jobStatus: "queued", courseStatus: "generating",
    } }).success).toBe(true);
  });

  it("GEN-02 khi chưa hoàn thành có thể chưa có finishedAt", () => {
    const invalidCitation = { jobId: JOB, courseId: COURSE, status: "failed", errorCode: "INVALID_CITATION" };
    expect(generationJobResponseSchema.safeParse({ data: invalidCitation }).success).toBe(true);
    expect(generationJobResponseSchema.safeParse({ data: { ...invalidCitation, status: "running" } }).success).toBe(false);
    expect(generationJobResponseSchema.safeParse({ data: { ...invalidCitation, errorCode: "provider internals" } }).success).toBe(false);
    expect(generationJobResponseSchema.safeParse({ data: {
      jobId: JOB, courseId: COURSE, status: "running", progress: null,
    } }).success).toBe(true);
    expect(generationJobResponseSchema.safeParse({ data: {
      jobId: JOB, courseId: COURSE, status: "succeeded", progress: 100, finishedAt: TIME,
    } }).success).toBe(true);
  });

  it("GEN-03 chỉ approve thành ready", () => {
    expect(courseApprovalResponseSchema.safeParse({ data: {
      courseId: COURSE, status: "ready", approvedMappingVersionId: MAPPING,
    } }).success).toBe(true);
    expect(courseApprovalResponseSchema.safeParse({ data: {
      courseId: COURSE, status: "draft", approvedMappingVersionId: MAPPING,
    } }).success).toBe(false);
  });
});

describe("W7 – tutor, displayName, blocks và progress contracts", () => {
  it("AUTH fallback tương thích: displayName tùy chọn và response cũ vẫn hợp lệ", () => {
    const oldUser = { id: USER, email: "student@example.com", createdAt: TIME };
    expect(authMeResponseSchema.safeParse({ data: oldUser }).success).toBe(true);
    expect(authMeResponseSchema.safeParse({
      data: { ...oldUser, displayName: "Nguyen" },
    }).success).toBe(true);
    expect(authMeResponseSchema.safeParse({
      data: { ...oldUser, displayName: "N".repeat(81) },
    }).success).toBe(false);
  });

  it("TUTOR-01 request tạo phiên strict và lessonId tùy chọn", () => {
    expect(createTutorSessionRequestSchema.safeParse({}).success).toBe(true);
    expect(createTutorSessionRequestSchema.safeParse({ lessonId: LESSON }).success).toBe(true);
    expect(createTutorSessionRequestSchema.safeParse({ lessonId: LESSON, userId: USER }).success).toBe(false);
  });

  it("TUTOR-02/TUTOR-03 public response từ chối role system và field đáp án", () => {
    const message = { role: "assistant", kind: "hint", content: "Hãy xác định con trỏ next.", createdAt: TIME };
    expect(tutorMessagePublicSchema.safeParse(message).success).toBe(true);
    expect(tutorMessagePublicSchema.safeParse({ ...message, role: "system" }).success).toBe(false);
    expect(tutorMessagePublicSchema.safeParse({ ...message, answerKey: "option-a" }).success).toBe(false);
    expect(tutorMessagePublicSchema.safeParse({ ...message, correctOptionId: "option-a" }).success).toBe(false);
  });

  it("TUTOR-03 content trim, min 1, max 2000 và strict", () => {
    expect(sendTutorMessageRequestSchema.safeParse({ content: "  Xin gợi ý  " }).success).toBe(true);
    expect(sendTutorMessageRequestSchema.safeParse({ content: "" }).success).toBe(false);
    expect(sendTutorMessageRequestSchema.safeParse({ content: "x".repeat(2001) }).success).toBe(false);
    expect(sendTutorMessageRequestSchema.safeParse({ content: "Xin gợi ý", hintsUsed: 3 }).success).toBe(false);
  });

  it("Tutor response và session detail strict; không chứa answerKey/explanation", () => {
    const assistant = { role: "assistant", kind: "chat", content: "Bạn thử phân tích từng phần.", createdAt: TIME };
    const user = { role: "user", kind: "chat", content: "Bài này gồm gì?", createdAt: TIME };
    expect(tutorMessageResponseSchema.safeParse({
      data: { userMessage: user, assistantMessage: assistant },
    }).success).toBe(true);
    expect(tutorMessageResponseSchema.safeParse({
      data: { userMessage: user, assistantMessage: { ...assistant, answerKey: "option-a" } },
    }).success).toBe(false);

    const session = { id: USER, courseId: COURSE, title: null, createdAt: TIME, updatedAt: TIME };
    expect(tutorSessionPublicSchema.safeParse(session).success).toBe(true);
    expect(tutorSessionDetailResponseSchema.safeParse({
      data: { session, messages: [user, assistant] },
    }).success).toBe(true);
  });

  it("lesson blocks tuân thủ section, takeaway và terms; blocks vượt giới hạn bị chặn", () => {
    const valid = {
      sections: [{ heading: "Node", body: "Node lưu dữ liệu và con trỏ next." }],
      takeaway: "Nhớ cấu trúc Node.",
      terms: [{ term: "next", definition: "Con trỏ tới Node kế tiếp." }],
    };
    expect(lessonBlocksSchema.safeParse(valid).success).toBe(true);
    expect(lessonBlocksSchema.safeParse({
      ...valid,
      sections: [{ heading: "H".repeat(201), body: "Nội dung" }],
    }).success).toBe(false);
    expect(lessonBlocksSchema.safeParse({
      sections: Array.from({ length: 21 }, (_, index) => ({
        heading: `Mục ${index + 1}`, body: "Nội dung",
      })),
      takeaway: "Tóm tắt",
      terms: [],
    }).success).toBe(false);
  });

  it("progress và lesson/course response cũ vẫn tương thích", () => {
    expect(progressSchema.safeParse({ completed: 2, total: 3, percent: 67 }).success).toBe(true);
    expect(progressSchema.safeParse({ completed: 4, total: 3, percent: 101 }).success).toBe(false);
    expect(courseListResponseSchema.safeParse({
      data: [{ id: COURSE, title: "Linked List", status: "ready", createdAt: TIME }],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    }).success).toBe(true);
    expect(courseDetailResponseSchema.safeParse({ data: {
      id: COURSE, title: "Linked List", description: null, status: "ready",
      lessonCount: 3, createdAt: TIME, updatedAt: TIME,
      progress: { completed: 1, total: 3, percent: 33 }, resumeLessonId: LESSON,
    } }).success).toBe(true);
  });
});

describe("W8 – multi-type quiz và Proposal contracts", () => {
  it("questionType accepts only single_choice, blank, short, match", () => {
    expect(questionTypeSchema.safeParse("single_choice").success).toBe(true);
    expect(questionTypeSchema.safeParse("blank").success).toBe(true);
    expect(questionTypeSchema.safeParse("short").success).toBe(true);
    expect(questionTypeSchema.safeParse("match").success).toBe(true);
    expect(questionTypeSchema.safeParse("essay").success).toBe(false);
  });

  it("single_choice request/response/public cũ vẫn parse", () => {
    expect(questionPublicSchema.safeParse(question).success).toBe(true);
    expect(submitAttemptRequestSchema.safeParse({
      questionVersionId: QUESTION_VERSION,
      selectedOptionId: "option-b",
    }).success).toBe(true);
    expect(submitAttemptResponseSchema.safeParse({ data: {
      attemptId: ATTEMPT,
      questionId: QUESTION,
      questionVersionId: QUESTION_VERSION,
      isCorrect: false,
      correctOptionId: "option-a",
      explanation: "Node lưu dữ liệu.",
      feedback: "Ôn lại",
      skill: { id: SKILL, skillKey: "KC-01", name: "Node" },
      masteryStatus: "learning",
      submittedAt: TIME,
    } }).success).toBe(true);
  });

  it("các nhánh public mới parse đúng và từ chối answerPayload/field đáp án", () => {
    const base = { id: QUESTION, questionVersionId: QUESTION_VERSION, versionNumber: 1, prompt: "Điền chỗ trống" };
    const blank = { ...base, type: "blank", promptPayload: { template: "Node có ___", blankCount: 1 } };
    expect(questionPublicSchema.safeParse(blank).success).toBe(true);
    expect(questionPublicSchema.safeParse({ ...blank, answerPayload: { answers: [["con trỏ"]] } }).success).toBe(false);
    expect(questionPublicSchema.safeParse({ ...blank, answerKey: "con trỏ" }).success).toBe(false);

    const short = { ...base, type: "short", promptPayload: { maxLength: 500 } };
    expect(questionPublicSchema.safeParse(short).success).toBe(true);
    expect(questionPublicSchema.safeParse({ ...short, correctOptionId: "option-a" }).success).toBe(false);

    const match = {
      ...base,
      type: "match",
      promptPayload: {
        left: [{ id: "l1", text: "Node" }, { id: "l2", text: "Head" }],
        right: [{ id: "r1", text: "Con trỏ" }, { id: "r2", text: "Nút đầu" }],
      },
    };
    expect(questionPublicSchema.safeParse(match).success).toBe(true);
  });

  it("submitAttemptRequest multi-type strict và giới hạn đúng", () => {
    expect(submitAttemptRequestSchema.safeParse({
      questionVersionId: QUESTION_VERSION,
      answer: { type: "blank", values: ["con trỏ"] },
    }).success).toBe(true);
    expect(submitAttemptRequestSchema.safeParse({
      questionVersionId: QUESTION_VERSION,
      answer: { type: "blank", values: [] },
    }).success).toBe(false);
    expect(submitAttemptRequestSchema.safeParse({
      questionVersionId: QUESTION_VERSION,
      answer: { type: "short", text: "x".repeat(501) },
    }).success).toBe(false);
    expect(submitAttemptRequestSchema.safeParse({
      questionVersionId: QUESTION_VERSION,
      answer: { type: "match", pairs: [{ leftId: "l1", rightId: "r1" }] },
    }).success).toBe(false);
    expect(submitAttemptRequestSchema.safeParse({
      questionVersionId: QUESTION_VERSION,
      answer: { type: "blank", values: ["con trỏ"], isCorrect: true },
    }).success).toBe(false);
  });

  it("prompt và correct answer payload tuân thủ giới hạn", () => {
    expect(blankPromptPayloadSchema.safeParse({ template: "A ___ B", blankCount: 10 }).success).toBe(true);
    expect(blankPromptPayloadSchema.safeParse({ template: "A B", blankCount: 1 }).success).toBe(false);
    expect(shortPromptPayloadSchema.safeParse({ maxLength: 500 }).success).toBe(true);
    expect(shortPromptPayloadSchema.safeParse({ maxLength: 501 }).success).toBe(false);
    expect(matchPromptPayloadSchema.safeParse({
      left: [{ id: "l1", text: "A" }, { id: "l2", text: "B" }],
      right: [{ id: "r1", text: "1" }, { id: "r2", text: "2" }],
    }).success).toBe(true);
    expect(correctAnswerSchema.safeParse({ type: "short", text: "Node" }).success).toBe(true);
  });

  it("proposal strict và course approval nhận ready/generating", () => {
    expect(proposalSchema.safeParse({
      lessons: [{ position: 1, title: "Node", summary: "Cấu trúc cơ bản" }],
      skills: [{ skillKey: "KC-01", name: "Node", prerequisites: [] }],
    }).success).toBe(true);
    expect(proposalSchema.safeParse({
      lessons: [{ position: 0, title: "Node", summary: "Sai vị trí" }],
      skills: [],
    }).success).toBe(false);
    expect(courseApprovalResponseSchema.safeParse({ data: {
      courseId: COURSE, status: "ready", approvedMappingVersionId: MAPPING,
    } }).success).toBe(true);
    expect(courseApprovalResponseSchema.safeParse({ data: {
      courseId: COURSE, status: "generating", approvedMappingVersionId: MAPPING,
      lessonProgress: { ready: 1, total: 3 },
    } }).success).toBe(true);
  });

  it("GEN-02 cũ không có proposal vẫn parse và response có proposal cũng strict", () => {
    expect(generationJobResponseSchema.safeParse({ data: {
      jobId: JOB, courseId: COURSE, status: "running", progress: 25,
    } }).success).toBe(true);
    expect(generationJobResponseSchema.safeParse({ data: {
      jobId: JOB, courseId: COURSE, status: "succeeded", progress: 100,
      proposal: {
        lessons: [{ position: 1, title: "Node", summary: "Tóm tắt" }],
        skills: [{ skillKey: "KC-01", name: "Node", prerequisites: [] }],
      },
    } }).success).toBe(true);
  });
});

describe("W10 Wave 2 – knowledge map và review contracts", () => {
  it("knowledge-map hợp lệ, thiếu field bị từ chối và pHat/retrievability trong khoảng", () => {
    const skill = {
      skillId: SKILL,
      skillKey: "KC-01",
      name: "Node",
      courseId: COURSE,
      description: null, prerequisiteSkillIds: [],
      quizQuestions: [{ lessonId: LESSON, questionVersionId: QUESTION_VERSION }],
      pHat: 0.75,
      retrievability: 0.6,
      masteryStatus: "learning",
      lastReviewAt: TIME,
      nextDueAt: TIME,
      openMistakes: [{
        questionVersionId: QUESTION_VERSION,
        occurrenceCount: 2,
        lastWrongAt: TIME,
      }],
    };
    const response = {
      data: {
        courseId: COURSE,
        modelType: "bayesian_fsrs6",
        modelVersion: "bayesian-fsrs6-v1",
        skills: [skill],
      },
    };
    expect(knowledgeMapResponseSchema.safeParse(response).success).toBe(true);
    const leaked = { ...skill.quizQuestions[0], answerKey: "secret" };
    expect(knowledgeMapResponseSchema.safeParse({ data: { ...response.data,
      skills: [{ ...skill, quizQuestions: [leaked] }] } }).success).toBe(false);
    expect(knowledgeMapResponseSchema.safeParse({ data: { ...response.data, skills: [{ ...skill, pHat: 1.1 }] } }).success).toBe(false);
    expect(knowledgeMapResponseSchema.safeParse({ data: { ...response.data, skills: [{ ...skill, retrievability: undefined }] } }).success).toBe(false);
    expect(knowledgeMapResponseSchema.safeParse({ data: { ...response.data, skills: [{ ...skill, extra: "secret" }] } }).success).toBe(false);
  });

  it("learnerState cũ rule_based và model Bayesian mới đều parse", () => {
    const base = { courseId: COURSE, modelVersion: "rule-v1", skills: [] };
    expect(learnerStateResponseSchema.safeParse({ data: { ...base, modelType: "rule_based" } }).success).toBe(true);
    expect(learnerStateResponseSchema.safeParse({ data: { ...base, modelType: "bayesian_fsrs6", modelVersion: "bayesian-fsrs6-v1" } }).success).toBe(true);
  });

  it("review due strict không chứa answerKey/correctOptionId/isCorrect/explanation", () => {
    const card = {
      cardId: ATTEMPT,
      skillId: SKILL,
      skillName: "Node",
      state: "review",
      dueAt: TIME,
      stability: 3.5,
      difficulty: 5,
      question,
    };
    expect(reviewDueResponseSchema.safeParse({
      data: [card],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    }).success).toBe(true);
    for (const secretField of ["answerKey", "correctOptionId", "isCorrect", "explanation", "__SECRET_ANSWER__"]) {
      expect(reviewDueResponseSchema.safeParse({
        data: [{ ...card, question: { ...question, [secretField]: "__SECRET_ANSWER__" } }],
        meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
      }).success).toBe(false);
    }
  });

  it("submit request strict, duration giới hạn và rating chỉ nhận enum", () => {
    expect(reviewSubmitRequestSchema.safeParse({
      answer: { selectedOptionId: "option-b" },
      durationMs: 2500,
      hintMode: "two_try",
    }).success).toBe(true);
    expect(reviewSubmitRequestSchema.safeParse({
      answer: { selectedOptionId: "option-b" },
      durationMs: 3_600_001,
    }).success).toBe(false);
    expect(reviewSubmitRequestSchema.safeParse({
      answer: { selectedOptionId: "option-b" },
      correct: true,
    }).success).toBe(false);
    expect(reviewSubmitResponseSchema.safeParse({
      data: {
        correct: true,
        rating: "easy",
        nextDueAt: TIME,
        stability: 4,
        difficulty: 4.5,
        scheduledDays: 7,
        mistakeResolved: true,
      },
    }).success).toBe(true);
    expect(reviewSubmitResponseSchema.safeParse({
      data: {
        correct: true,
        rating: "perfect",
        nextDueAt: TIME,
        stability: 4,
        difficulty: 4.5,
        scheduledDays: 7,
        mistakeResolved: true,
      },
    }).success).toBe(false);
  });

  it("pagination review limit > 100 bị từ chối", () => {
    expect(reviewDueResponseSchema.safeParse({
      data: [],
      meta: { page: 1, limit: 101, total: 0, totalPages: 0 },
    }).success).toBe(false);
  });
});

describe("W9 Wave 1 – quiz, auth, GenUI và profile contracts", () => {
  it("submit request giữ tương thích và kiểm tra duration/hint strict", () => {
    const old = { questionVersionId: QUESTION_VERSION, selectedOptionId: "option-b" };
    expect(submitAttemptRequestSchema.safeParse(old).success).toBe(true);
    expect(submitAttemptRequestSchema.safeParse({ ...old, durationMs: 1500, hintMode: "two_try" }).success).toBe(true);
    expect(submitAttemptRequestSchema.safeParse({ ...old, durationMs: -1 }).success).toBe(false);
    expect(submitAttemptRequestSchema.safeParse({ ...old, durationMs: 3_600_001 }).success).toBe(false);
    expect(submitAttemptRequestSchema.safeParse({ ...old, durationMs: 1.5 }).success).toBe(false);
    expect(submitAttemptRequestSchema.safeParse({ ...old, hintMode: "three_try" }).success).toBe(false);
  });

  it("bất biến solutionRevealed=false không lộ đáp án", () => {
    const hidden = {
      attemptId: ATTEMPT,
      questionId: QUESTION,
      questionVersionId: QUESTION_VERSION,
      isCorrect: false,
      correctOptionId: null,
      explanation: null,
      feedback: "Gợi ý",
      skill: { id: SKILL, skillKey: "KC-01", name: "Node" },
      masteryStatus: "learning",
      questionType: "single_choice",
      attemptNumber: 1,
      solutionRevealed: false,
      submittedAt: TIME,
    };
    expect(submitAttemptResultSchema.safeParse(hidden).success).toBe(true);
    expect(submitAttemptResultSchema.safeParse({ ...hidden, correctOptionId: "option-a" }).success).toBe(false);
    expect(submitAttemptResultSchema.safeParse({ ...hidden, correctAnswer: { type: "short", text: "Node" } }).success).toBe(false);
    expect(submitAttemptResultSchema.safeParse({ ...hidden, explanation: "Đáp án" }).success).toBe(false);

    expect(submitAttemptResultSchema.safeParse({
      ...hidden,
      isCorrect: false,
      correctOptionId: "option-a",
      explanation: "Đáp án chuẩn",
      solutionRevealed: true,
    }).success).toBe(true);
  });

  it("thiếu solutionRevealed áp dụng quy tắc cũ cho single_choice", () => {
    const legacy = {
      attemptId: ATTEMPT, questionId: QUESTION, questionVersionId: QUESTION_VERSION,
      isCorrect: false, correctOptionId: "option-a", explanation: "Đáp án",
      feedback: "Ôn lại", skill: { id: SKILL, skillKey: "KC-01", name: "Node" },
      masteryStatus: "learning", questionType: "single_choice", submittedAt: TIME,
    };
    expect(submitAttemptResultSchema.safeParse(legacy).success).toBe(true);
    expect(submitAttemptResultSchema.safeParse({ ...legacy, correctOptionId: null }).success).toBe(false);
  });

  it("updateMe chỉ nhận displayName đã trim và đúng giới hạn", () => {
    expect(updateMeRequestSchema.parse({ displayName: "  Nguyễn Hữu  " }).displayName).toBe("Nguyễn Hữu");
    expect(updateMeRequestSchema.safeParse({ displayName: "N".repeat(80) }).success).toBe(true);
    expect(updateMeRequestSchema.safeParse({ displayName: "" }).success).toBe(false);
    expect(updateMeRequestSchema.safeParse({ displayName: "   " }).success).toBe(false);
    expect(updateMeRequestSchema.safeParse({ displayName: "N".repeat(81) }).success).toBe(false);
    expect(updateMeRequestSchema.safeParse({ displayName: "Nguyen", email: "other@example.com" }).success).toBe(false);
  });

  it("lesson blocks cũ và codeExamples/plots hợp lệ vẫn parse", () => {
    const old = {
      sections: [{ heading: "Node", body: "Nội dung" }],
      takeaway: "Tóm tắt",
      terms: [],
    };
    expect(lessonBlocksSchema.safeParse(old).success).toBe(true);
    expect(lessonBlocksSchema.safeParse({
      ...old,
      codeExamples: [{ title: "Ví dụ", language: "ts", code: "const x = 1;" }],
      plots: [{
        title: "Parabol",
        expression: "a*x^2",
        xRange: [-4, 4],
        params: [{ name: "a", min: -3, max: 3, step: 0.5, defaultValue: 1 }],
      }],
    }).success).toBe(true);
  });

  it("phòng thủ expression và giới hạn plots", () => {
    const base = {
      sections: [{ heading: "Node", body: "Nội dung" }],
      takeaway: "Tóm tắt",
      terms: [],
    };
    for (const expression of ["eval(1)", "constructor(1)", "1;alert(1)", "a[0]", "a`x`"]) {
      expect(lessonBlocksSchema.safeParse({
        ...base,
        plots: [{ title: "Test", expression, xRange: [-1, 1] }],
      }).success).toBe(false);
    }
    expect(lessonBlocksSchema.safeParse({
      ...base,
      plots: [{ title: "Sai", expression: "x", xRange: [2, -2] }],
    }).success).toBe(false);
    expect(lessonBlocksSchema.safeParse({
      ...base,
      plots: [{ title: "Sai", expression: "x", xRange: [-2, 2], params: [{ name: "a", min: 0, max: 2, defaultValue: 3 }] }],
    }).success).toBe(false);
    expect(lessonBlocksSchema.safeParse({
      ...base,
      plots: [{ title: "Sai", expression: "x", xRange: [-2, 2], params: [
        { name: "a", min: 0, max: 2, defaultValue: 1 },
        { name: "a", min: 0, max: 2, defaultValue: 1 },
      ] }],
    }).success).toBe(false);
  });

  it("meStats và notification strict parse dữ liệu hợp lệ", () => {
    expect(meStatsSchema.safeParse({
      streakDays: 5, totalXp: 420, accuracyPercent: 86, totalAttempts: 14,
      milestonesEarned: 2, milestonesTotal: 4,
      weekActivity: [{ date: "2026-12-22", dayOfWeek: 2, xpEarned: 90, isToday: true }],
      milestones: [{ id: "m1", title: "Hoàn thành", earned: true }],
    }).success).toBe(true);
    expect(meStatsSchema.safeParse({
      streakDays: 5, totalXp: 420, accuracyPercent: 101,
      milestonesEarned: 2, milestonesTotal: 4, weekActivity: [], milestones: [],
    }).success).toBe(false);

    const notification = {
      id: "99999999-9999-4999-8999-999999999901",
      kind: "review_due",
      title: "Cần ôn lại",
      body: "Hãy ôn KC-01",
      actionUrl: "/review",
      readAt: null,
      createdAt: TIME,
    };
    expect(notificationItemSchema.safeParse(notification).success).toBe(true);
    expect(notificationItemSchema.safeParse({ ...notification, kind: "other" }).success).toBe(false);
    expect(notificationItemSchema.safeParse({ ...notification, actionUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(notificationItemSchema.safeParse({ ...notification, actionUrl: "https://evil.example" }).success).toBe(false);
    expect(notificationListResponseSchema.safeParse({
      data: [notification],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    }).success).toBe(true);
  });

  it("GEN-02 cũ và mới đều parse", () => {
    expect(generationJobResponseSchema.safeParse({ data: {
      jobId: JOB, courseId: COURSE, status: "running",
    } }).success).toBe(true);
    expect(generationJobResponseSchema.safeParse({ data: {
      jobId: JOB, courseId: COURSE, status: "running",
      phase: "lessons_rolling", lessonProgress: { ready: 1, total: 3 },
      proposal: { lessons: [{ position: 1, title: "Node", summary: "Tóm tắt" }],
        skills: [{ skillKey: "KC-01", name: "Node", prerequisites: [] }] },
    } }).success).toBe(true);
  });
});

describe("W11 Wave 3 – Sources, Memory và SSE", () => {
  it("source upload hợp lệ và enum/dung lượng bị chặn", () => {
    expect(sourceTypeSchema.safeParse("pdf").success).toBe(true);
    expect(sourceTypeSchema.safeParse("exe").success).toBe(false);
    expect(sourceStatusSchema.safeParse("ready").success).toBe(true);
    expect(sourceUploadRequestSchema.safeParse({
      title: "Giáo trình", sourceType: "pdf", byteSize: 26_214_400,
    }).success).toBe(true);
    expect(sourceUploadRequestSchema.safeParse({
      title: "Quá lớn", sourceType: "pdf", byteSize: 26_214_401,
    }).success).toBe(false);
  });

  it("briefJson sections và source public DTO không lọt objectKey/sha256", () => {
    expect(sourceBriefSchema.safeParse({
      summary: "Tóm tắt",
      sections: [{ anchor: "chuong-1", title: "Chương 1", pageStart: 1, pageEnd: 3 }],
    }).success).toBe(true);
    expect(sourceBriefSchema.safeParse({
      summary: "Thiếu anchor",
      sections: [{ title: "Chương 1", pageStart: 1 }],
    }).success).toBe(false);

    const publicSource = {
      id: COURSE, title: "Nguồn công khai", sourceType: "pdf",
      status: "ready", isPublic: true, createdAt: TIME,
    };
    expect(sourceItemSchema.safeParse(publicSource).success).toBe(true);
    expect(sourceItemSchema.safeParse({ ...publicSource, objectKey: "private.pdf" }).success).toBe(false);
    expect(sourceItemSchema.safeParse({ ...publicSource, sha256: "a".repeat(64) }).success).toBe(false);
  });

  it("PATCH memory strict, từ chối rỗng và nội dung quá dài", () => {
    expect(patchLearnerMemoryRequestSchema.safeParse({ enabled: false }).success).toBe(true);
    expect(patchLearnerMemoryRequestSchema.safeParse({}).success).toBe(false);
    expect(patchLearnerMemoryRequestSchema.safeParse({ content: "x".repeat(281) }).success).toBe(false);
    expect(patchLearnerMemoryRequestSchema.safeParse({ enabled: true, extra: true }).success).toBe(false);
  });

  it("learner memory khớp mẫu FE và source response/ingest hợp lệ", () => {
    expect(learnerMemoryNoteSchema.safeParse({
      id: USER, courseId: COURSE, layer: "course_pattern",
      origin: "system_inferred", content: "Thích ví dụ trực quan",
      confidence: 0.8, enabled: true, userLocked: false, createdAt: TIME, updatedAt: TIME,
    }).success).toBe(true);
    expect(sourceUploadResponseSchema.safeParse({
      data: { sourceId: COURSE, uploadUrl: "https://example.com/upload", objectKey: "sources/test.pdf" },
    }).success).toBe(true);
    expect(sourceIngestResponseSchema.safeParse({
      data: { sourceId: COURSE, status: "ingesting", jobId: JOB },
    }).success).toBe(true);
  });

  it("selectedSectionAnchors yêu cầu sourceId", () => {
    expect(generationRequestSchema.safeParse({
      learningGoal: "Học Node", targetLevel: "beginner", lessonCount: 3,
      selectedSectionAnchors: ["chuong-1"],
    }).success).toBe(false);
    expect(generationRequestSchema.safeParse({
      learningGoal: "Học Node", targetLevel: "beginner", lessonCount: 3,
      sourceId: COURSE, selectedSectionAnchors: ["chuong-1"],
    }).success).toBe(true);
  });

  it("từng loại SSE parse đúng và union ngoài loại bị từ chối", () => {
    const message = {
      role: "assistant", kind: "chat", content: "Xin chào",
      createdAt: TIME,
    };
    expect(tutorStreamEventSchema.safeParse({ id: 1, type: "meta", kind: "chat" }).success).toBe(true);
    expect(tutorStreamEventSchema.safeParse({ id: 2, type: "delta", delta: "Xin " }).success).toBe(true);
    expect(tutorStreamEventSchema.safeParse({
      id: 3, type: "visual",
      visual: { type: "plot", title: "Đồ thị", expression: "x", xRange: [-1, 1] },
    }).success).toBe(true);
    expect(tutorStreamEventSchema.safeParse({ id: 4, type: "done", message }).success).toBe(true);
    expect(tutorStreamEventSchema.safeParse({
      id: 5, type: "error",
      error: { code: "REQUEST_FAILED", message: "Lỗi", details: null, requestId: USER },
    }).success).toBe(true);
    expect(tutorStreamEventSchema.safeParse({ id: 6, type: "unknown", delta: "x" }).success).toBe(false);
  });

  it("tutorVisual plot/code/diagram và figures/citations optional", () => {
    expect(tutorVisualSchema.safeParse({ type: "plot", title: "Đồ thị", expression: "x", xRange: [-1, 1] }).success).toBe(true);
    expect(tutorVisualSchema.safeParse({ type: "code", title: "Ví dụ", language: "typescript", code: "const x = 1;" }).success).toBe(true);
    expect(tutorVisualSchema.safeParse({ type: "diagram", title: "Sơ đồ", content: "A -> B" }).success).toBe(true);
    const oldLesson = {
      sections: [{ heading: "Node", body: "Nội dung" }],
      takeaway: "Ghi nhớ",
      terms: [],
    };
    expect(lessonBlocksSchema.safeParse(oldLesson).success).toBe(true);
    expect(lessonBlocksSchema.safeParse({
      ...oldLesson,
      figures: [{ sourceId: COURSE, figureId: "fig-1", caption: "Hình" }],
      citations: [{ sourceTitle: "Giáo trình", pageNumber: 3, quote: "Trích dẫn" }],
    }).success).toBe(true);
  });

  it("sentinel đáp án bị từ chối trong SSE và source DTO", () => {
    const sentinel = "__SECRET_ANSWER__";
    for (const field of ["answerKey", "correctOptionId", "answerPayload", "explanation"]) {
      expect(tutorStreamEventSchema.safeParse({
        id: 2, type: "delta", delta: "x", [field]: sentinel,
      }).success).toBe(false);
      expect(tutorStreamEventSchema.safeParse({
        id: 4, type: "done",
        message: {
          role: "assistant", kind: "chat", content: "x", createdAt: TIME, [field]: sentinel,
        },
      }).success).toBe(false);
      expect(sourceItemSchema.safeParse({
        id: COURSE, title: "Nguồn", sourceType: "pdf", status: "ready",
        createdAt: TIME, [field]: sentinel,
      }).success).toBe(false);
    }
  });

  it("figures tối đa 20 và citations quote tối đa 500", () => {
    const base = {
      sections: [{ heading: "Node", body: "Nội dung" }],
      takeaway: "Ghi nhớ",
      terms: [],
    };
    expect(lessonBlocksSchema.safeParse({
      ...base,
      figures: Array.from({ length: 21 }, (_, i) => ({ sourceId: COURSE, figureId: `fig-${i}`, caption: "Hình" })),
    }).success).toBe(false);
    expect(lessonBlocksSchema.safeParse({
      ...base,
      citations: [{ sourceTitle: "Nguồn", quote: "x".repeat(501) }],
    }).success).toBe(false);
  });
});

describe("W12 Wave 4 – Interview và Short-Answer Grade", () => {
  it("interview start trả 3–5 câu hỏi strict và giới hạn prompt", () => {
    const questions = Array.from({ length: 3 }, (_, i) => ({
      id: i === 0 ? QUESTION : i === 1 ? ATTEMPT : POLICY,
      prompt: `Câu hỏi ${i + 1}`,
    }));
    expect(interviewStartResponseSchema.safeParse({ data: { questions } }).success).toBe(true);
    expect(interviewStartResponseSchema.safeParse({
      data: {
        questions: questions.map((q, i) => ({
          ...q,
          kind: i === 1 ? "multi" : "single",
          choices: ["Lựa chọn A", "Lựa chọn B", "Lựa chọn C"],
        })),
      },
    }).success).toBe(true);
    expect(interviewStartResponseSchema.safeParse({
      data: {
        questions: questions.map(q => ({ ...q, choices: ["Chỉ một lựa chọn"] })),
      },
    }).success).toBe(false);
    expect(interviewStartResponseSchema.safeParse({
      data: { questions: [{ id: QUESTION, prompt: "x".repeat(501) }] },
    }).success).toBe(false);
    expect(interviewStartResponseSchema.safeParse({
      data: { questions: [...questions, { id: USER, prompt: "Thêm" }].slice(0, 1) },
    }).success).toBe(false);
    expect(interviewStartResponseSchema.safeParse({
      data: { questions, answerKey: "__SECRET_ANSWER__" },
    }).success).toBe(false);
  });

  it("interview answer tối đa 5 câu, text tối đa 500 và field thừa bị chặn", () => {
    expect(interviewAnswerRequestSchema.safeParse({
      answers: [{ questionId: QUESTION, text: "Trả lời ngắn" }],
    }).success).toBe(true);
    expect(interviewAnswerRequestSchema.safeParse({
      answers: [{ questionId: QUESTION, text: "x".repeat(501) }],
    }).success).toBe(false);
    expect(interviewAnswerRequestSchema.safeParse({
      answers: [{ questionId: QUESTION, text: "ok", ownerId: USER }],
    }).success).toBe(false);
    expect(interviewAnswerRequestSchema.safeParse({ answers: [], skip: true }).success).toBe(true);
    expect(interviewAnswerRequestSchema.safeParse({ answers: [] }).success).toBe(false);
  });

  it("interview answer response chỉ nhận completed hoặc skipped", () => {
    expect(interviewAnswerResponseSchema.safeParse({ data: { status: "completed" } }).success).toBe(true);
    expect(interviewAnswerResponseSchema.safeParse({ data: { status: "skipped" } }).success).toBe(true);
    expect(interviewAnswerResponseSchema.safeParse({ data: { status: "pending" } }).success).toBe(false);
  });

  it("short answer grade khớp enum và score 0–1", () => {
    const grade = {
      id: ATTEMPT,
      attemptId: ATTEMPT,
      grader: "cascade",
      calibratedScore: 0.75,
      sensorConfidence: 0.9,
      contradictionProb: 0.1,
      misconceptionCode: "mis-node-pointer",
      keyPointChecks: [{ label: "Nêu con trỏ", matched: true }],
      escalatedToLlm: true,
      createdAt: TIME,
    };
    expect(shortAnswerGradeSchema.safeParse(grade).success).toBe(true);
    expect(shortAnswerGradeSchema.safeParse({ ...grade, grader: "human" }).success).toBe(false);
    expect(shortAnswerGradeSchema.safeParse({ ...grade, calibratedScore: 1.01 }).success).toBe(false);
    expect(shortAnswerGradeSchema.safeParse({ ...grade, sensorConfidence: -0.01 }).success).toBe(false);
  });

  it("legacy response và sentinel đáp án vẫn tương thích không lộ lời giải", () => {
    const legacy = {
      attemptId: ATTEMPT,
      questionId: QUESTION,
      questionVersionId: QUESTION_VERSION,
      isCorrect: false,
      correctOptionId: "option-a",
      explanation: "Đáp án",
      feedback: "Ôn lại",
      skill: { id: SKILL, skillKey: "KC-01", name: "Node" },
      masteryStatus: "learning",
      submittedAt: TIME,
    };
    expect(submitAttemptResultSchema.safeParse(legacy).success).toBe(true);
    expect(submitAttemptResultSchema.safeParse({
      ...legacy,
      solutionRevealed: false,
      correctOptionId: "option-a",
      correctAnswer: { type: "short", text: "__SECRET_ANSWER__" },
      explanation: "__SECRET_ANSWER__",
    }).success).toBe(false);
  });
});

describe("W13 Wave 5 – Narrated Reel contracts", () => {
  const REEL = "550e8400-e29b-41d4-a716-446655440901";
  const validManifest = {
    version: 1,
    language: "vi" as const,
    durationMs: 4200,
    scenes: [
      {
        id: "scene-1",
        type: "title_card",
        startMs: 0,
        endMs: 4200,
        clipId: "clip_01-intro",
        text: "Xin chào bài học",
        words: [
          { word: "Xin", startMs: 0, endMs: 500 },
          { word: "chào", startMs: 500, endMs: 1100 },
        ],
      },
    ],
  };

  it("reel status, generate request/response và get response parse hợp lệ và chặn field thừa", () => {
    expect(reelStatusSchema.safeParse("none").success).toBe(true);
    expect(reelStatusSchema.safeParse("ready").success).toBe(true);
    expect(reelStatusSchema.safeParse("scripting").success).toBe(false);
    expect(reelJobStatusSchema.safeParse("scripting").success).toBe(true);
    expect(reelJobStatusSchema.safeParse("synthesizing").success).toBe(true);
    expect(reelJobStatusSchema.safeParse("unknown").success).toBe(false);

    expect(generateReelRequestSchema.safeParse({}).success).toBe(true);
    expect(generateReelRequestSchema.safeParse({ language: "vi" }).success).toBe(true);
    expect(generateReelRequestSchema.safeParse({ language: "en" }).success).toBe(true);
    expect(generateReelRequestSchema.safeParse({ language: "fr" }).success).toBe(false);
    expect(generateReelRequestSchema.safeParse({ language: "vi", idempotencyKey: REEL }).success).toBe(false);

    expect(generateReelResponseSchema.safeParse({
      data: { reelId: REEL, status: "pending", lessonId: LESSON },
    }).success).toBe(true);
    expect(generateReelResponseSchema.safeParse({
      data: { reelId: REEL, status: "pending", lessonId: LESSON, extra: true },
    }).success).toBe(false);

    expect(getReelResponseSchema.safeParse({
      data: {
        reelId: REEL, status: "pending", contentVersion: 1,
        language: "vi", durationMs: null, manifest: null,
      },
    }).success).toBe(true);
    expect(getReelResponseSchema.safeParse({
      data: {
        reelId: REEL, status: "ready", contentVersion: 1,
        language: "vi", durationMs: 4200, manifest: validManifest,
      },
    }).success).toBe(true);
    expect(getReelResponseSchema.safeParse({
      data: {
        reelId: REEL, status: "ready", contentVersion: 1,
        language: "vi", durationMs: 4200, manifest: validManifest, ownerId: USER,
      },
    }).success).toBe(false);
  });

  it("audio params chặn path traversal ../ và chỉ định đúng content types", () => {
    expect(REEL_AUDIO_CONTENT_TYPES).toEqual(["audio/wav", "audio/mpeg"]);
    expect(reelAudioParamsSchema.safeParse({ lessonId: LESSON, clipId: "clip_01-intro" }).success).toBe(true);
    expect(reelAudioParamsSchema.safeParse({ lessonId: LESSON, clipId: "../etc/passwd" }).success).toBe(false);
    expect(reelAudioParamsSchema.safeParse({ lessonId: LESSON, clipId: "a/b" }).success).toBe(false);
    expect(reelAudioParamsSchema.safeParse({ lessonId: LESSON, clipId: "a".repeat(65) }).success).toBe(false);
    expect(reelAudioParamsSchema.safeParse({ lessonId: LESSON, clipId: "clip_1", extra: 1 }).success).toBe(false);
  });

  it("manifest từ chối endMs <= startMs và words không tăng dần", () => {
    expect(reelManifestSchema.safeParse(validManifest).success).toBe(true);
    expect(reelManifestSchema.safeParse({
      ...validManifest,
      scenes: [{ ...validManifest.scenes[0], startMs: 1000, endMs: 1000 }],
    }).success).toBe(false);
    expect(reelManifestSchema.safeParse({
      ...validManifest,
      scenes: [{ ...validManifest.scenes[0], startMs: 1000, endMs: 500 }],
    }).success).toBe(false);
    expect(reelManifestSchema.safeParse({
      ...validManifest,
      scenes: [{
        ...validManifest.scenes[0],
        words: [{ word: "A", startMs: 500, endMs: 500 }],
      }],
    }).success).toBe(false);
    expect(reelManifestSchema.safeParse({
      ...validManifest,
      scenes: [{
        ...validManifest.scenes[0],
        words: [
          { word: "A", startMs: 0, endMs: 600 },
          { word: "B", startMs: 400, endMs: 900 },
        ],
      }],
    }).success).toBe(false);
  });

  it("manifest từ chối vượt quá 60 scene hoặc quá 400 từ mỗi scene", () => {
    const tooManyScenes = Array.from({ length: 61 }, (_, i) => ({
      id: `s-${i}`,
      type: "narration",
      startMs: i * 100,
      endMs: (i + 1) * 100,
      text: "Nội dung",
      words: [],
    }));
    expect(reelManifestSchema.safeParse({ ...validManifest, scenes: tooManyScenes }).success).toBe(false);

    const tooManyWords = Array.from({ length: 401 }, (_, i) => ({
      word: `w${i}`,
      startMs: i * 10,
      endMs: (i + 1) * 10,
    }));
    expect(reelManifestSchema.safeParse({
      ...validManifest,
      scenes: [{ ...validManifest.scenes[0], words: tooManyWords }],
    }).success).toBe(false);
  });

  it("lesson response cũ không có reelStatus vẫn parse tương thích ngược", () => {
    const legacySummary = { id: LESSON, courseId: COURSE, title: "Bài 1", position: 1 };
    expect(lessonListResponseSchema.safeParse({ data: [legacySummary] }).success).toBe(true);
    expect(lessonDetailResponseSchema.safeParse({
      data: { ...legacySummary, content: "Nội dung" },
    }).success).toBe(true);
    expect(lessonDetailResponseSchema.safeParse({
      data: { ...legacySummary, content: "Nội dung", reelStatus: "ready", reelVersion: 2 },
    }).success).toBe(true);
  });

  it("sentinel đáp án bị từ chối trong Reel DTO và manifest", () => {
    const sentinel = "__SECRET_ANSWER__";
    for (const field of ["answerKey", "correctOptionId", "answerPayload", "explanation", "passwordHash"]) {
      expect(getReelResponseSchema.safeParse({
        data: {
          reelId: REEL, status: "ready", contentVersion: 1,
          language: "vi", durationMs: 4200, manifest: validManifest, [field]: sentinel,
        },
      }).success).toBe(false);
      expect(reelManifestSchema.safeParse({
        ...validManifest, [field]: sentinel,
      }).success).toBe(false);
      expect(reelManifestSchema.safeParse({
        ...validManifest,
        scenes: [{ ...validManifest.scenes[0], [field]: sentinel }],
      }).success).toBe(false);
    }
  });
});

it("lesson results allow unattempted questions and reject private fields", () => {
  const id = "22222222-2222-4222-8222-222222222201";
  const question = { questionId: id, questionVersionId: id, prompt: "2+2?", latestAttempt: null };
  const parse = (item: unknown) => lessonResultsResponseSchema.safeParse({
    data: { lessonId: id, courseId: id, title: "Math", questions: [item] },
  }).success;
  expect(parse(question)).toBe(true);
  const latestAttempt = { isCorrect: false, submittedAt: "2026-12-31T00:00:00.000Z" };
  expect(parse({ ...question, latestAttempt })).toBe(true);
  expect(parse({ ...question, answerKey: "A" })).toBe(false);
  expect(parse({ ...question, latestAttempt: { ...latestAttempt, selectedOptionId: "a" } })).toBe(false);
});
