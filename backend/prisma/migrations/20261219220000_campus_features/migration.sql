ALTER TABLE "users" ADD COLUMN "studyMajor" VARCHAR(60) NOT NULL DEFAULT '', ADD COLUMN "studyGrade" VARCHAR(40) NOT NULL DEFAULT '', ADD COLUMN "studyCourse" VARCHAR(80) NOT NULL DEFAULT '';
ALTER TABLE "appointments" ADD COLUMN "noShowId" TEXT, ADD COLUMN "reminded" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Conversation" ADD COLUMN "guestPinned" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN "sellerPinned" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ChatMessage" ADD COLUMN "replyId" TEXT, ADD COLUMN "withdrawn" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN "systemAction" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "ChatMessage_replyId_idx" ON "ChatMessage"("replyId");
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_replyId_fkey" FOREIGN KEY ("replyId") REFERENCES "ChatMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Notice" ADD COLUMN "matchKey" TEXT;
CREATE UNIQUE INDEX "Notice_matchKey_key" ON "Notice"("matchKey");
