CREATE TABLE "learner_memory_notes" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "course_id" UUID NULL,
  "layer" VARCHAR(16) NOT NULL,
  "origin" VARCHAR(16) NOT NULL,
  "content" VARCHAR(280) NOT NULL,
  "confidence" DOUBLE PRECISION NOT NULL DEFAULT 0.8,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "user_locked" BOOLEAN NOT NULL DEFAULT false,
  "evidence_ref" JSONB NOT NULL DEFAULT '{}',
  "dedupe_key" VARCHAR(128) NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "learner_memory_notes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "learner_memory_notes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "learner_memory_notes_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "learner_memory_notes_layer_check" CHECK ("layer" IN ('profile','course_pattern')),
  CONSTRAINT "learner_memory_notes_origin_check" CHECK ("origin" IN ('system_inferred','user_edited'))
);
CREATE UNIQUE INDEX "learner_memory_notes_user_id_dedupe_key_key" ON "learner_memory_notes"("user_id","dedupe_key");
CREATE INDEX "learner_memory_notes_user_id_enabled_idx" ON "learner_memory_notes"("user_id","enabled");

ALTER TABLE "tutor_messages"
  ADD COLUMN "visuals_json" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN "capabilities_json" JSONB NOT NULL DEFAULT '[]';
