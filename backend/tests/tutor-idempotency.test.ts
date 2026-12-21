import { describe, it } from "vitest";

describe("W7-TUTOR idempotency (NOT_RUN: route Tutor chưa có)", () => {
  it.todo("thiếu hoặc sai Idempotency-Key trả 400 INVALID_INPUT");
  it.todo("retry cùng key và content không nhân đôi TutorMessage");
  it.todo("cùng key khác content trả 409 IDEMPOTENCY_CONFLICT");
  it.todo("key của User A không dùng được cho phiên User B");
});
