-- AlterTable
ALTER TABLE "lessons" ADD COLUMN     "blocks" JSONB;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "display_name" VARCHAR(80);
