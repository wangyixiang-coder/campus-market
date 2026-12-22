ALTER TABLE "favorites" ADD COLUMN "target_price" DECIMAL(10,2) CHECK ("target_price" > 0);
ALTER TABLE "users" ADD COLUMN "quick_replies" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
