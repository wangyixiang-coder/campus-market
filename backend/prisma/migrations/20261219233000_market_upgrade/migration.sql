BEGIN;
ALTER TABLE users ADD COLUMN "activeAt" TIMESTAMPTZ(3);
ALTER TABLE appointments ADD COLUMN waitlist BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE listings
  ADD COLUMN deal TEXT NOT NULL DEFAULT '',
  ADD COLUMN isbn TEXT NOT NULL DEFAULT '',
  ADD COLUMN publisher TEXT NOT NULL DEFAULT '',
  ADD COLUMN "previousPrice" DECIMAL(10,2),
  ADD COLUMN "expiresAt" TIMESTAMPTZ(3),
  ADD COLUMN promoted BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN reviewed BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "extraHeat" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE listings DROP COLUMN heat;
ALTER TABLE listings ADD COLUMN heat INTEGER GENERATED ALWAYS AS (view_count + 5 * favorite_count + "extraHeat") STORED;
CREATE INDEX listings_status_heat_favorite_count_created_at_id_idx ON listings(status,heat,favorite_count,created_at,id);
CREATE TABLE "Keyword" (
  "userId" TEXT NOT NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE,
  term VARCHAR(40) NOT NULL, PRIMARY KEY ("userId",term)
);
CREATE TABLE "ContactPreference" (
  "userId" TEXT NOT NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE,
  "peerId" TEXT NOT NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE,
  muted BOOLEAN NOT NULL DEFAULT false, blocked BOOLEAN NOT NULL DEFAULT false,
  PRIMARY KEY ("userId","peerId")
);
CREATE TABLE "HeatAction" (
  "userId" TEXT NOT NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE,
  "listingId" TEXT NOT NULL REFERENCES listings(id) ON UPDATE CASCADE ON DELETE CASCADE,
  kind TEXT NOT NULL, points INTEGER NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  PRIMARY KEY ("listingId","userId",kind)
);
CREATE INDEX "HeatAction_createdAt_idx" ON "HeatAction"("createdAt");
CREATE FUNCTION market_extra_heat() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN
   UPDATE listings SET "extraHeat"="extraHeat"+NEW.points WHERE id=NEW."listingId";
 ELSE
   UPDATE listings SET "extraHeat"="extraHeat"-OLD.points WHERE id=OLD."listingId";
 END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER market_extra_change AFTER INSERT OR DELETE ON "HeatAction" FOR EACH ROW EXECUTE FUNCTION market_extra_heat();
CREATE TABLE "SearchDay" (day DATE NOT NULL, term TEXT NOT NULL, hits INTEGER NOT NULL DEFAULT 1, PRIMARY KEY(day,term));
CREATE TABLE "Campaign" (
 id TEXT PRIMARY KEY, title VARCHAR(30) NOT NULL, body VARCHAR(180) NOT NULL,
 filter TEXT NOT NULL, enabled BOOLEAN NOT NULL DEFAULT true, "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT now()
);
INSERT INTO "Campaign"(id,title,body,filter) VALUES
 ('move','宿舍搬迁','收纳、台灯和桌椅，找找附近的生活用品。','LIVING'),
 ('start','开学必备','从教材到数码，按需置办新学期用品。','START'),
 ('grad','毕业清仓','看看学长学姐的打包清单，约好时间一次带走。','GRAD');
COMMIT;
