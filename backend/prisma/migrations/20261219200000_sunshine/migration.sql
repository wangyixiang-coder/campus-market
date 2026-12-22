BEGIN;
-- AlterTable
ALTER TABLE "appointments" ADD COLUMN     "terms" VARCHAR(500) NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "listings" ADD COLUMN     "bundle" VARCHAR(300) NOT NULL DEFAULT '',
ADD COLUMN     "course" VARCHAR(80) NOT NULL DEFAULT '',
ADD COLUMN     "exchange" VARCHAR(120) NOT NULL DEFAULT '',
ADD COLUMN     "featured" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "grade" VARCHAR(40) NOT NULL DEFAULT '',
ADD COLUMN     "major" VARCHAR(60) NOT NULL DEFAULT '',
ADD COLUMN     "moderated" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "sessions" ADD COLUMN     "device" VARCHAR(200) NOT NULL DEFAULT '已有设备';

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "banned" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "emailVerified" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "Follow" (
    "userId" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,

    CONSTRAINT "Follow_pkey" PRIMARY KEY ("userId","sellerId")
);

-- CreateTable
CREATE TABLE "TradeEvent" (
    "id" SERIAL NOT NULL,
    "appointmentId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TradeEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Audit" (
    "id" SERIAL NOT NULL,
    "actor" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "target" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Audit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Bulletin" (
    "id" TEXT NOT NULL,
    "body" VARCHAR(300) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Bulletin_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MailCode" (
    "userId" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "digest" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "retries" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "MailCode_pkey" PRIMARY KEY ("userId","purpose")
);

-- CreateIndex
CREATE INDEX "Follow_sellerId_idx" ON "Follow"("sellerId");

-- CreateIndex
CREATE INDEX "TradeEvent_appointmentId_id_idx" ON "TradeEvent"("appointmentId", "id");

-- CreateIndex
CREATE INDEX "Audit_target_idx" ON "Audit"("target");

-- CreateIndex
CREATE INDEX "appointments_status_scheduled_at_idx" ON "appointments"("status", "scheduled_at");

-- CreateIndex
CREATE INDEX "listings_status_zone_created_at_idx" ON "listings"("status", "zone", "created_at");

-- CreateIndex
CREATE INDEX "listings_status_price_idx" ON "listings"("status", "price");

-- AddForeignKey
ALTER TABLE "Follow" ADD CONSTRAINT "Follow_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Follow" ADD CONSTRAINT "Follow_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TradeEvent" ADD CONSTRAINT "TradeEvent_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "appointments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MailCode" ADD CONSTRAINT "MailCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE listings DROP CONSTRAINT valid_zone;
ALTER TABLE listings ADD CONSTRAINT valid_zone CHECK (zone IN ('SALE','WANTED','GRAD','GIFT','LOST','FOUND','SWAP','RENT'));
UPDATE listings SET moderated = true WHERE status='OFFLINE' AND id IN
 (SELECT listing_id FROM reports WHERE status='RESOLVED');
INSERT INTO "TradeEvent" ("appointmentId", label, "createdAt")
 SELECT id, '历史预约',created_at FROM appointments;
CREATE FUNCTION market_event() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE event_name text;
BEGIN
 IF TG_OP='INSERT' THEN event_name := '提交预约';
 ELSIF NEW.dispute IS DISTINCT FROM OLD.dispute THEN event_name:='发起申诉';
 ELSIF NEW.ruling IS DISTINCT FROM OLD.ruling THEN event_name:='申诉处理 · '||NEW.ruling;
 ELSIF NEW.buyer_confirmed AND NOT OLD.buyer_confirmed THEN event_name:='买家确认交接';
 ELSIF NEW.seller_confirmed AND NOT OLD.seller_confirmed THEN event_name:='卖家确认交接';
 ELSIF NEW.status='ACCEPTED' THEN event_name:='卖家接受预约';
 END IF;
 IF event_name IS NOT NULL THEN
 INSERT INTO "TradeEvent" ("appointmentId",label) VALUES(NEW.id,event_name);
 END IF;
 IF NEW.status IN ('CANCELLED','COMPLETED') AND NEW.status IS DISTINCT FROM OLD.status THEN
 INSERT INTO "TradeEvent" ("appointmentId",label) VALUES(NEW.id,CASE WHEN NEW.status='CANCELLED' THEN '预约取消' ELSE '交易完成' END);
 END IF;
 PERFORM pg_notify('market_updates', NEW.buyer_id);
 PERFORM pg_notify('market_updates', NEW.seller_id);
 RETURN NEW;
END $$;
CREATE TRIGGER appointment_event AFTER INSERT OR UPDATE ON appointments FOR EACH ROW EXECUTE FUNCTION market_event();
CREATE FUNCTION market_live() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE uid text;
BEGIN
 IF TG_TABLE_NAME='Notice' THEN
 PERFORM pg_notify('market_updates',NEW."userId");
 ELSE
 FOR uid IN SELECT unnest(ARRAY[c."guestId",l.seller_id]) FROM "Conversation" c JOIN listings l ON l.id=c."listingId" WHERE c.id=NEW."conversationId"
 LOOP PERFORM pg_notify('market_updates',uid); END LOOP;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER message_live AFTER INSERT OR UPDATE ON "ChatMessage" FOR EACH ROW EXECUTE FUNCTION market_live();
CREATE TRIGGER notice_live AFTER INSERT OR UPDATE ON "Notice" FOR EACH ROW EXECUTE FUNCTION market_live();
COMMIT;
