-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "private_identity";

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "private_identity"."AccountStatus" AS ENUM ('active', 'suspended', 'banned', 'deleted');

-- CreateEnum
CREATE TYPE "private_identity"."StaffRole" AS ENUM ('none', 'moderator', 'admin', 'legal_admin');

-- CreateEnum
CREATE TYPE "private_identity"."VerificationStatus" AS ENUM ('pending', 'verified', 'failed', 'expired');

-- CreateEnum
CREATE TYPE "private_identity"."LegalReason" AS ENUM ('subpoena', 'court_order', 'fraud_investigation');

-- CreateEnum
CREATE TYPE "DisclosureRole" AS ENUM ('consumer_buyer', 'disclosed_agent', 'disclosed_investor', 'disclosed_neighbor');

-- CreateEnum
CREATE TYPE "MarketStatus" AS ENUM ('active', 'off_market');

-- CreateEnum
CREATE TYPE "LinkStatus" AS ENUM ('active', 'inactive', 'blocked');

-- CreateEnum
CREATE TYPE "VisitType" AS ENUM ('in_person', 'online_only');

-- CreateEnum
CREATE TYPE "ReviewStatus" AS ENUM ('pending_moderation', 'published', 'rejected', 'removed', 'retracted');

-- CreateEnum
CREATE TYPE "ScreenResult" AS ENUM ('pass', 'flag_for_review', 'auto_reject');

-- CreateEnum
CREATE TYPE "ResponderRole" AS ENUM ('owner', 'listing_agent');

-- CreateEnum
CREATE TYPE "ResponseStatus" AS ENUM ('pending_moderation', 'published', 'rejected');

-- CreateEnum
CREATE TYPE "ReportTarget" AS ENUM ('review', 'property_link', 'owner_response', 'property');

-- CreateEnum
CREATE TYPE "ReporterType" AS ENUM ('visitor', 'reviewer', 'owner_agent');

-- CreateEnum
CREATE TYPE "ReportStatus" AS ENUM ('open', 'resolved_upheld', 'resolved_removed');

-- CreateEnum
CREATE TYPE "ModerationAction" AS ENUM ('approve', 'reject', 'remove', 'request_edit', 'dismiss_report', 'suspend_user', 'ban_user', 'strike', 'clear_brigading', 'mark_inactive', 'mark_off_market', 'grant_appeal', 'deny_appeal', 'approve_response', 'reject_response');

-- CreateEnum
CREATE TYPE "ReviewerStatus" AS ENUM ('active', 'cooldown', 'suspended', 'banned', 'deleted');

