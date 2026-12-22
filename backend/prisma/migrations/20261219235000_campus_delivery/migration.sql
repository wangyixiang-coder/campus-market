BEGIN;
CREATE TYPE "CourierStatus" AS ENUM ('PENDING','APPROVED','REJECTED','PAUSED');
CREATE TYPE "DeliveryStatus" AS ENUM ('REQUESTED','OPEN','CLAIMED','PICKUP','TRANSIT','ARRIVED','DONE');

CREATE TABLE "Courier" (
  "userId" TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  campus VARCHAR(80) NOT NULL,
  statement VARCHAR(200) NOT NULL,
  status "CourierStatus" NOT NULL DEFAULT 'PENDING',
  note VARCHAR(200) NOT NULL DEFAULT '',
  "updatedAt" TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX "Courier_status_updatedAt_idx" ON "Courier"(status,"updatedAt");

CREATE TABLE "Delivery" (
  id TEXT PRIMARY KEY,
  "appointmentId" TEXT NOT NULL UNIQUE REFERENCES appointments(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "courierId" TEXT REFERENCES "Courier"("userId") ON DELETE RESTRICT ON UPDATE CASCADE,
  status "DeliveryStatus" NOT NULL DEFAULT 'REQUESTED',
  version INTEGER NOT NULL DEFAULT 0,
  campus VARCHAR(80) NOT NULL,
  school VARCHAR(100),
  destination VARCHAR(80) NOT NULL,
  instructions VARCHAR(160) NOT NULL,
  fee DECIMAL(5,2) NOT NULL CHECK (fee >= 0),
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CHECK (("courierId" IS NULL) = (status IN ('REQUESTED','OPEN')))
);
CREATE INDEX "Delivery_campus_status_updatedAt_idx" ON "Delivery"(campus,status,"updatedAt");
CREATE INDEX "Delivery_courierId_status_idx" ON "Delivery"("courierId",status);
COMMIT;
