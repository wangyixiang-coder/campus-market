BEGIN;
-- Keep historical totals independent of the personal, erasable visit list.
LOCK TABLE "favorites", "Visit" IN SHARE ROW EXCLUSIVE MODE;
ALTER TABLE "listings"
  ADD COLUMN "view_count" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "favorite_count" INTEGER NOT NULL DEFAULT 0;
UPDATE "listings" AS l SET
  "view_count" = (SELECT count(*) FROM "Visit" v WHERE v."listingId"=l.id AND v."userId"<>l.seller_id),
  "favorite_count" = (SELECT count(*) FROM "favorites" f WHERE f.listing_id=l.id);
ALTER TABLE "listings"
  ADD COLUMN "heat" INTEGER GENERATED ALWAYS AS ("view_count" + 5 * "favorite_count") STORED;
CREATE INDEX "listings_status_heat_favorite_count_created_at_id_idx"
  ON "listings"(status,heat,favorite_count,created_at,id);

CREATE TABLE "daily_views" (
  "listing_id" TEXT NOT NULL REFERENCES "listings"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "day" DATE NOT NULL,
  "viewer" CHAR(64) NOT NULL,
  PRIMARY KEY ("listing_id","day","viewer")
);
CREATE INDEX "daily_views_day_idx" ON "daily_views"("day");
INSERT INTO "daily_views" ("listing_id","day","viewer")
  SELECT v."listingId", (v."seenAt" AT TIME ZONE 'Asia/Shanghai')::date,
    encode(sha256(convert_to('user:' || v."userId" || ':' || v."listingId" || ':' ||
      to_char(v."seenAt" AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD'),'UTF8')),'hex')
  FROM "Visit" v JOIN "listings" l ON l.id=v."listingId"
  WHERE v."userId"<>l.seller_id AND (v."seenAt" AT TIME ZONE 'Asia/Shanghai')::date=(now() AT TIME ZONE 'Asia/Shanghai')::date;

-- Increment only on real changes, including cascade deletes and concurrent favorites.
CREATE FUNCTION listing_favorite_count() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    UPDATE "listings" SET favorite_count=favorite_count-1 WHERE id=OLD.listing_id;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    UPDATE "listings" SET favorite_count=favorite_count+1 WHERE id=NEW.listing_id;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER favorite_count_change AFTER INSERT OR DELETE OR UPDATE OF listing_id ON "favorites"
  FOR EACH ROW EXECUTE FUNCTION listing_favorite_count();
COMMIT;
