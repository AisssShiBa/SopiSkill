CREATE TABLE "course_interviews" (
  "id" UUID NOT NULL,
  "course_id" UUID NOT NULL,
  "questions_json" JSONB NOT NULL DEFAULT '[]',
  "answers_json" JSONB NOT NULL DEFAULT '[]',
  "status" VARCHAR(16) NOT NULL DEFAULT 'pending',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "course_interviews_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "course_interviews_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "course_interviews_status_check" CHECK ("status" IN ('pending','completed','skipped'))
);

CREATE UNIQUE INDEX "course_interviews_course_id_key" ON "course_interviews"("course_id");

ALTER TABLE "quiz_attempts"
  ADD COLUMN "misconception_code" VARCHAR(64) NULL;
