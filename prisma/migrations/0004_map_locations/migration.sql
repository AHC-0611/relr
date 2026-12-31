-- AlterTable
ALTER TABLE "properties" ADD COLUMN     "geocoded_at" TIMESTAMP(3),
ADD COLUMN     "latitude" DOUBLE PRECISION,
ADD COLUMN     "longitude" DOUBLE PRECISION;

-- Homes are now matched without the ZIP (some listing links don't include one), so drop it from existing keys
UPDATE "public"."properties" SET "canonical_address_key" = regexp_replace("canonical_address_key", '\|[0-9]{5}$', '');
