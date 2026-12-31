-- PRD §14 / Phase 3 — Postgres roles that enforce identity isolation.
-- Run once per environment as the database owner AFTER migrations. Replace the passwords.
--   app_rw        → DATABASE_URL          (the web app)
--   app_public_ro → DATABASE_URL_PUBLIC_READ (public pages, sitemaps, public APIs)
--   app_legal     → DATABASE_URL_LEGAL    (legal_admin lookups only)

CREATE ROLE app_rw        LOGIN PASSWORD 'change-me-rw';
CREATE ROLE app_public_ro LOGIN PASSWORD 'change-me-ro';
CREATE ROLE app_legal     LOGIN PASSWORD 'change-me-legal';

-- public schema
GRANT USAGE ON SCHEMA public TO app_rw, app_public_ro, app_legal;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_rw;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO app_public_ro, app_legal;
REVOKE UPDATE, DELETE ON public.moderation_events FROM app_rw;   -- append-only (also enforced by trigger)
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO app_public_ro, app_legal;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_rw;

-- private_identity: the public-read role gets nothing at all
REVOKE ALL ON SCHEMA private_identity FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA private_identity FROM app_public_ro;
GRANT USAGE ON SCHEMA private_identity TO app_rw, app_legal;

-- App role: what auth, verification and submission need — and no SELECT on the pseudonym→person link
GRANT SELECT, INSERT, UPDATE, DELETE ON private_identity.users, private_identity.sessions, private_identity.oauth_accounts,
  private_identity.magic_link_tokens, private_identity.phone_otps, private_identity.verifications TO app_rw;
GRANT SELECT, INSERT ON private_identity.banned_identities TO app_rw;
GRANT INSERT ON private_identity.pseudonym_links, private_identity.submission_audit TO app_rw;
GRANT EXECUTE ON FUNCTION private_identity.ban_identity_for_reviewer(uuid, text) TO app_rw;
GRANT EXECUTE ON FUNCTION public.forbid_audit_mutation() TO app_rw;

-- Legal role: read the link and identity, append to the access log
GRANT SELECT ON private_identity.pseudonym_links, private_identity.users, private_identity.verifications TO app_legal;
GRANT SELECT, INSERT ON private_identity.legal_access_log TO app_legal;

-- The ban function runs as its owner (SECURITY DEFINER); make sure the owner is the migration/owner role.
