-- Constraints Prisma cannot express in schema.prisma (PRD §8, §9).

-- FR-05: max one active review per reviewer per property
CREATE UNIQUE INDEX "reviews_one_active_per_reviewer_property"
  ON "public"."reviews" ("property_id", "reviewer_id")
  WHERE "status" IN ('pending_moderation', 'published');

-- FR-05: field ranges enforced again at the database layer
ALTER TABLE "public"."reviews"
  ADD CONSTRAINT "reviews_price_opinion_range" CHECK ("price_opinion_usd" BETWEEN 10000 AND 100000000),
  ADD CONSTRAINT "reviews_asking_price_range" CHECK ("user_reported_asking_price_usd" IS NULL OR "user_reported_asking_price_usd" BETWEEN 10000 AND 100000000),
  ADD CONSTRAINT "reviews_commentary_length" CHECK (char_length("commentary") BETWEEN 80 AND 1200),
  ADD CONSTRAINT "reviews_tag_count" CHECK (cardinality("tags") BETWEEN 1 AND 4);

ALTER TABLE "public"."owner_responses"
  ADD CONSTRAINT "owner_responses_body_length" CHECK (char_length("body") BETWEEN 1 AND 800);

-- Immutable audit logs: block UPDATE and DELETE (FR-08, §11.2, §15)
CREATE OR REPLACE FUNCTION "public"."forbid_audit_mutation"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit table % is append-only', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "moderation_events_append_only"
  BEFORE UPDATE OR DELETE ON "public"."moderation_events"
  FOR EACH ROW EXECUTE FUNCTION "public"."forbid_audit_mutation"();

CREATE TRIGGER "legal_access_log_append_only"
  BEFORE UPDATE OR DELETE ON "private_identity"."legal_access_log"
  FOR EACH ROW EXECUTE FUNCTION "public"."forbid_audit_mutation"();

CREATE TRIGGER "submission_audit_append_only"
  BEFORE UPDATE OR DELETE ON "private_identity"."submission_audit"
  FOR EACH ROW EXECUTE FUNCTION "public"."forbid_audit_mutation"();

-- Ban enforcement without giving the app role SELECT on pseudonym_links (§11.2, §12.2).
-- Looks up the person behind a reviewer, bans the account and records the dedupe_token; returns nothing.
CREATE OR REPLACE FUNCTION "private_identity"."ban_identity_for_reviewer"(p_reviewer_id uuid, p_reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = private_identity, pg_temp
AS $$
DECLARE
  v_user uuid;
BEGIN
  SELECT user_id INTO v_user FROM private_identity.pseudonym_links WHERE public_reviewer_id = p_reviewer_id;
  IF v_user IS NULL THEN
    RETURN;
  END IF;
  UPDATE private_identity.users SET account_status = 'banned', updated_at = now() WHERE id = v_user;
  DELETE FROM private_identity.sessions WHERE user_id = v_user;
  INSERT INTO private_identity.banned_identities (dedupe_token, reason)
    SELECT v.dedupe_token, p_reason FROM private_identity.verifications v
    WHERE v.user_id = v_user AND v.dedupe_token IS NOT NULL
    ON CONFLICT (dedupe_token) DO NOTHING;
END;
$$;
