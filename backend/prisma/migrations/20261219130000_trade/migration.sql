BEGIN;
ALTER TABLE "appointments"
    ADD COLUMN "buyer_confirmed" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "seller_confirmed" BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX "reviews_appointment_id_author_id_key"
    ON "reviews"("appointment_id", "author_id");
DROP INDEX "reviews_appointment_id_key";
COMMIT;
