BEGIN;
ALTER TABLE users ADD COLUMN "adminScope" TEXT NOT NULL DEFAULT 'ALL';
ALTER TABLE favorites ADD COLUMN folder VARCHAR(24) NOT NULL DEFAULT '';
ALTER TABLE listings ADD COLUMN purpose VARCHAR(40) NOT NULL DEFAULT '';
ALTER TABLE appointments ADD COLUMN "originalPrice" DECIMAL(10,2);
ALTER TABLE "Notice" ADD COLUMN kind TEXT NOT NULL DEFAULT 'system', ADD COLUMN target TEXT;
ALTER TABLE "Delivery" ADD COLUMN size TEXT NOT NULL DEFAULT '小件',
  ADD COLUMN "pickupAt" TIMESTAMPTZ(3), ADD COLUMN "arrivedAt" TIMESTAMPTZ(3),
  ADD COLUMN rating INTEGER CHECK(rating BETWEEN 1 AND 5), ADD COLUMN comment VARCHAR(200);
CREATE TABLE "Handoff" (
  "deliveryId" TEXT PRIMARY KEY REFERENCES "Delivery"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  code VARCHAR(6) NOT NULL, attempts INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE "TripMessage" (
  id SERIAL PRIMARY KEY, "deliveryId" TEXT NOT NULL REFERENCES "Delivery"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "senderId" TEXT NOT NULL, sender TEXT NOT NULL, body VARCHAR(300) NOT NULL, "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT now()
);
CREATE INDEX "TripMessage_deliveryId_id_idx" ON "TripMessage" ("deliveryId",id);
CREATE TABLE "PricePoint" (
  id SERIAL PRIMARY KEY, "listingId" TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE ON UPDATE CASCADE,
  price DECIMAL(10,2) NOT NULL, "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT now()
);
CREATE INDEX "PricePoint_listingId_id_idx" ON "PricePoint" ("listingId",id);
INSERT INTO "PricePoint" ("listingId",price,"createdAt") SELECT id,"previousPrice",created_at FROM listings WHERE "previousPrice" IS NOT NULL;
INSERT INTO "PricePoint" ("listingId",price,"createdAt") SELECT id,price,CASE WHEN "previousPrice" IS NULL THEN created_at ELSE updated_at END FROM listings;
CREATE FUNCTION market_price_point() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='INSERT' OR NEW.price IS DISTINCT FROM OLD.price THEN
    INSERT INTO "PricePoint" ("listingId",price) VALUES (NEW.id,NEW.price);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER price_changed AFTER INSERT OR UPDATE OF price ON listings FOR EACH ROW EXECUTE FUNCTION market_price_point();
CREATE TABLE "Evidence" (
  "appointmentId" TEXT PRIMARY KEY REFERENCES appointments(id) ON DELETE CASCADE ON UPDATE CASCADE, photo TEXT NOT NULL
);
INSERT INTO "Handoff" ("deliveryId",code)
 SELECT id,lpad(floor(random()*1000000)::int::text,6,'0') FROM "Delivery" WHERE status IN ('PICKUP','ARRIVED');
COMMIT;
