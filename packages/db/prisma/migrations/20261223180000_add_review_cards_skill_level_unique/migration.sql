CREATE UNIQUE INDEX "review_cards_user_id_skill_id_null_question_key"
ON "review_cards"("user_id", "skill_id")
WHERE "question_version_id" IS NULL;
