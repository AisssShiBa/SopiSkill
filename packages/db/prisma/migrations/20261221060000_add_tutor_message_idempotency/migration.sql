-- AlterTable
ALTER TABLE "tutor_messages" ADD COLUMN     "idempotency_key" UUID,
ADD COLUMN     "reply_message_id" UUID,
ADD COLUMN     "request_hash" VARCHAR(128);

-- CreateIndex
CREATE UNIQUE INDEX "tutor_messages_reply_message_id_key" ON "tutor_messages"("reply_message_id");

-- CreateIndex
CREATE UNIQUE INDEX "tutor_messages_session_id_idempotency_key_key" ON "tutor_messages"("session_id", "idempotency_key");

-- AddForeignKey
ALTER TABLE "tutor_messages" ADD CONSTRAINT "tutor_messages_reply_message_id_fkey" FOREIGN KEY ("reply_message_id") REFERENCES "tutor_messages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
