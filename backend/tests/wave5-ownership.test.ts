import { describe, it } from "vitest";

describe("W13 Wave 5 Reel route ownership & HTTP Range (khung NOT_RUN cho W13-WAVE45-BE)", () => {
  it.todo("POST /api/v1/lessons/:lessonId/reel trả 401 khi thiếu token");
  it.todo("POST /api/v1/lessons/:lessonId/reel trả 400 với field thừa");
  it.todo("POST /api/v1/lessons/:lessonId/reel trả 404 với bài học của người khác và không tạo lesson_reels/media_calls cho B");
  it.todo("POST /api/v1/lessons/:lessonId/reel trả 400 khi thiếu header Idempotency-Key");
  it.todo("POST /api/v1/lessons/:lessonId/reel retry cùng key và cùng body trả cùng kết quả");
  it.todo("POST /api/v1/lessons/:lessonId/reel cùng key nhưng khác body trả 409 IDEMPOTENCY_CONFLICT");
  it.todo("GET /api/v1/lessons/:lessonId/reel trả 404 khi truy cập chéo user");
  it.todo("GET /api/v1/lessons/:lessonId/reel trả đúng trạng thái và manifest null khi chưa ready");
  it.todo("GET /api/v1/lessons/:lessonId/reel không lộ đáp án quiz hoặc thông tin người dùng khác");
  it.todo("GET /api/v1/lessons/:lessonId/reel/audio/:clipId trả 404 chéo user (không phân biệt không tồn tại với của người khác)");
  it.todo("GET /api/v1/lessons/:lessonId/reel/audio/:clipId chặn clipId chứa ../");
  it.todo("GET /api/v1/lessons/:lessonId/reel/audio/:clipId trả 206 kèm Content-Range khi Range hợp lệ");
  it.todo("GET /api/v1/lessons/:lessonId/reel/audio/:clipId trả 416 khi Range không hợp lệ");
  it.todo("GET /api/v1/lessons/:lessonId/reel/audio/:clipId trả 200 khi không có header Range");
  it.todo("GET /api/v1/lessons/:lessonId/reel/audio/:clipId trả đúng Content-Type (audio/wav hoặc audio/mpeg)");
});
