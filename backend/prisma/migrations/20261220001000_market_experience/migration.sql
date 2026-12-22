ALTER TABLE "appointments"
  ADD COLUMN "proposedAt" TIMESTAMPTZ(3),
  ADD COLUMN "proposedBy" TEXT,
  ADD COLUMN "proposalVersion" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Visit" ADD COLUMN "clearedAt" TIMESTAMPTZ(3);
CREATE INDEX "Visit_clearedAt_idx" ON "Visit"("clearedAt");
ALTER TABLE "ChatMessage" ADD COLUMN "clientId" VARCHAR(64);
CREATE UNIQUE INDEX "ChatMessage_conversationId_senderId_clientId_key"
 ON "ChatMessage"("conversationId","senderId","clientId");
