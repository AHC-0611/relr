Product Requirements Document: [Product Name]

**Document Type:** Standalone Product Requirements Document (PRD)
**Date:** December 30, 2026
**Status:** Draft for Engineering Build and Legal Review
**Intended Builder:** Grok Build (AI coding agent) or an independent engineering team

> **Legal Notice:** This document is a product specification, not legal advice. Nothing in this PRD certifies [Product Name] as compliant with federal, state, or local law, or with any Multiple Listing Service (MLS) rule. The operator must obtain written sign-off from qualified real estate, privacy, and First Amendment counsel before public launch.

---

## Instructions for the Builder

Read this section before writing code.

1. **Standalone Repository:** Create a brand-new, standalone git repository owned by the builder or the operator. Do not place this code inside any existing brokerage, MLS, or third-party product repository.
2. **Mocked External Providers for MVP:** Place third-party identity verification (IDV), SMS/phone verification, address standardization, and automated text moderation behind clean TypeScript interfaces. Ship deterministic mock implementations (with an admin/dev toggle to simulate `pass`, `fail`, `duplicate`, and `flagged` states) so every flow works without paid vendor keys.
3. **Zero MLS Data and Zero Scraping:** Do not integrate any MLS or IDX feed. Do not scrape portal websites. Do not fetch or store listing photos, Open Graph previews, listing descriptions, agent bios, or property specs from external URLs.
4. **Strict Data Separation:** Keep verified identity records in a separate PostgreSQL schema (`private_identity`) isolated from the public application schema (`public`). Public pages and APIs must never return real names, emails, phone numbers, raw IPs, or verification tokens.
5. **No Public Launch Before Legal Gate:** Ship with `PUBLIC_LAUNCH_ENABLED=false` (staging gate behind basic auth) until counsel signs off on every item in Section 17.
6. **Recommended Default Stack:** Next.js (App Router, TypeScript) for server-side rendering (SSR) and SEO; Tailwind CSS; PostgreSQL with Prisma ORM (multi-schema `public` and `private_identity`); Redis (e.g., Upstash) behind a rate-limiter interface; passwordless magic-link auth with HttpOnly cookies; deployed on Vercel, Render, or Fly.io with managed Postgres.

---

## 1. Overview and Goals

[Product Name] is a public website where verified homebuyers post structured reviews and price opinions on residential properties currently listed for sale, anchored by user-submitted links to public listing pages on any site.

Buyers openly review cars, hotels, and electronics, yet structured buyer feedback on for-sale homes rarely exists outside scattered social threads. Real estate portals rely on MLS data feeds and agent ad revenue, creating structural incentives against candid buyer commentary.

### Primary Goals

1. **Transparent pricing and market feedback:** Let active buyers share what they think a home is worth, what stood out during a tour or online review, and why they passed.
2. **Independence from MLS feeds:** Accept a link to any public listing page without hosting MLS data, listing photos, or copyrighted descriptions.
3. **Verified accountability with public anonymity:** Verify each reviewer as a unique real person internally while displaying a consistent, SEO-friendly pseudonym publicly (for example, `Massapequa NY Buyer, $500K #1`).
4. **Block low-effort posts, spam, and abuse:** Combine a structured review form, automated pre-publication screening, and a human moderation queue to stop trolling, harassment, defamation, and discriminatory content.
5. **Organic search distribution:** Publish server-rendered property pages, buyer profile pages, and city/budget hub pages linking out to public listing sources, without requiring a browser extension.

---

## 2. Non-Goals

- **Not a brokerage or MLS participant:** Does not represent buyers or sellers, transmit binding offers, schedule showings, or hold MLS membership.
- **Not a listing portal:** Does not host property photos, floor plans, listing descriptions, bed/bath/square-footage tables, agent lead forms, or IDX feeds.
- **Not an appraisal or automated valuation model (AVM):** Does not compute or publish an official valuation. All prices are user-submitted opinions or simple descriptive medians of those opinions.
- **Not a general social network or agent directory:** No direct messages, photo uploads, open forum threads, or agent star-rating pages in the MVP.
- **Not pay-to-remove:** Sellers, owners, and agents cannot pay to hide, suppress, or delete compliant reviews.

---

## 3. Users and Roles

| Role | Description | Key Permissions |
| :--- | :--- | :--- |
| **Anonymous Visitor** | Unauthenticated user or search crawler. | Browse indexable property, buyer, and hub pages; click outbound listing links; submit rate-limited abuse reports. |
| **Verified Buyer Reviewer (Tier 2)** | Consumer who passed email/phone + third-party ID verification and conflict attestation. | Submit listing links and structured reviews (subject to moderation), edit/retract own reviews within policy, view private dashboard, appeal rejections. |
| **Disclosed Industry / Local Reviewer** | Tier 2 user who self-discloses an affiliation (agent, broker, investor, or neighbor). | Same submission rights, with a visible disclosure badge (e.g., "Disclosed Industry Participant"). Barred from reviewing own or directly competing listings. |
| **Owner / Listing Agent Claimant** | Property owner or listing agent disputing a review or posting a response. | Submit policy/defamation/PII disputes or DMCA notices; submit one moderated "Owner/Agent Response" per property (no power to delete compliant opinions). |
| **Moderator / Admin** | Operator staff managing queues and enforcement. | Approve, reject, or request edits on reviews; resolve disputes; suspend/ban accounts. Only `legal_admin` roles may query `private_identity` under audited logging. |

