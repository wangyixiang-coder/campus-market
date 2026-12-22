CREATE TABLE "MediaAsset" (
    "url" TEXT NOT NULL PRIMARY KEY,
    "full" BYTEA NOT NULL,
    "small" BYTEA NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "MediaAsset_createdAt_idx" ON "MediaAsset"("createdAt");
