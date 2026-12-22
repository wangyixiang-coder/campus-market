ALTER TABLE users ADD COLUMN "closedAt" timestamptz(3), ADD COLUMN "presentAt" timestamptz(3), ADD COLUMN semester text NOT NULL DEFAULT '';
ALTER TABLE listings ADD COLUMN semester text NOT NULL DEFAULT '', ADD COLUMN "packId" text;
ALTER TABLE appointments ADD COLUMN "groupId" text;
CREATE INDEX "listings_packId_idx" ON listings ("packId");
CREATE INDEX "appointments_groupId_idx" ON appointments ("groupId");
CREATE TABLE "LoginRecord" (id serial PRIMARY KEY, "userId" text NOT NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE,
 device text NOT NULL, kind text NOT NULL, "createdAt" timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX "LoginRecord_userId_createdAt_idx" ON "LoginRecord"("userId","createdAt");
CREATE TABLE "Ticket" (id text PRIMARY KEY, "userId" text NOT NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE,
 body text NOT NULL, image text, place text, lng double precision, lat double precision, status text NOT NULL DEFAULT '待处理',
 reply text NOT NULL DEFAULT '',"createdAt" timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"updatedAt" timestamptz(3) NOT NULL);
CREATE INDEX "Ticket_userId_createdAt_idx" ON "Ticket"("userId","createdAt");
CREATE INDEX "Ticket_status_createdAt_idx" ON "Ticket"(status,"createdAt");
CREATE TABLE "TrialInvite" (id text PRIMARY KEY,label text NOT NULL,digest text NOT NULL UNIQUE,
 "createdAt" timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "expiresAt" timestamptz(3) NOT NULL, revoked boolean NOT NULL DEFAULT false, uses integer NOT NULL DEFAULT 0);
CREATE TABLE "RelistWatch" ("userId" text NOT NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE,
 "listingId" text NOT NULL REFERENCES listings(id) ON UPDATE CASCADE ON DELETE CASCADE,PRIMARY KEY("userId","listingId"));
CREATE INDEX "RelistWatch_listingId_idx" ON "RelistWatch"("listingId");
CREATE TABLE "SiteDay" (day date PRIMARY KEY, visits integer NOT NULL DEFAULT 1);
