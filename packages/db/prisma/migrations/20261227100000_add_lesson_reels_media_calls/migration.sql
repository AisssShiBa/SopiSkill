CREATE TABLE "lesson_reels" (
  "id" UUID NOT NULL,
  "lesson_id" UUID NOT NULL,
  "course_id" UUID NOT NULL,
  "content_version" INTEGER NOT NULL,
  "language" VARCHAR(8) NOT NULL,
  "status" VARCHAR(16) NOT NULL DEFAULT 'pending',
  "duration_ms" INTEGER NULL,
  "manifest_json" JSONB NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "lesson_reels_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "lesson_reels_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "lesson_reels_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "lesson_reels_status_check" CHECK ("status" IN ('pending','scripting','synthesizing','ready','failed')),
  CONSTRAINT "lesson_reels_duration_ms_check" CHECK ("duration_ms" IS NULL OR "duration_ms" >= 0)
);

CREATE UNIQUE INDEX "lesson_reels_lesson_id_content_version_language_key" ON "lesson_reels"("lesson_id", "content_version", "language");
CREATE INDEX "lesson_reels_course_id_idx" ON "lesson_reels"("course_id");

CREATE TABLE "media_calls" (
  "id" UUID NOT NULL,
  "lesson_id" UUID NOT NULL,
  "reel_id" UUID NOT NULL,
  "provider" VARCHAR(32) NOT NULL,
  "voice" VARCHAR(64) NULL,
  "clip_id" VARCHAR(64) NOT NULL,
  "object_key" VARCHAR(512) NULL,
  "content_type" VARCHAR(64) NULL,
  "byte_size" INTEGER NULL,
  "duration_ms" INTEGER NULL,
  "status" VARCHAR(16) NOT NULL DEFAULT 'pending',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "media_calls_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "media_calls_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "media_calls_reel_id_fkey" FOREIGN KEY ("reel_id") REFERENCES "lesson_reels"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "media_calls_status_check" CHECK ("status" IN ('pending','ready','failed')),
  CONSTRAINT "media_calls_byte_size_check" CHECK ("byte_size" IS NULL OR "byte_size" >= 0),
  CONSTRAINT "media_calls_duration_ms_check" CHECK ("duration_ms" IS NULL OR "duration_ms" >= 0)
);

CREATE UNIQUE INDEX "media_calls_reel_id_clip_id_key" ON "media_calls"("reel_id", "clip_id");
CREATE INDEX "media_calls_lesson_id_idx" ON "media_calls"("lesson_id");

ALTER TABLE "lessons"
  ADD COLUMN "reel_status" VARCHAR(16) NOT NULL DEFAULT 'none',
  ADD COLUMN "reel_version" INTEGER NOT NULL DEFAULT 0,
  ADD CONSTRAINT "lessons_reel_status_check" CHECK ("reel_status" IN ('none','pending','ready','failed'));
