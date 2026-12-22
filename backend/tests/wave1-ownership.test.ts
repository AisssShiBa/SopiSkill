import { describe, it } from "vitest";

describe("W9 Wave 1 route ownership khung test - chờ W9-WAVE1-BE", () => {
  it.todo("PATCH /api/v1/auth/me: không token 401; token sai 401");
  it.todo("PATCH /api/v1/auth/me: field thừa 400, displayName rỗng hoặc >80 ký tự 400");
  it.todo("PATCH /api/v1/auth/me: chỉ đổi chính mình, không đổi User B, không lộ passwordHash");
  it.todo("GET /api/v1/me/stats: không token 401; token sai 401");
  it.todo("GET /api/v1/me/stats: A không thấy hoạt động của B");
  it.todo("GET /api/v1/notifications: không token 401; token sai 401");
  it.todo("GET /api/v1/notifications: page/limit sai 400 và chỉ trả thông báo của chính mình");
  it.todo("GET /api/v1/notifications: id thông báo của B không xuất hiện trong danh sách của A");
  it.todo("POST /api/v1/notifications/read-all: không token 401; token sai 401");
  it.todo("POST /api/v1/notifications/read-all: 204, chỉ đọc của mình, gọi lại vẫn 204");
});
