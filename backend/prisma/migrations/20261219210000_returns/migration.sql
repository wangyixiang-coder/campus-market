-- AlterTable
ALTER TABLE "appointments" ADD COLUMN     "returnAt" TIMESTAMPTZ(3),
ADD COLUMN     "returnedByBuyer" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "returnedBySeller" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "SearchTerm" (
    "term" VARCHAR(60) NOT NULL,
    "hits" INTEGER NOT NULL DEFAULT 1,
    "lastUsed" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SearchTerm_pkey" PRIMARY KEY ("term")
);
