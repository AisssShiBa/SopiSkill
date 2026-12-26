import { describe, it } from "vitest";

describe("W12 interview route ownership (khung cho W12-BE-ALGO)", () => {
  it.todo("POST /api/v1/courses/:courseId/interview/start trả 401 khi chưa đăng nhập");
  it.todo("POST /api/v1/courses/:courseId/interview/start từ chối 400 với field thừa");
  it.todo("POST /api/v1/courses/:courseId/interview/start trả 404 cho khóa học của người khác");
  it.todo("POST /api/v1/courses/:courseId/interview/start idempotent cho cùng payload");
  it.todo("POST /api/v1/courses/:courseId/interview/answer trả 401 khi chưa đăng nhập");
  it.todo("POST /api/v1/courses/:courseId/interview/answer từ chối 400 với field thừa");
  it.todo("POST /api/v1/courses/:courseId/interview/answer trả 404 cho khóa học của người khác");
  it.todo("POST /api/v1/courses/:courseId/interview/answer idempotent cho cùng payload");
  it.todo("POST /api/v1/courses/:courseId/interview/answer hỗ trợ skip");
  it.todo("2-Try Hint sai lần 1 không lộ đáp án");
  it.todo("2-Try Hint sai lần 2 lộ đáp án");
  it.todo("2-Try Hint short answer gọi short answer grader");
});
