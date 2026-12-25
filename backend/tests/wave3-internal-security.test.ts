import { describe, it } from "vitest";

describe("W11 Wave 3 internal security TODO", () => {
  it.todo("reject missing or invalid HMAC signature");
  it.todo("reject timestamp older or newer than 60 seconds");
  it.todo("reject replay with the same timestamp and signature");
  it.todo("compare signatures with constant-time implementation");
  it.todo("reject zip bomb with high compression ratio");
  it.todo("reject zip bomb with excessive entry count");
  it.todo("reject XML external entity in docx/epub");
  it.todo("reject zip path traversal entries");
  it.todo("reject archive or source file over 25 MB");
});
