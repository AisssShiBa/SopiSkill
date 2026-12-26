CREATE TABLE "short_answer_grades" (
  "id" UUID NOT NULL,
  "attempt_id" UUID NOT NULL,
  "grader" VARCHAR(16) NOT NULL,
  "calibrated_score" DOUBLE PRECISION NULL,
  "sensor_confidence" DOUBLE PRECISION NULL,
  "contradiction_prob" DOUBLE PRECISION NULL,
  "misconception_code" VARCHAR(64) NULL,
  "key_point_checks" JSONB NOT NULL DEFAULT '[]',
  "escalated_to_llm" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "short_answer_grades_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "short_answer_grades_attempt_id_fkey" FOREIGN KEY ("attempt_id") REFERENCES "quiz_attempts"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "short_answer_grades_grader_check" CHECK ("grader" IN ('rule','system1','llm','cascade')),
  CONSTRAINT "short_answer_grades_calibrated_score_check" CHECK ("calibrated_score" IS NULL OR ("calibrated_score" >= 0 AND "calibrated_score" <= 1)),
  CONSTRAINT "short_answer_grades_sensor_confidence_check" CHECK ("sensor_confidence" IS NULL OR ("sensor_confidence" >= 0 AND "sensor_confidence" <= 1)),
  CONSTRAINT "short_answer_grades_contradiction_prob_check" CHECK ("contradiction_prob" IS NULL OR ("contradiction_prob" >= 0 AND "contradiction_prob" <= 1))
);

CREATE UNIQUE INDEX "short_answer_grades_attempt_id_key" ON "short_answer_grades"("attempt_id");
