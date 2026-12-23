import { describe, it } from "vitest";

describe("W10-WAVE2-BE ownership todo framework", () => {
  it.todo("401 GET /api/v1/me/knowledge-map and GET /api/v1/reviews/due without token");
  it.todo("401/400 knowledge-map and due reject wrong token and invalid page/limit");
  it.todo("400 cardId wrong format returns INVALID_INPUT");
  it.todo("404 B submits A card returns REVIEW_CARD_NOT_FOUND and A card unchanged");
  it.todo("200 owner response parse via shared schemas");
  it.todo("Idempotency-Key replay does not duplicate review schedule");
  it.todo("cross-user idem key does not return other user's result");
  it.todo("due response never leaks answerKey, correctOptionId, isCorrect or explanation");
  it.todo("POST submit 401 wrong/no token");
  it.todo("POST submit 409 IDEMPOTENCY_CONFLICT for same key with different payload");
});
