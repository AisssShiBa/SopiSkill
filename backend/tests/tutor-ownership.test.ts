import { randomUUID } from "node:crypto";
import { describe, it } from "vitest";

const studentA = "11111111-1111-4111-8111-111111111101";
const studentB = "11111111-1111-4111-8111-111111111102";
const courseA = "22222222-2222-4222-8222-222222222201";
const lessonA = "33333333-3333-4333-8333-333333333301";
const tutorSessionA = "88888888-8888-4888-8888-888888888801";

describe("W7-TUTOR ownership (NOT_RUN: route Tutor chưa có)", () => {
  it.todo("TUTOR-01: không token -> 401");
  it.todo("TUTOR-01: courseId sai định dạng -> 400");
  it.todo("TUTOR-01: User B tạo phiên trên khóa Course A -> 404 COURSE_NOT_FOUND");
  it.todo("TUTOR-01: chủ hợp lệ tạo phiên mới hoặc nhận phiên mở gần nhất -> 201/200");
  it.todo("TUTOR-02: sessionId sai định dạng -> 400");
  it.todo("TUTOR-02: không token -> 401");
  it.todo("TUTOR-02: User B đọc phiên của User A -> 404 TUTOR_SESSION_NOT_FOUND");
  it.todo("TUTOR-02: chủ hợp lệ đọc lịch sử -> 200");
  it.todo("TUTOR-03: không token -> 401");
  it.todo("TUTOR-03: sessionId sai định dạng -> 400");
  it.todo("TUTOR-03: User B gửi tin vào phiên của User A -> 404 TUTOR_SESSION_NOT_FOUND");
  it.todo("TUTOR-03: User B dùng lessonId của Course A trong phiên của User B -> 404 hoặc chặn ownership");
  it.todo("TUTOR-03: chủ hợp lệ gửi tin và response parse shared schema -> 200");
  it.todo("TUTOR-03: sau cuộc gọi của B, TutorMessage/TutorHintEvent trong phiên A không tăng");

  void {
    studentA,
    studentB,
    courseA,
    lessonA,
    tutorSessionA,
    sampleIdempotencyKey: randomUUID(),
  };
});
