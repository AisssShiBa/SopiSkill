CREATE TABLE "review_cards" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "skill_id" UUID NOT NULL,
    "question_version_id" UUID,
    "stability" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "difficulty" DOUBLE PRECISION NOT NULL DEFAULT 5,
    "state" VARCHAR(16) NOT NULL DEFAULT 'new',
    "due_at" TIMESTAMPTZ(3) NOT NULL,
    "last_review_at" TIMESTAMPTZ(3),
    "scheduled_days" INTEGER NOT NULL DEFAULT 0,
    "reps" INTEGER NOT NULL DEFAULT 0,
    "lapses" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "review_cards_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "learner_mistakes" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "skill_id" UUID NOT NULL,
    "question_version_id" UUID NOT NULL,
    "first_attempt_id" UUID,
    "occurrence_count" INTEGER NOT NULL DEFAULT 1,
    "consecutive_correct" INTEGER NOT NULL DEFAULT 0,
    "status" VARCHAR(16) NOT NULL DEFAULT 'open',
    "last_wrong_at" TIMESTAMPTZ(3) NOT NULL,
    "resolved_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "learner_mistakes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "review_cards_user_id_skill_id_question_version_id_key"
ON "review_cards"("user_id", "skill_id", "question_version_id");

CREATE INDEX "review_cards_user_id_due_at_idx"
ON "review_cards"("user_id", "due_at");

CREATE INDEX "review_cards_user_id_skill_id_idx"
ON "review_cards"("user_id", "skill_id");

CREATE UNIQUE INDEX "learner_mistakes_user_id_question_version_id_key"
ON "learner_mistakes"("user_id", "question_version_id");

CREATE INDEX "learner_mistakes_user_id_status_idx"
ON "learner_mistakes"("user_id", "status");

ALTER TABLE "review_cards"
ADD CONSTRAINT "review_cards_user_id_fkey"
FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
ADD CONSTRAINT "review_cards_skill_id_fkey"
FOREIGN KEY ("skill_id") REFERENCES "skills"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
ADD CONSTRAINT "review_cards_question_version_id_fkey"
FOREIGN KEY ("question_version_id") REFERENCES "question_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "learner_mistakes"
ADD CONSTRAINT "learner_mistakes_user_id_fkey"
FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
ADD CONSTRAINT "learner_mistakes_skill_id_fkey"
FOREIGN KEY ("skill_id") REFERENCES "skills"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
ADD CONSTRAINT "learner_mistakes_question_version_id_fkey"
FOREIGN KEY ("question_version_id") REFERENCES "question_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
ADD CONSTRAINT "learner_mistakes_first_attempt_id_fkey"
FOREIGN KEY ("first_attempt_id") REFERENCES "quiz_attempts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
