# PRD → implementation map

> **Beta changes (Dec 31, 2026):** FR-04's document IDV and SMS were replaced by social login (Google, Facebook, X) + confirmed email, with an optional $1 Stripe verification (one card = one account; bans block the card). Free accounts post as "Unverified" and are always moderated. Any U.S. address is accepted. Admin pages run only locally (`ADMIN_UI_ENABLED`), with `npm run mod` for command-line moderation. Policies can redirect to Enzuzo. Rows below describe the original build where they differ.

Status: ✅ built and tested · 🟡 built, needs counsel/vendor input · ⏭ later phase per PRD §6

## Builder instructions

| # | Instruction | Status | Where |
| --- | --- | --- | --- |
| 1 | Standalone repo | ✅ | this repo |
| 2 | Mocked providers behind interfaces, dev toggles for pass/fail/duplicate/flagged | ✅ | `src/lib/providers/*`, `/verify/mock-idv`, `/admin/dev` |
| 3 | Zero MLS data, zero scraping, no fetched photos/OG/specs | ✅ | no fetcher exists; `tests/integration` asserts zero outbound HTTP |
| 4 | `private_identity` schema isolated from `public` | ✅ | `prisma/schema.prisma`, `prisma/sql/roles.sql`, `src/lib/public-data.ts` |
| 5 | `PUBLIC_LAUNCH_ENABLED=false` keeps search engines out (beta: no password lock, by request) | ✅ | `src/middleware.ts`, `src/app/robots.ts` |
| 6 | Next.js App Router, Tailwind, Postgres/Prisma multi-schema, Redis-backed limiter interface, magic link + HttpOnly cookies | ✅ | Prisma 7 + `pg` adapter; `src/lib/ratelimit.ts` (memory / Upstash) |

## Functional requirements

| ID | Requirement | Status | Where | Test |
| --- | --- | --- | --- | --- |
| FR-01 | Zero MLS / zero scraping | ✅ | `src/lib/reviews.ts` (`submitReview`) | "FR-01: submitting a URL makes zero outbound HTTP requests" |
| FR-02 | Link normalization | ✅ | `src/lib/url.ts` | `tests/unit/url.test.ts` |
| FR-03 | Address dedupe | ✅ | `src/lib/providers/address.ts`, `submitReview` | "FR-03: two portal URLs … merge" |
| FR-04 | Tiered verification & dedupe | ✅ | `src/lib/verification.ts`, `requireReviewer()` | "FR-04: blocks a duplicate identity" |
| FR-05 | Structured form, ranges, one active review, edit once/30 days | ✅ | `validateReviewFields`, `editReview`, migration 0002 | "FR-05 …", "edits re-enter moderation …" |
| FR-06 | Pseudonyms, rollup < 15,000, monotonic #n | ✅ | `allocatePseudonym`, `pseudonym_counters` | `tests/unit/pseudonym.test.ts`, "never reuses #{n}" |
| FR-07 | Automated pre-screening with reason codes | ✅ | `src/lib/providers/moderation.ts` | `tests/unit/screener.test.ts` (all §12.3 examples) |
| FR-08 | Human queue for first 3 / flagged / brigading; immutable events | ✅ | `/admin/queue`, `moderation_events` trigger | "FR-08 …", "audit tables are append-only" |
| FR-09 | Median only at ≥ 3, disclaimer always | ✅ | `recomputePropertyStats`, `PriceDisclaimer` | "FR-09 …" |
| FR-10 | Reports, disputes, one owner response, one appeal in 14 days | ✅ | `src/lib/disputes.ts`, `/dispute`, `appealReview` | "FR-10 …", "appeals …" |
| FR-11 | Dead links & off-market (2 flags or 1 moderator) | ✅ | `flagLinkOrSold`, `setLinkOrMarketStatus` | "FR-11 …" |
| FR-12 | 5/day, 20/month, IP limits, brigading ≥ 5 in 24h | ✅ | `assertRateLimits`, `RATE`, `submitReview` | "FR-12 …" (×2) |
| FR-13 | SSR, canonicals, BreadcrumbList JSON-LD, sitemaps, noindex on 0-review | ✅ | `src/app/p|b|markets`, `JsonLd.tsx`, `/sitemap.xml` | "0-review pages are not indexable …" |
| FR-14 | PII only in `private_identity`; deletion redacts, keeps fraud hashes | ✅ | `src/lib/account.ts` | "FR-14 …", "no PII … in any public payload" |

## Other sections

| Section | Status | Notes |
| --- | --- | --- |
| §5.1 asking-price flag | 🟡 | `ALLOW_USER_REPORTED_ASKING_PRICE`; label "User-reported on [date]; unverified, check linked listing." Counsel decides. |
| §5.3 legal-process-only disclosure | ✅ | `src/lib/legal.ts`; logs before reading; `/admin/audit` |
| §5.4 90-day market change + "Previously reviewed as…" | ✅ | `changeMarket`, `pseudonym_history`, old slugs 301 |
| §5.5 no Product/LocalBusiness AggregateRating | ✅ | only `WebPage` + `BreadcrumbList` emitted |
| §5.7 single launch market, free, no pay-to-remove | ✅ | `LAUNCH_MARKET`; no payment code exists |
| §7 Flow D DMCA | 🟡 | `/policies/dmca` page; designated agent must be registered |
| §11.2 BIPA consent step | 🟡 | `IDV_BIOMETRIC_ENABLED` shows a written-consent step; default non-biometric |
| §12.2 SLAs, strikes | ✅ | SLA timers in queue/disputes; warning → 14-day cooldown → ban via dedupe_token |
| §13 robots | ✅ | disallows `/admin`, `/account`, `/verify`, `/submit`, `/api/` (and everything while gated) |
| §14 CSP, escaping, encryption | ✅ | nonce CSP in middleware; no raw HTML from user text; AES-256-GCM for email/phone/TOTP |
| §15 admin console, MFA | ✅ | TOTP, forced in production |
| §16 metrics | ✅ | `/admin` overview, `src/lib/metrics.ts` |
| §17 legal gate | 🟡 | `docs/LAUNCH-CHECKLIST.md` |
| Later phases (PWA share target, link-health worker, sockpuppet clustering, digests, analytics product) | ⏭ | not built, per §6 |

## Interpretations made where the PRD was open

- **Low-effort vs. policy rejections.** Low-effort screener hits (too short, shouting, filler, links) are returned to the author to fix and nothing is saved. Policy hits (PII, Fair Housing, insults, solicitation) are saved as `rejected`, get an automatic strike, and show up under "Auto-rejected (enforcement)" so a moderator can confirm a ban. Bans are never automatic.
- **Defect accusations** are `flag_for_review`, never auto-rejected; the moderator makes the call (PRD §12.1 #5 vs. the §12.3 table).
- **Graduation** = 3 approved reviews and zero strikes ever. Graduated reviews still pass the screener and brigading check.
- **Edits** always re-enter moderation. An edit the screener would reject is refused without saving, so the published version stays up.
- **Account deletion** retracts the user's reviews (they leave public pages) and keeps the IDV dedupe token so bans can't be evaded.
- **Forward lookup** (signed-in user → own reviewer) uses an app-encrypted column on `users`; the reverse lookup (pseudonym → person) exists only in `pseudonym_links`, which the app role cannot `SELECT`.