-- CreateTable
CREATE TABLE "private_identity"."users" (
    "id" UUID NOT NULL,
    "email_encrypted" BYTEA,
    "email_hash" TEXT,
    "phone_encrypted" BYTEA,
    "phone_hash" TEXT,
    "tier" INTEGER NOT NULL DEFAULT 0,
    "account_status" "private_identity"."AccountStatus" NOT NULL DEFAULT 'active',
    "staff_role" "private_identity"."StaffRole" NOT NULL DEFAULT 'none',
    "totp_secret_encrypted" BYTEA,
    "reviewer_id_encrypted" BYTEA,
    "onboarding_market_city" TEXT,
    "onboarding_market_state" CHAR(2),
    "onboarding_budget_band" TEXT,
    "onboarding_role" TEXT,
    "attestation_version" TEXT,
    "attested_at" TIMESTAMP(3),
    "biometric_consent_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "private_identity"."verifications" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "provider_ref_id" TEXT NOT NULL,
    "dedupe_token" TEXT,
    "status" "private_identity"."VerificationStatus" NOT NULL DEFAULT 'pending',
    "verified_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "verifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "private_identity"."banned_identities" (
    "dedupe_token" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "banned_identities_pkey" PRIMARY KEY ("dedupe_token")
);

-- CreateTable
CREATE TABLE "private_identity"."pseudonym_links" (
    "user_id" UUID NOT NULL,
    "public_reviewer_id" UUID NOT NULL,
    "linked_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pseudonym_links_pkey" PRIMARY KEY ("user_id","public_reviewer_id")
);

-- CreateTable
CREATE TABLE "private_identity"."submission_audit" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "review_id" UUID NOT NULL,
    "ip_hash" TEXT,
    "user_agent_hash" TEXT,
    "attestation_version" TEXT NOT NULL,
    "attested_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "submission_audit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "private_identity"."legal_access_log" (
    "id" UUID NOT NULL,
    "admin_user_id" UUID NOT NULL,
    "target_public_reviewer_id" UUID NOT NULL,
    "reason_code" "private_identity"."LegalReason" NOT NULL,
    "ticket_ref" TEXT NOT NULL,
    "accessed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "legal_access_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "private_identity"."sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "mfa_passed" BOOLEAN NOT NULL DEFAULT false,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "private_identity"."magic_link_tokens" (
    "id" UUID NOT NULL,
    "email_hash" TEXT NOT NULL,
    "email_encrypted" BYTEA NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "used_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "magic_link_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "private_identity"."phone_otps" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "phone_hash" TEXT NOT NULL,
    "phone_encrypted" BYTEA NOT NULL,
    "code_hash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "used_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "phone_otps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reviewers" (
    "id" UUID NOT NULL,
    "pseudonym_display" TEXT NOT NULL,
    "pseudonym_slug" TEXT NOT NULL,
    "pseudonym_region" TEXT NOT NULL,
    "market_city" TEXT NOT NULL,
    "market_state" CHAR(2) NOT NULL,
    "budget_band" TEXT NOT NULL,
    "sequence_num" INTEGER NOT NULL,
    "disclosure_role" "DisclosureRole" NOT NULL,
    "approved_review_count" INTEGER NOT NULL DEFAULT 0,
    "is_graduated" BOOLEAN NOT NULL DEFAULT false,
    "status" "ReviewerStatus" NOT NULL DEFAULT 'active',
    "cooldown_until" TIMESTAMP(3),
    "market_changed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reviewers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pseudonym_history" (
    "id" UUID NOT NULL,
    "reviewer_id" UUID NOT NULL,
    "pseudonym_display" TEXT NOT NULL,
    "pseudonym_slug" TEXT NOT NULL,
    "retired_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pseudonym_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pseudonym_counters" (
    "region" TEXT NOT NULL,
    "state" CHAR(2) NOT NULL,
    "budget_band" TEXT NOT NULL,
    "last_num" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "pseudonym_counters_pkey" PRIMARY KEY ("region","state","budget_band")
);

-- CreateTable
CREATE TABLE "reviewer_strikes" (
    "id" UUID NOT NULL,
    "reviewer_id" UUID NOT NULL,
    "review_id" UUID,
    "reason_code" TEXT NOT NULL,
    "severe" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reviewer_strikes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "properties" (
    "id" UUID NOT NULL,
    "canonical_address_key" TEXT NOT NULL,
    "street_address" TEXT NOT NULL,
    "unit" TEXT,
    "city" TEXT NOT NULL,
    "county" TEXT,
    "state" CHAR(2) NOT NULL,
    "postal_code" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "city_slug" TEXT NOT NULL,
    "market_status" "MarketStatus" NOT NULL DEFAULT 'active',
    "published_review_count" INTEGER NOT NULL DEFAULT 0,
    "median_price_opinion" INTEGER,
    "in_person_count" INTEGER NOT NULL DEFAULT 0,
    "top_tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "sold_flag_count" INTEGER NOT NULL DEFAULT 0,
    "brigading_hold" BOOLEAN NOT NULL DEFAULT false,
    "brigading_since" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "properties_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "property_links" (
    "id" UUID NOT NULL,
    "property_id" UUID NOT NULL,
    "normalized_url" TEXT NOT NULL,
    "source_domain" TEXT NOT NULL,
    "submitted_by_reviewer_id" UUID NOT NULL,
    "status" "LinkStatus" NOT NULL DEFAULT 'active',
    "broken_flag_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "property_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "link_flags" (
    "id" UUID NOT NULL,
    "reviewer_id" UUID NOT NULL,
    "property_id" UUID NOT NULL,
    "link_id" UUID,
    "kind" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "link_flags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reviews" (
    "id" UUID NOT NULL,
    "property_id" UUID NOT NULL,
    "reviewer_id" UUID NOT NULL,
    "pseudonym_at_submission" TEXT NOT NULL,
    "visit_type" "VisitType" NOT NULL,
    "price_opinion_usd" INTEGER NOT NULL,
    "user_reported_asking_price_usd" INTEGER,
    "asking_price_reported_on" TIMESTAMP(3),
    "tags" TEXT[],
    "commentary" TEXT NOT NULL,
    "status" "ReviewStatus" NOT NULL DEFAULT 'pending_moderation',
    "auto_screen_result" "ScreenResult" NOT NULL,
    "auto_screen_reasons" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "hold_reasons" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "moderator_note" TEXT,
    "last_edited_at" TIMESTAMP(3),
    "published_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appeals" (
    "id" UUID NOT NULL,
    "review_id" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMP(3),

    CONSTRAINT "appeals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "owner_responses" (
    "id" UUID NOT NULL,
    "property_id" UUID NOT NULL,
    "responder_role" "ResponderRole" NOT NULL,
    "body" VARCHAR(800) NOT NULL,
    "status" "ResponseStatus" NOT NULL DEFAULT 'pending_moderation',
    "published_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "owner_responses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reports_and_disputes" (
    "id" UUID NOT NULL,
    "target_type" "ReportTarget" NOT NULL,
    "target_id" UUID NOT NULL,
    "reporter_type" "ReporterType" NOT NULL,
    "reason_code" TEXT NOT NULL,
    "details" TEXT NOT NULL,
    "priority" TEXT NOT NULL DEFAULT 'standard',
    "status" "ReportStatus" NOT NULL DEFAULT 'open',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMP(3),

    CONSTRAINT "reports_and_disputes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "moderation_events" (
    "id" UUID NOT NULL,
    "target_type" TEXT NOT NULL,
    "target_id" UUID NOT NULL,
    "moderator_id" UUID,
    "action" "ModerationAction" NOT NULL,
    "reason_code" TEXT,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "moderation_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_hash_key" ON "private_identity"."users"("email_hash");

-- CreateIndex
CREATE UNIQUE INDEX "users_phone_hash_key" ON "private_identity"."users"("phone_hash");

-- CreateIndex
CREATE UNIQUE INDEX "verifications_provider_ref_id_key" ON "private_identity"."verifications"("provider_ref_id");

-- CreateIndex
CREATE UNIQUE INDEX "verifications_dedupe_token_key" ON "private_identity"."verifications"("dedupe_token");

-- CreateIndex
CREATE INDEX "verifications_user_id_idx" ON "private_identity"."verifications"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "pseudonym_links_public_reviewer_id_key" ON "private_identity"."pseudonym_links"("public_reviewer_id");

-- CreateIndex
CREATE INDEX "submission_audit_user_id_idx" ON "private_identity"."submission_audit"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_token_hash_key" ON "private_identity"."sessions"("token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "magic_link_tokens_token_hash_key" ON "private_identity"."magic_link_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "phone_otps_user_id_idx" ON "private_identity"."phone_otps"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "reviewers_pseudonym_display_key" ON "reviewers"("pseudonym_display");

-- CreateIndex
CREATE UNIQUE INDEX "reviewers_pseudonym_slug_key" ON "reviewers"("pseudonym_slug");

-- CreateIndex
CREATE INDEX "reviewers_market_state_market_city_budget_band_idx" ON "reviewers"("market_state", "market_city", "budget_band");

-- CreateIndex
CREATE UNIQUE INDEX "pseudonym_history_pseudonym_display_key" ON "pseudonym_history"("pseudonym_display");

-- CreateIndex
CREATE UNIQUE INDEX "pseudonym_history_pseudonym_slug_key" ON "pseudonym_history"("pseudonym_slug");

-- CreateIndex
CREATE INDEX "reviewer_strikes_reviewer_id_created_at_idx" ON "reviewer_strikes"("reviewer_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "properties_canonical_address_key_key" ON "properties"("canonical_address_key");

-- CreateIndex
CREATE INDEX "properties_state_city_slug_idx" ON "properties"("state", "city_slug");

-- CreateIndex
CREATE UNIQUE INDEX "properties_state_city_slug_slug_key" ON "properties"("state", "city_slug", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "property_links_property_id_normalized_url_key" ON "property_links"("property_id", "normalized_url");

-- CreateIndex
CREATE UNIQUE INDEX "link_flags_reviewer_id_property_id_link_id_kind_key" ON "link_flags"("reviewer_id", "property_id", "link_id", "kind");

-- CreateIndex
CREATE INDEX "reviews_property_id_status_idx" ON "reviews"("property_id", "status");

-- CreateIndex
CREATE INDEX "reviews_reviewer_id_created_at_idx" ON "reviews"("reviewer_id", "created_at");

-- CreateIndex
CREATE INDEX "reviews_status_created_at_idx" ON "reviews"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "appeals_review_id_key" ON "appeals"("review_id");

-- CreateIndex
CREATE INDEX "owner_responses_property_id_status_idx" ON "owner_responses"("property_id", "status");

-- CreateIndex
CREATE INDEX "reports_and_disputes_status_priority_created_at_idx" ON "reports_and_disputes"("status", "priority", "created_at");

-- CreateIndex
CREATE INDEX "moderation_events_target_type_target_id_idx" ON "moderation_events"("target_type", "target_id");

-- AddForeignKey
ALTER TABLE "private_identity"."verifications" ADD CONSTRAINT "verifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "private_identity"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "private_identity"."pseudonym_links" ADD CONSTRAINT "pseudonym_links_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "private_identity"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "private_identity"."sessions" ADD CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "private_identity"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pseudonym_history" ADD CONSTRAINT "pseudonym_history_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "reviewers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviewer_strikes" ADD CONSTRAINT "reviewer_strikes_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "reviewers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "property_links" ADD CONSTRAINT "property_links_property_id_fkey" FOREIGN KEY ("property_id") REFERENCES "properties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "property_links" ADD CONSTRAINT "property_links_submitted_by_reviewer_id_fkey" FOREIGN KEY ("submitted_by_reviewer_id") REFERENCES "reviewers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "link_flags" ADD CONSTRAINT "link_flags_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "reviewers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "link_flags" ADD CONSTRAINT "link_flags_property_id_fkey" FOREIGN KEY ("property_id") REFERENCES "properties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "link_flags" ADD CONSTRAINT "link_flags_link_id_fkey" FOREIGN KEY ("link_id") REFERENCES "property_links"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_property_id_fkey" FOREIGN KEY ("property_id") REFERENCES "properties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "reviewers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appeals" ADD CONSTRAINT "appeals_review_id_fkey" FOREIGN KEY ("review_id") REFERENCES "reviews"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "owner_responses" ADD CONSTRAINT "owner_responses_property_id_fkey" FOREIGN KEY ("property_id") REFERENCES "properties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
