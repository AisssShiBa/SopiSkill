-- AlterTable
ALTER TABLE "question_versions"
ADD COLUMN "prompt_payload" JSONB,
ADD COLUMN "answer_payload" JSONB;
