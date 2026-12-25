import { describe, it } from "vitest";

describe("W11 Wave 3 ownership route TODO (source and memory)", () => {
  it.todo("missing and invalid token return 401");
  it.todo("invalid sourceId and page/limit return 400");
  it.todo("B cannot read, ingest, or load figure owned by A and A state is unchanged");
  it.todo("owner can list/detail/ingest/load figure and response parses shared source schema");
  it.todo("same Idempotency-Key replay ingests once and cross-user key conflicts");
  it.todo("upload >25 MB returns 413 and unsupported format returns 415");
  it.todo("B PATCH/DELETE memory returns 404 and owner operations succeed");
  it.todo("B stopping A Tutor session returns 404");
  it.todo("Tutor SSE never exposes answerKey/correctOptionId/answerPayload/explanation");
});
