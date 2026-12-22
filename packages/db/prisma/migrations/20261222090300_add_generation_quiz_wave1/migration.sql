ALTER TABLE "generation_jobs"
ADD COLUMN "proposal" JSONB,
ADD COLUMN "phase" VARCHAR(24) NOT NULL DEFAULT 'proposal',
ADD COLUMN "ready_lesson_count" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "quiz_attempts"
ADD COLUMN "duration_ms" INTEGER,
ADD COLUMN "attempt_number" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN "solution_revealed" BOOLEAN NOT NULL DEFAULT false;
