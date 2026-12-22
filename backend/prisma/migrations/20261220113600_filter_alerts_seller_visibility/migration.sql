ALTER TABLE "ContactPreference" ADD COLUMN "hidden" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "ContactPreference_peerId_hidden_idx" ON "ContactPreference"("peerId", "hidden");
CREATE TABLE "FilterAlert" (
  "id" TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "users"("id") ON UPDATE CASCADE ON DELETE CASCADE,
  "criteria" JSONB NOT NULL,
  "name" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "FilterAlert_userId_idx" ON "FilterAlert"("userId");