---

## 4. Lessons from Prior Attempts Mapped to Requirements

Researched historical facts (with source URLs) are kept strictly separate from commenter-sourced observations drawn from a December 2026 LinkedIn discussion (24 comments from brokers, former portal staff, proptech founders, and MLS specialists).

### 4.1 Researched History

1. **Redfin "Sweet Digs" Blog and NWMLS $50,000 Fine (May 2007):**
- **Fact:** The Northwest Multiple Listing Service (NWMLS) fined Redfin $50,000 and threatened to cut off its daily listing data feed over Redfin's "Sweet Digs" blog (15 freelance writers reviewing ~1,000 homes in Seattle and San Francisco over five months). NWMLS cited Rule 190 (prohibiting brokers from advertising another member's listing without permission) after at least nine broker complaints, and stated MLS feed data could not be supplemented or altered. Redfin shut down the reviews to preserve its feed.
- **Source:** Seattle Post-Intelligencer, https://www.seattlepi.com/business/article/redfin-fined-50-000-shuts-down-home-reviews-1237750.php
- **Requirement mapping:** Zero MLS membership, zero IDX feeds, zero hosted listing copy or photos (`FR-01`, Section 17).

2. **NAR Model MLS Rules on Third-Party Comments and AVMs (Adopted May 2012):**
- **Fact:** NAR Model MLS Rules Section 18.2.8 requires any IDX display controlled by an MLS Participant or subscriber that enables third-party comments/reviews or automated value estimates (or hyperlinks to them alongside a listing) to disable those features for a seller's listing upon seller request.
- **Sources:** NAR Handbook on Multiple Listing Policy, Section 18.2.8 (https://nar.realtor/handbook-on-multiple-listing-policy/c-model-rules-and-regulations-for-an-mls-operated-as-a-committee-of-an-association-of-realtors); CVR MLS Section 11.2.8 (https://resourcecenter.cvrmls.com/article-11-internet-data-exchange-idx/section-11-2-8-comments-and-automated-valuation-models-avm/).
- **Requirement mapping:** Operate through a legal entity completely separate from any brokerage or MLS participant (Section 17).

3. **Zillow Q&A and Zillow Advice:**
- **Fact:** Zillow launched a Q&A service in April 2007 and expanded it into "Zillow Advice" in December 2008. Zillow later discontinued Zillow Advice (an archived forum copy of Zillow's notice cites reallocating product development resources; an official Zillow press release with the exact shutdown date could not be independently verified). Zillow's current review system covers real estate professionals rather than active home listings.
- **Sources:** TechCrunch (Apr. 3, 2007), https://techcrunch.com/2007/04/03/zillow-back-from-spring-break-with-new-features/; Zillow MediaRoom (Dec. 16, 2008), https://zillow.mediaroom.com/2008-12-16-Zillow-com-Launches-Zillow-Advice; City-Data Forum archive, https://www.city-data.com/forum/real-estate/2746325-zillow-advice-shutting-down-re-agent.html.
- **Requirement mapping:** Stay narrowly focused on structured active-listing reviews and price opinions rather than generic real estate Q&A.

4. **Browser-Extension Approaches (e.g., zComments):**
- **Fact:** Chrome extensions that overlay comments on Zillow (such as zComments, https://www.zcomments.io/, publicly reporting ~270+ users and ~156 homes with conversations) face heavy install friction before users see value.
- **Requirement mapping:** Zero-install mobile and desktop web flow (paste a link) plus SEO-indexed pages (`FR-02`, Section 13).

### 4.2 Commenter-Sourced Industry Observations (Unverified Anecdotes)

| Commenter Observation (Dec 2026 LinkedIn Thread) | Mapped Product Requirement |
| :--- | :--- |
| Anonymous commenters posted false, malicious, or bored remarks on a Virginia attempt ~20 years ago; verifying real identities first could curb abuse. | Mandatory Tier 2 real-person IDV before publishing, one account per person, internal audit trail (Section 11). |
| Former portal executive cited lawsuits threats from homeowners, agents accusing rival agents of attacking listings, and angry neighbors. | Mandatory conflict attestation and disclosure badges, opinion-vs-fact moderation, formal owner/agent dispute and response path (Section 12). |
| Portals avoid candid reviews to protect agent ad revenue; a Chrome extension attempt struggled to get installs. | Independent operator, zero-install mobile link-paste flow, single-market launch to build density (Section 5.7). |
| A free-text comment alone is not actionable compared to making an offer. | Structured review form (price opinion, visit type, neutral pros/cons tags) and aggregate property summary at `>= 3` reviews, without acting as a broker (`FR-05`, `FR-09`). |
| Without a free, specialized tool, buyers default to Reddit or Facebook; seller-funded profit motives destroy trust. | Free for buyers; hard ban on pay-to-remove monetization (Section 5.7). |

---

## 5. Resolved Design Tensions and Defaults

1. **Listing Info vs. Prices and Addresses:** Zero scraping, zero MLS/IDX feeds, and zero Open Graph previews, photos, descriptions, or property specs. The user-entered, standardized **street address** is the minimum public identifier. Every review requires a **Buyer Price Opinion** ("What I would pay"), labeled as personal opinion, not an appraisal or offer. **User-Reported Asking Price (Counsel Flag):** Allow an optional user-typed "Asking price when I viewed this listing" field labeled "User-reported on [date]; unverified, check linked listing." Gate it behind `ALLOW_USER_REPORTED_ASKING_PRICE=true` so counsel can require turning it off before launch if any MLS/data concern arises.
2. **Links from Any Site:** Deduplicate multiple portal URLs for the same normalized address onto **one Property Page** (`property_links` table). Accept only `https://` URLs with valid public hostnames; strip tracking params (`utm_*`, `fbclid`, `gclid`, `ref`, `msclkid`) and fragments; reject IP literals, `localhost`, private IP ranges, URL shorteners, and blocklisted domains. **No server-side fetching in MVP** (eliminates scraping and SSRF by design; any future link-health worker must use an isolated egress-restricted worker with DNS rebinding/private-IP blocks and HEAD-only requests). Dead links and sold homes are flagged by two verified users (or one moderator) to mark links `inactive` and properties `off_market` with an archival banner while preserving review history.
3. **Verification, Conflicts, and Audit Trail:** Tiered path (Tier 0 browse, Tier 1 email + SMS, Tier 2 vendor-hosted IDV). Vendor holds/deletes ID documents; operator stores only verification status, timestamp, vendor reference ID, and a salted `dedupe_token` enforcing one account per person. Mandatory onboarding role attestation (consumer vs. disclosed agent/investor/neighbor) plus per-review non-owner/unpaid attestation. "Tracking verified by us" is implemented as an isolated `private_identity` audit table linking pseudonyms to verified users, disclosed **only** under valid legal process (court order or subpoena) with user notice unless legally prohibited.
4. **Pseudonyms and Small-Market Re-Identification:** System-assigned, non-editable format `{City} {ST} Buyer, ${BudgetBand} #{n}` (e.g., `Massapequa NY Buyer, $500K #1`). Fixed budget bands: `$250K` (under `$300K`), `$50K` steps from `$300K` to `$1M`, `$250K` steps from `$1.25M` to `$2M`, and `$2M+`. Counter `#{n}` increments monotonically per `(city, state, budget_band)` and is never reused. Users may change market or budget once every 90 days (new handle issued; prior reviews remain linked to immutable `reviewer_id` with a "Previously reviewed as..." note). **Small-market rule:** Cities with population `< 15,000` (static U.S. Census lookup) roll up to `{County} County {ST} Buyer` to reduce re-identification risk.
5. **SEO and Rich Results:** Server-render Property, Buyer, and City/Budget Hub pages with canonicals, XML sitemaps, `noindex, follow` on 0-review pages, and `rel="ugc nofollow noopener noreferrer"` outbound links. Do **not** emit `Product` or `LocalBusiness` `AggregateRating` schema to chase star snippets; Google Search Central does not list residential property addresses as an eligible review-snippet type (Section 13).
6. **Moderation:** Structured form + automated pre-publication screening + human moderation queue for all new reviewers' first 3 reviews and any flagged or brigaded submission. Full rules and accept/reject examples are in Section 12.
7. **Actionability, Cold Start, and Monetization:** Summarize aggregate buyer signal on property pages once `>= 3` reviews exist (median buyer price opinion, in-person vs. online-only split, top tags) without transmitting legal offers. Launch in **one geographic market** (`LAUNCH_MARKET` config) using a fast mobile link-paste flow (no browser extension). Keep free for buyers; defer monetization with a hard ban on pay-to-remove or sentiment-conditioned fees.

---

## 6. MVP Scope vs. Later Phases

| Area | MVP (Phases 0 to 3) | Later Phases |
| :--- | :--- | :--- |
| **Listing Links** | Paste any `https://` URL + confirm address; dedupe onto one property page; user-flagged dead links/sold status. | Mobile PWA Web Share Target; isolated HEAD-only link-health worker. |
| **Verification** | Tier 1 (email + SMS) + Tier 2 (IDV interface, mocked in MVP); one account per person; conflict attestation. | Optional non-PII open-house date confirmation or pre-approval tier badge. |
| **Reviews** | Structured form (visit type, price opinion, optional flag-gated asking price, neutral tags, 80 to 1,200 char opinion). | Price-opinion timeline chart for homes listed across multiple months. |
| **Moderation** | Automated screener + human queue + abuse reports + appeals + owner/agent dispute and moderated response. | Automated sockpuppet/cluster detection across IP/device signals. |
| **SEO & Discovery** | SSR Property, Buyer, and City/Budget Hub pages; XML sitemaps; canonicals; `noindex` on thin pages. | Saved market searches and email digests for new verified reviews. |
| **Monetization** | None (100% free). | Non-conflicted anonymized market-sentiment analytics (subject to counsel). |

---

## 7. Core User Flows

### Flow A: Buyer Onboarding and Verification
1. Visitor clicks "Write a Review," enters email, and completes magic-link login (Tier 1 step 1).
2. User verifies mobile phone via SMS OTP (disposable emails and VoIP numbers blocked; mocked in MVP).
3. User chooses shopping market (City, State) and target budget band, and signs the role/conflict attestation (Consumer Buyer vs. Disclosed Agent/Broker vs. Disclosed Investor/Neighbor).
4. User completes Tier 2 IDV via the provider interface (MVP mock lets tester choose `pass`, `fail`, or `duplicate`).
5. On pass and unique `dedupe_token`, system assigns the permanent pseudonym (rolling up towns `< 15,000` pop to county) and enables review submission.

### Flow B: Adding a Listing Link and Submitting a Review
1. Verified user clicks "Review a Listing" and pastes a public listing URL.
2. System validates and normalizes the URL without fetching it.
3. User enters or confirms the street address; `AddressNormalizer` maps it to an existing or new `public.properties` row and attaches the link to `public.property_links`.
4. User completes the structured form:
- **Visit Type (required):** `in_person` ("Toured in person") or `online_only` ("Reviewed online only").
- **Buyer Price Opinion (required):** Whole dollar amount ("What I would pay").
- **User-Reported Asking Price (optional, flag-gated):** Whole dollar amount with unverified disclaimer.
- **Structured Tags (required, 1 to 4):** Neutral property-only allowlist (`Needs cosmetic updates`, `Major renovation needed`, `Priced above recent comps`, `Strong layout`, `Busy road / noise`, `Small lot`, `Good value for area`). Zero demographic or people-related tags.
- **Written Opinion (required, 80 to 1,200 chars):** Prompted to share personal observations on pricing, layout, or condition without unverified defect accusations or personal details.
- **Conflict Checkbox (required):** Confirms non-ownership, non-representation of seller, and no payment/incentive.
5. Automated screener runs synchronously; review enters `pending_moderation` (or `published` if reviewer is graduated and screener returns `pass` with no brigading hold).

### Flow C: Public Browsing and Outbound Discovery
1. Visitor lands on a Property Page, Buyer Page, or Market Hub Page from search.
2. Property Page renders canonical address, non-appraisal/non-MLS disclaimer, aggregate signal (if `>= 3` published reviews), outbound "Public Listing Links" (`View on [zillow.com](http://zillow.com/)`, etc.), published reviews (pseudonym, disclosure badge, visit type, price opinion, tags, commentary, date, "Report" link), and any approved Owner/Agent Response.

### Flow D: Owner or Listing Agent Dispute, Takedown, or Response
1. Claimant clicks "Dispute or Respond" on a Property Page or review and selects:
- **Policy / Defamation / PII Report:** High-priority moderation ticket specifying the exact disputed statement.
- **DMCA Notice:** Links to designated DMCA agent form at `/policies/dmca`.
- **Owner/Agent Response:** Requires verified email/phone and authority attestation; permits one moderated response per property (max 800 chars), displayed as "Owner/Agent Response" without removing compliant buyer reviews.

---

## 8. Functional Requirements

| ID | Requirement | Acceptance Criteria |
| :--- | :--- | :--- |
| **FR-01** | **Zero MLS / Zero Scraping** | No MLS/IDX code, no server-side URL fetcher, no property photo uploads. Automated test proves submitting a URL makes zero outbound HTTP requests from the server. |
| **FR-02** | **Universal Link Normalization** | Accepts valid `https://` URLs; strips tracking params and fragments; rejects non-HTTPS, IP literals, localhost/private hosts, shorteners, and blocklisted domains with inline errors. |
| **FR-03** | **Address Deduplication** | `AddressNormalizer` maps different portal URLs for the same street address to one `property_id` and stores each unique URL in `property_links`. |
| **FR-04** | **Tiered Verification & Dedupe** | Blocks `/submit` until Tier 2 is `verified`. Rejects signup if `dedupe_token` already exists in `private_identity.verifications`. |
| **FR-05** | **Structured Review Form** | Enforces visit type, price opinion (`$10,000` to `$100,000,000`), 1 to 4 allowlisted tags, 80 to 1,200 char commentary, and conflict checkbox. Hides asking-price field when `ALLOW_USER_REPORTED_ASKING_PRICE=false`. Max one active review per reviewer per property (editable once per 30 days, re-entering moderation). |
| **FR-06** | **Pseudonym Generation** | Assigns `{City} {ST} Buyer, ${BudgetBand} #{n}` automatically at Tier 2. Rolls up towns `< 15,000` population to county. Monotonic, non-reused `#{n}`. |
| **FR-07** | **Automated Pre-Screening** | `ModerationScreener` checks min length/entropy, profanity, PII regex, Fair Housing terms, URLs in body, and defect-accusation heuristics; returns `pass`, `flag_for_review`, or `auto_reject` with reason codes. |
| **FR-08** | **Human Moderation Queue** | Holds all reviews from users with `< 3` approved reviews, all `flag_for_review` items, and brigading-held reviews in `/admin/queue`. Every moderator action logs an immutable `moderation_events` row. |
| **FR-09** | **Aggregate Signal Threshold** | Displays median buyer price opinion only when `published_review_count >= 3`. Always displays the non-appraisal/non-offer disclaimer. |
| **FR-10** | **Reports, Disputes & Appeals** | Supports visitor abuse reports, owner/agent disputes, one moderated owner response per property, and one reviewer appeal per rejected review within 14 days. |
| **FR-11** | **Dead Links & Off-Market** | Two verified user flags (or one moderator action) mark a link `inactive` or a property `off_market` with an archival banner; historical reviews stay visible. |
| **FR-12** | **Rate Limits & Anti-Brigading** | Caps reviewers at 5 reviews/day and 20/month; rate-limits signups and reports per IP; triggers `brigading_alert` hold if a property receives `>= 5` reviews in 24 hours. |
| **FR-13** | **SEO & Sitemaps** | SSR on all public routes, canonical tags, `BreadcrumbList` JSON-LD, dynamic XML sitemaps, and `noindex, follow` on 0-review pages. |
| **FR-14** | **Identity Isolation & Deletion** | PII stored only in `private_identity`. Account deletion redacts private contact fields while retaining minimal fraud/ban hashes per retention policy. |

---

## 9. Data Model

PostgreSQL uses two isolated schemas: `public` (web app) and `private_identity` (auth, verification, and audited legal access only, using a separate DB role in production).

### 9.1 `private_identity` Schema (Restricted)

- **`users`**: `id` (UUID PK), `email_encrypted` (bytea), `email_hash` (text unique), `phone_encrypted` (bytea), `phone_hash` (text unique), `tier` (`0|1|2`), `account_status` (`active|suspended|banned|deleted`), `created_at`, `updated_at`.
- **`verifications`**: `id` (UUID PK), `user_id` (FK), `provider` (text), `provider_ref_id` (text unique), `dedupe_token` (text unique), `status` (`pending|verified|failed|expired`), `verified_at`, `created_at`.
- **`pseudonym_links`**: `user_id` (FK), `public_reviewer_id` (UUID unique; matches `[public.reviewers.id](http://public.reviewers.id/)` with no cross-schema FK visible to public role), `linked_at`.
- **`submission_audit`**: `id` (UUID PK), `user_id`, `review_id`, `ip_hash`, `user_agent_hash`, `attestation_version`, `attested_at`.
- **`legal_access_log`**: `id` (UUID PK), `admin_user_id`, `target_public_reviewer_id`, `reason_code` (`subpoena|court_order|fraud_investigation`), `ticket_ref`, `accessed_at`.

### 9.2 `public` Schema (Application)

- **`reviewers`**: `id` (UUID PK), `pseudonym_display` (text unique), `pseudonym_slug` (text unique), `market_city`, `market_state` (char 2), `budget_band`, `sequence_num` (int), `disclosure_role` (`consumer_buyer|disclosed_agent|disclosed_investor|disclosed_neighbor`), `approved_review_count` (int), `is_graduated` (bool), `created_at`.
- **`properties`**: `id` (UUID PK), `canonical_address_key` (text unique), `street_address`, `unit` (nullable), `city`, `state` (char 2), `postal_code`, `slug` (text unique), `market_status` (`active|off_market`), `published_review_count` (int), `median_price_opinion` (int nullable; populated only when `published_review_count >= 3`), `created_at`, `updated_at`.
- **`property_links`**: `id` (UUID PK), `property_id` (FK), `normalized_url` (unique per property), `source_domain`, `submitted_by_reviewer_id` (FK), `status` (`active|inactive|blocked`), `broken_flag_count` (int), `created_at`.
- **`reviews`**: `id` (UUID PK), `property_id` (FK), `reviewer_id` (FK), `visit_type` (`in_person|online_only`), `price_opinion_usd` (int), `user_reported_asking_price_usd` (int nullable), `tags` (text[]), `commentary` (text), `status` (`pending_moderation|published|rejected|removed|retracted`), `auto_screen_result` (`pass|flag_for_review|auto_reject`), `auto_screen_reasons` (text[]), `published_at`, `created_at`, `updated_at`. Unique partial index on `(property_id, reviewer_id)` where `status IN ('pending_moderation', 'published')`.
- **`owner_responses`**: `id` (UUID PK), `property_id` (FK), `responder_role` (`owner|listing_agent`), `body` (text, max 800 chars), `status` (`pending_moderation|published|rejected`), `published_at`, `created_at`.
- **`reports_and_disputes`**: `id` (UUID PK), `target_type` (`review|property_link|owner_response`), `target_id` (UUID), `reporter_type` (`visitor|reviewer|owner_agent`), `reason_code`, `details`, `status` (`open|resolved_upheld|resolved_removed`), `created_at`, `resolved_at`.
- **`moderation_events`**: `id` (UUID PK), `target_type`, `target_id`, `moderator_id`, `action` (`approve|reject|remove|request_edit|dismiss_report|suspend_user`), `reason_code`, `notes`, `created_at`.

---

## 10. Pages and Routes

| Route | Purpose | Rendering | Indexable |
| :--- | :--- | :--- | :--- |
| `/` | Homepage: value prop, paste-a-link CTA, launch market highlights, recent verified reviews. | SSR | Yes |
| `/p/[state]/[city]/[address-slug]` | Property Page: canonical address, disclaimer, aggregate summary (`>= 3`), outbound listing links, reviews, owner response, dispute CTA. | SSR | Yes if `published_review_count >= 1`, else `noindex, follow` |
| `/b/[pseudonym-slug]` | Buyer Profile Page: pseudonym, disclosure badge, reviewed properties with outbound source links and reviews. | SSR | Yes if `approved_review_count >= 1`, else `noindex, follow` |
| `/markets/[state]/[city]` | City Hub Page: reviewed properties in city and links to budget sub-hubs. | SSR | Yes if `>= 1` reviewed property, else `noindex, follow` |
| `/markets/[state]/[city]/[budget-slug]` | City + Budget Hub Page: buyers and reviewed properties in that budget band. | SSR | Yes if `>= 1` reviewed property, else `noindex, follow` |
| `/submit`, `/verify`, `/account`, `/dispute` | Authenticated submission, onboarding/IDV, private dashboard, and owner dispute forms. | CSR/SSR | `noindex` |
| `/policies/guidelines`, `/policies/privacy`, `/policies/terms`, `/policies/dmca` | Public moderation rules, privacy policy, terms of service, and DMCA agent page. | SSR | Yes |
| `/admin/queue`, `/admin/disputes`, `/admin/users`, `/admin/audit` | Role-gated moderator and admin console. | CSR | `noindex` |
| `/sitemap.xml`, `/sitemaps/[type]-[page].xml` | Dynamic XML sitemaps containing only indexable URLs. | SSR | Yes |

---

## 11. Verification Specification

### 11.1 Provider Interface (`IdentityVerificationProvider`)
```ts
export interface VerificationStartResult {
sessionId: string;
clientTokenOrUrl: string;
}

export interface VerificationWebhookPayload {
providerRefId: string;
status: 'verified' | 'failed' | 'expired';
dedupeToken: string; // HMAC-SHA256(vendorUniquePersonKey, OPERATOR_SALT)
verifiedAt: string;
}

export interface IdentityVerificationProvider {
startSession(userId: string): Promise<VerificationStartResult>;
verifyWebhookSignature(rawBody: string, signature: string): boolean;
parseWebhook(rawBody: string): VerificationWebhookPayload;
}
```

### 11.2 Rules and Biometric Gate
- **Zero Raw Document Storage:** The IDV vendor collects ID documents directly in a hosted flow and returns only status plus a stable deduplication key.
- **Biometric Compliance:** If a production IDV vendor uses selfie-to-ID facial geometry scans, Illinois BIPA (740 ILCS 14) and similar laws require prior written notice, a published retention schedule, and a signed release; using a third-party vendor does not automatically shield the operator (source: Magnitude Law, https://www.magnitudelaw.com/insights/bipa-photograph-exception/). Include a configurable pre-IDV consent step in `/verify` and default to non-biometric verification until counsel approves biometric flows.
- **One Account Per Person:** Reject duplicate `dedupe_token` with a neutral message ("An account is already verified for this identity").
- **Audited Legal Access:** Reading `private_identity.pseudonym_links` requires `legal_admin`, a `reason_code`, and a `ticket_ref`, logged immutably to `legal_access_log`.

---

## 12. Moderation Specification

### 12.1 Automated Screening (`ModerationScreener`)
1. **Low-Effort Filter:** Reject `< 80` chars, `> 60%` uppercase shouting, repeated-character spam, or profanity-only text.
2. **PII / Doxxing Filter:** Block emails, phone numbers, SSNs, license plates, and private homeowner names.
3. **Fair Housing Act (FHA) Filter:** Reject or flag references to protected classes or demographic steering (race, color, religion, national origin, sex, familial status, disability, sexual orientation, source of income, or coded demographic remarks).
4. **Spam / Solicitation Filter:** Reject URLs, promo codes, or agent solicitation inside commentary.
5. **Unverified Defect / Defamation Heuristic:** Flag allegations of hidden fraud or illegal work ("seller hid mold", "agent forged disclosure") for human review.

### 12.2 Queue, SLAs, and Strikes
- **Hold Policy:** First 3 reviews per new account, all `flag_for_review` items, and any review on a property under `brigading_alert` hold in `pending_moderation`.
- **SLAs:** 24 hours standard queue; 12 hours legal/PII/harassment disputes.
- **Strikes:** 1st violation = warning + rejection; 2nd within 90 days = 14-day cooldown + loss of graduation; 3rd (or any severe doxxing/hate speech/fraud) = permanent ban enforced via `dedupe_token`.

### 12.3 Concrete Accept / Reject Examples

| Submission Example | Decision | Reason |
| :--- | :--- | :--- |
| "Toured the open house Sunday. Kitchen cabinets are painted over older boxes and the upstairs bath needs a full gut. With renovated comps nearby around $520K, I would bid $465K." | **ACCEPT** | Specific tour observation and personal price opinion; no PII or defamation. |
| "LOL this seller is smoking crack asking $650K for this dump, hope it sits forever." | **REJECT** | Low-effort abusive insult ("shitpost"). |
| "The seller is deliberately hiding black mold behind basement drywall and the agent forged the disclosure." | **REJECT** | Unverified factual accusation of fraud (defamation risk). May resubmit stating only personal observation (e.g., "Noticed a strong musty odor and baseboard water staining"). |
| "Nice house if you want to live next to [protected class / demographic group] moving onto the block." | **REJECT + STRIKE** | Fair Housing Act violation / discriminatory commentary. |
| "Owner John Smith works at Acme Corp and bought this in 2021, call him at 516-555-0199." | **REJECT + BAN** | PII / doxxing of a private homeowner. |
| "Reviewed online only. Given the corner lot on a four-lane road, $580K feels high to me; I would top out at $525K." | **ACCEPT** | Transparently labeled online-only; focuses on public location factors and personal price opinion. |
| "DM me, I am a local agent with better off-market deals in Massapequa!" | **REJECT + STRIKE** | Commercial spam / solicitation. |

---

## 13. SEO Specification

- **SSR & Metadata:** Server-render all public routes with a single `<h1>`, unique `<title>` and `<meta name="description">`, and clean breadcrumbs.
- **URL Structure:** `/p/ny/massapequa/123-main-st`, `/b/massapequa-ny-buyer-500k-1`, `/markets/ny/massapequa`, `/markets/ny/massapequa/500k`.
- **Canonicals & Thin Pages:** Self-referencing canonical URLs stripping sort/filter query params. Pages with 0 published reviews output `<meta name="robots" content="noindex, follow">` and are excluded from XML sitemaps.
- **Outbound Links:** All user-submitted listing URLs use `rel="ugc nofollow noopener noreferrer"` and `target="_blank"`.
- **Structured Data Caveat:** Emit `WebPage` and `BreadcrumbList` JSON-LD only. Do **not** add `Product` or `LocalBusiness` `AggregateRating` markup on residential addresses; Google Search Central limits review rich snippets to supported types (Book, Course, Event, LocalBusiness, Movie, Product, Recipe, SoftwareApp) and does not support residential property addresses (https://developers.google.com/search/docs/appearance/structured-data/review-snippet).
- **Crawl Controls:** `/robots.txt` disallows `/admin`, `/account`, `/verify`, `/submit`, and `/api/`; dynamic `/sitemap.xml` refreshes when reviews publish or are removed.

---

## 14. Security and Privacy

- **Role-Based DB Isolation:** Public read queries use a Postgres role with `SELECT` on `public.*` and zero privileges on `private_identity.*`.
- **Zero SSRF Surface:** MVP makes zero server-side HTTP requests to user-submitted URLs.
- **XSS / Injection:** Strict React escaping, no raw HTML rendering from user text, strict Content Security Policy (CSP) headers, parameterized Prisma queries.
- **Encryption & Privacy Rights:** Application-layer AES-256-GCM / KMS encryption for `email_encrypted` and `phone_encrypted`, TLS in transit, encrypted backups, and CCPA/CPRA deletion/access workflows.

---

## 15. Admin and Moderator Console

Role-gated (MFA required in production):
- **`/admin/queue`:** Filterable review queue (`pending_moderation`, `flagged`, `brigading_alert`) showing automated reason codes, reviewer history, and Approve / Reject / Request Edit actions.
- **`/admin/disputes`:** Owner/agent disputes, PII/defamation reports, DMCA notices, and owner responses with SLA timers.
- **`/admin/users`:** Pseudonymous strike history, graduation revocation, suspensions, and permanent bans.
- **`/admin/audit`:** Immutable `moderation_events` log; separate `legal_admin` view for `private_identity.legal_access_log`.

---

## 16. Analytics and Success Metrics

Use privacy-preserving analytics (no ad trackers on `/verify` or `/account`):

| Metric | MVP 90-Day Target (Launch Market) |
| :--- | :--- |
| Tier 1 -> Tier 2 Verification Completion Rate | `>= 50%` |
| Review Moderation Approval Rate | `>= 75%` |
| Median Moderation Turnaround | `< 12 hours` (SLA `< 24 hours`) |
| Properties with `>= 3` Verified Reviews | `>= 50` in launch market |
| In-Person Tour Review Share | `>= 40%` |
| Legal/PII Dispute Triage within 12 Hours | `>= 95%` |
| Private PII Fields Exposed in Public APIs/HTML | `0` |

---

## 17. Compliance Requirements and Legal Sign-Off Checklist

> **Reminder:** Practical risk summary for design and counsel review, not legal advice. This PRD cannot certify legal compliance.

### 17.1 Key Compliance Areas

1. **Section 230 (47 U.S.C. § 230) & Fair Housing Act (42 U.S.C. § 3604):** In *Fair Housing Council of San Fernando Valley v. Roommates.com, LLC*, 521 F.3d 1157 (9th Cir. 2008) (https://en.wikipedia.org/wiki/Fair_Housing_Council_of_San_Fernando_Valley_v._Roommates.com,_LLC), a housing platform lost Section 230 immunity for structured questionnaires and filters that elicited protected-class preferences, while keeping immunity for neutral free-form comments. **Control:** Keep all structured tags strictly property-focused and moderate out discriminatory text.
2. **Defamation:** Pure opinion ("overpriced by $50K") is generally protected; false assertions of verifiable fact ("seller hid mold") create defamation risk. **Control:** Opinion framing, defect-allegation human review, fast dispute/response flow.
3. **FTC Fake Reviews Rule (16 CFR Part 465) & Consumer Review Fairness Act (15 U.S.C. § 45b):** Effective Oct. 21, 2024 (89 Fed. Reg. 68034; https://www.ftc.gov/news-events/news/press-releases/2024/08/federal-trade-commission-announces-final-rule-banning-fake-reviews-testimonials and https://www.ftc.gov/business-guidance/resources/consumer-reviews-testimonials-rule-questions-answers), the FTC rule prohibits fake/AI reviews, sentiment-conditioned incentives, undisclosed insider reviews, and unlawful review suppression, with civil penalties for knowing violations. CRFA voids form contracts restricting honest consumer reviews. **Control:** Real-person IDV, conflict disclosures, zero paid-sentiment or pay-to-remove models.
4. **DMCA (17 U.S.C. § 512):** Host zero third-party photos or listing copy; register a DMCA Designated Agent with the U.S. Copyright Office; enforce repeat-infringer termination.
5. **State Privacy & Biometric Laws (CCPA/CPRA, Illinois BIPA):** Vendor-hosted IDV does not automatically shield the operator from Illinois BIPA (740 ILCS 14) claims if biometric face scans are used without prior notice and signed release (https://www.magnitudelaw.com/insights/bipa-photograph-exception/). **Control:** Zero raw ID storage, pre-IDV consent step, prefer non-biometric verification, deletion workflows.
6. **State Appraisal Licensing Risk:** In *Patel v. Zillow, Inc.*, 915 F.3d 446 (7th Cir. 2019) (https://law.justia.com/cases/federal/appellate-courts/ca7/18-2130/18-2130-2019-02-08.html), the Seventh Circuit rejected Illinois appraisal-licensing claims against Zillow's Zestimate as non-binding opinion, but state laws vary. **Control:** No proprietary AVM; label all prices as user opinions with non-appraisal disclaimers.
7. **Brokerage / MLS Affiliation Exposure:** Redfin's 2007 NWMLS fine (https://www.seattlepi.com/business/article/redfin-fined-50-000-shuts-down-home-reviews-1237750.php) and NAR Model Rules Section 18.2.8 (https://nar.realtor/handbook-on-multiple-listing-policy/c-model-rules-and-regulations-for-an-mls-operated-as-a-committee-of-an-association-of-realtors) bind MLS Participants and IDX licensees. **Control:** Operate via an independent entity with no brokerage license, MLS membership, or IDX agreements.

### 17.2 Pre-Launch Counsel Sign-Off Checklist

Required before setting `PUBLIC_LAUNCH_ENABLED=true`:
- [ ] Operating entity confirmed independent of any brokerage, MLS membership, or IDX license.
- [ ] Written determination on `ALLOW_USER_REPORTED_ASKING_PRICE` flag.
- [ ] Structured tags and prompts cleared for Fair Housing Act and Section 230 preservation.
- [ ] Terms of Service, Privacy Policy, Moderation Guidelines, and Subpoena/Disclosure Policy finalized.
- [ ] Production IDV vendor agreement cleared for BIPA/biometric compliance, deletion, and DPA terms.
- [ ] DMCA Designated Agent registered with U.S. Copyright Office and posted at `/policies/dmca`.
- [ ] Non-appraisal disclaimers and median price-opinion display cleared under launch-state statutes.
- [ ] Owner/agent dispute, takedown, and response workflows approved.

---

## 18. Open Questions (with Chosen Defaults)

| # | Question | Chosen MVP Default | Revisit Trigger |
| :--- | :--- | :--- | :--- |
| 1 | Allow user-entered asking price? | Optional, unverified field behind `ALLOW_USER_REPORTED_ASKING_PRICE=true`. | Pre-launch counsel sign-off. |
| 2 | Production IDV vendor? | Abstracted behind `IdentityVerificationProvider` (mocked in MVP); prefer non-biometric mode. | Vendor procurement. |
| 3 | Launch market? | Configurable `LAUNCH_MARKET` env var (seeded with Nassau County, NY sample data in dev). | Go-to-market selection. |
| 4 | Graduated reviewer auto-publish? | Auto-publish after 3 approved reviews and 0 violations (still screened and brigading-checked). | Post-launch abuse review. |
| 5 | Keep reviews after sale? | Yes, archived with "Off-Market / Historical Review" banner. | Counsel and user feedback. |
| 6 | Long-term monetization? | None in MVP; free for buyers; hard ban on pay-to-remove. | Post-density milestone. |

---

## 19. Phased Build Plan for Grok Build

### Phase 0: Repository, Dual Schema, and Mocked Interfaces
- Initialize Next.js (App Router, TypeScript, Tailwind) + PostgreSQL/Prisma with `public` and `private_identity` schemas.
- Implement interfaces and deterministic mocks for `IdentityVerificationProvider`, `PhoneVerificationProvider`, `AddressNormalizer` (including static `< 15,000` population county rollup), and `ModerationScreener`.
- Add `PUBLIC_LAUNCH_ENABLED` staging gate and `ALLOW_USER_REPORTED_ASKING_PRICE` flag.
- **Exit check:** Migrations run; unit tests pass for URL normalization, zero outbound server fetch, pseudonym generation/rollup, and moderation accept/reject cases.

### Phase 1: Verification, Link Ingestion, and Review Submission
- Build Tier 1 auth (magic link + mocked SMS OTP) and `/verify` Tier 2 flow with market/budget, attestation, and mocked IDV (`dedupe_token` uniqueness enforced).
- Build `/submit` (URL normalization, address dedupe onto one property page, structured form, automated screening) and `/account` (statuses, appeals).
- **Exit check:** E2E test confirms two portal URLs for the same address merge onto one property page, duplicate IDV is blocked, and zero PII appears in public APIs.

### Phase 2: Public SEO Pages, Moderation Console, and Disputes
- Build SSR routes (`/`, `/p/...`, `/b/...`, `/markets/...`, `/policies/*`), `>= 3` aggregate median threshold, `noindex` on 0-review pages, canonicals, `rel="ugc nofollow"` outbound links, `BreadcrumbList` JSON-LD, `/robots.txt`, and dynamic XML sitemaps.
- Build `/admin/queue`, `/admin/disputes`, `/admin/users`, `/admin/audit`, rate limits, and `>= 5`/24h brigading hold.
- Build `/dispute` (policy/defamation/PII report, DMCA link, moderated owner response) and dead-link/off-market flagging.
- **Exit check:** SSR HTML check passes; approval updates sitemap and indexability; dispute and owner-response flows work end to end.

### Phase 3: Pre-Launch Hardening and Legal Gate
- Configure separate Postgres roles so public reads have zero access to `private_identity`.
- Add CSP headers, Redis rate-limiter wiring, PII encryption tests, and account deletion workflow.
- Deliver deployment guide for swapping in production IDV/SMS keys after Section 17 counsel sign-off.
