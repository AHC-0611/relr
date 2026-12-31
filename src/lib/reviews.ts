import { config, LIMITS, ATTESTATION_VERSION } from "./config";
import { lookupHash } from "./crypto";
import { getDb, type Tx } from "./db";
import { UserError } from "./errors";
import { providers } from "./providers";
import type { ScreenResult } from "./providers/moderation";
import { normalizeListingUrl } from "./url";
import { parseAddressFromListingUrl } from "./listing-address";
import { geocoder } from "./providers/geocode";
import { slugify } from "./places";
import type { VisitType } from "@/generated/prisma/client";

/** PRD Flow B, FR-03/05/07/08/09/11/12 — review submission and lifecycle. Makes zero outbound HTTP requests. */

export const REVIEW_TAGS = [
  "Needs cosmetic updates",
  "Major renovation needed",
  "Priced above recent comps",
  "Strong layout",
  "Busy road / noise",
  "Small lot",
  "Good value for area",
] as const;

/** Low-effort codes are returned to the author to fix; nothing is saved. */
const FIXABLE_CODES = new Set(["too_short", "too_long", "shouting", "repeated_chars", "low_entropy", "profanity_only", "spam_url"]);

export type DevScreenerOverride = "none" | "pass" | "flag" | "reject";

export interface ReviewContext {
  userId: string;
  reviewerId: string;
  ip?: string | null;
  userAgent?: string | null;
  devScreenerOverride?: DevScreenerOverride;
}

export interface ReviewInput {
  listingUrl: string;
  street: string;
  unit?: string | null;
  city: string;
  state: string;
  postalCode: string;
  visitType: string;
  priceOpinionUsd: number;
  askingPriceUsd?: number | null;
  tags: string[];
  commentary: string;
  conflictAttested: boolean;
  competitorAttested?: boolean; // required for disclosed industry participants
}

export interface SubmitOutcome {
  reviewId: string;
  propertyId: string;
  propertyPath: string;
  status: "published" | "pending_moderation" | "rejected";
  reasons: string[];
  mergedOntoExisting: boolean;
}

export function propertyPath(p: { state: string; citySlug: string; slug: string }) {
  return `/p/${p.state.toLowerCase()}/${p.citySlug}/${p.slug}`;
}

function parseMoney(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/[$,\s]/g, ""));
  return Number.isFinite(n) ? Math.round(n) : NaN;
}

export function validateReviewFields(input: Pick<ReviewInput, "visitType" | "priceOpinionUsd" | "askingPriceUsd" | "tags" | "commentary">) {
  const errors: Record<string, string> = {};
  if (input.visitType !== "in_person" && input.visitType !== "online_only") errors.visitType = "Choose how you saw this home.";
  const price = parseMoney(input.priceOpinionUsd);
  if (price === null || Number.isNaN(price) || price < LIMITS.priceMin || price > LIMITS.priceMax)
    errors.priceOpinionUsd = "Enter a whole-dollar amount between $10,000 and $100,000,000.";
  let asking: number | null = null;
  if (config.allowUserReportedAskingPrice) {
    asking = parseMoney(input.askingPriceUsd);
    if (asking !== null && (Number.isNaN(asking) || asking < LIMITS.priceMin || asking > LIMITS.priceMax))
      errors.askingPriceUsd = "Enter a whole-dollar amount between $10,000 and $100,000,000, or leave it blank.";
  }
  const tags = [...new Set(input.tags ?? [])];
  if (tags.length < LIMITS.tagsMin || tags.length > LIMITS.tagsMax) errors.tags = "Pick 1 to 4 tags.";
  if (tags.some((t) => !(REVIEW_TAGS as readonly string[]).includes(t))) errors.tags = "Pick tags from the list.";
  const commentary = (input.commentary ?? "").trim();
  if (commentary.length < LIMITS.commentaryMin) errors.commentary = `Write at least ${LIMITS.commentaryMin} characters.`;
  if (commentary.length > LIMITS.commentaryMax) errors.commentary = `Keep it under ${LIMITS.commentaryMax.toLocaleString()} characters.`;
  return { errors, price: price as number, asking: config.allowUserReportedAskingPrice ? asking : null, tags, commentary };
}

function screen(text: string, override: DevScreenerOverride | undefined): ScreenResult {
  if (config.mockProviders && override && override !== "none") {
    if (override === "pass") return { decision: "pass", reasons: [], enforcement: "none" };
    if (override === "flag") return { decision: "flag_for_review", reasons: ["forced_by_dev_toggle"], enforcement: "none" };
    return { decision: "auto_reject", reasons: ["forced_by_dev_toggle"], enforcement: "none" };
  }
  return providers.screener.screen(text);
}

async function assertReviewerCanPost(reviewerId: string) {
  const r = await getDb().reviewer.findUnique({ where: { id: reviewerId } });
  if (!r) throw new UserError("Finish verification before writing a review.");
  if (r.status === "banned" || r.status === "suspended" || r.status === "deleted") throw new UserError("Your account can't post reviews right now.");
  if (r.cooldownUntil && r.cooldownUntil > new Date())
    throw new UserError(`Your account is in a cooldown until ${r.cooldownUntil.toLocaleDateString("en-US")}.`, "cooldown");
  return r;
}

async function assertRateLimits(reviewerId: string, verified: boolean) {
  const db = getDb();
  const perDay = verified ? LIMITS.reviewsPerDay : LIMITS.unverifiedReviewsPerDay;
  const perMonth = verified ? LIMITS.reviewsPerMonth : LIMITS.unverifiedReviewsPerMonth;
  const extra = verified ? "" : " Get verified for $1 to post more.";
  const day = await db.review.count({ where: { reviewerId, createdAt: { gte: new Date(Date.now() - 86_400_000) } } });
  if (day >= perDay) throw new UserError(`You can post up to ${perDay} reviews a day.${extra}`, "rate_limited");
  const month = await db.review.count({ where: { reviewerId, createdAt: { gte: new Date(Date.now() - 30 * 86_400_000) } } });
  if (month >= perMonth) throw new UserError(`You can post up to ${perMonth} reviews a month.${extra}`, "rate_limited");
}

export async function submitReview(ctx: ReviewContext, input: ReviewInput): Promise<SubmitOutcome> {
  const reviewer = await assertReviewerCanPost(ctx.reviewerId);

  const link = normalizeListingUrl(input.listingUrl);
  if (!link.ok) throw new UserError(link.error, "invalid_url", { listingUrl: link.error });

  // No address typed? Read it from the link itself (never by visiting it)
  let typed = { street: input.street, unit: input.unit, city: input.city, state: input.state, postalCode: input.postalCode };
  if (!(typed.street ?? "").trim() || !(typed.city ?? "").trim() || !(typed.state ?? "").trim()) {
    const fromLink = parseAddressFromListingUrl(input.listingUrl);
    if (!fromLink) throw new UserError("We couldn't read the address from that link. Type it in below.", "need_address", { address: "Enter the street address, town and state." });
    typed = { street: fromLink.street, unit: fromLink.unit, city: fromLink.city, state: fromLink.state, postalCode: fromLink.postalCode ?? "" };
  }
  const addr = await providers.address.normalize(typed);
  if (!addr.ok) throw new UserError(addr.error, "invalid_address", { address: addr.error });

  const v = validateReviewFields(input);
  if (Object.keys(v.errors).length) throw new UserError("Please fix the highlighted fields.", "invalid_fields", v.errors);
  if (!input.conflictAttested) throw new UserError("Confirm the conflict-of-interest statement to submit.", "attestation", { conflict: "Required" });
  if (reviewer.disclosureRole !== "consumer_buyer" && !input.competitorAttested)
    throw new UserError("Confirm this isn't your own or a directly competing listing.", "attestation", { competitor: "Required" });

  const result = screen(v.commentary, ctx.devScreenerOverride);
  const fixable = result.decision === "auto_reject" && result.reasons.every((r) => FIXABLE_CODES.has(r));
  if (fixable) throw new UserError("Your review needs a few changes before it can be submitted.", "screen_fixable", { commentary: result.reasons.join(",") });

  await assertRateLimits(ctx.reviewerId, reviewer.isVerified);

  const db = getDb();
  const a = addr.address;
  const outcome = await db.$transaction(async (tx) => {
    // FR-03: one property per normalized address
    let property = await tx.property.findUnique({ where: { canonicalAddressKey: a.canonicalKey } });
    const merged = !!property;
    if (!property) {
      const citySlug = slugify(a.city);
      const clash = await tx.property.findFirst({ where: { state: a.state, citySlug, slug: a.slug } });
      property = await tx.property.create({
        data: {
          canonicalAddressKey: a.canonicalKey,
          streetAddress: a.streetAddress,
          unit: a.unit,
          city: a.city,
          county: a.county,
          state: a.state,
          postalCode: a.postalCode,
          slug: clash ? `${a.slug}-${a.postalCode}` : a.slug,
          citySlug,
        },
      });
    }

    // Link attaches to this property; the same URL may not point at two different addresses
    const elsewhere = await tx.propertyLink.findFirst({ where: { normalizedUrl: link.url, NOT: { propertyId: property.id } } });
    if (elsewhere) throw new UserError("That link is already attached to a different address. Check the address you entered.", "link_conflict");
    const existingLink = await tx.propertyLink.findUnique({ where: { propertyId_normalizedUrl: { propertyId: property.id, normalizedUrl: link.url } } });
    if (existingLink?.status === "blocked") throw new UserError("That link can't be used.", "link_blocked");
    if (!existingLink) {
      await tx.propertyLink.create({
        data: { propertyId: property.id, normalizedUrl: link.url, sourceDomain: link.sourceDomain, submittedByReviewerId: reviewer.id },
      });
    }

    const active = await tx.review.findFirst({ where: { propertyId: property.id, reviewerId: reviewer.id, status: { in: ["pending_moderation", "published"] } } });
    if (active) throw new UserError("You already have a review for this home. Edit it from your account page.", "duplicate_review");

    // FR-12 brigading: >= 5 reviews on one property in 24h holds everything on it
    const recent = await tx.review.count({ where: { propertyId: property.id, createdAt: { gte: new Date(Date.now() - 86_400_000) } } });
    let brigading = property.brigadingHold;
    if (!brigading && recent + 1 >= LIMITS.brigadingThreshold) {
      await tx.property.update({ where: { id: property.id }, data: { brigadingHold: true, brigadingSince: new Date() } });
      await tx.moderationEvent.create({ data: { targetType: "property", targetId: property.id, action: "request_edit", reasonCode: "brigading_alert", notes: "Automatic hold: 5+ reviews in 24 hours" } });
      brigading = true;
    }

    // Free (unverified) accounts can post, but a person checks every one; verified + graduated auto-publish
    const holdReasons: string[] = [];
    if (!reviewer.isVerified) holdReasons.push("unverified");
    else if (!reviewer.isGraduated) holdReasons.push("new_reviewer");
    if (result.decision === "flag_for_review") holdReasons.push("flagged");
    if (brigading) holdReasons.push("brigading_alert");

    const status = result.decision === "auto_reject" ? "rejected" : holdReasons.length ? "pending_moderation" : "published";

    const review = await tx.review.create({
      data: {
        propertyId: property.id,
        reviewerId: reviewer.id,
        pseudonymAtSubmission: reviewer.pseudonymDisplay,
        visitType: input.visitType as VisitType,
        priceOpinionUsd: v.price,
        userReportedAskingPriceUsd: v.asking,
        askingPriceReportedOn: v.asking ? new Date() : null,
        tags: v.tags,
        commentary: v.commentary,
        status,
        autoScreenResult: result.decision,
        autoScreenReasons: result.reasons,
        holdReasons: status === "pending_moderation" ? holdReasons : [],
        publishedAt: status === "published" ? new Date() : null,
      },
    });

    await tx.submissionAudit.createMany({
      data: {
        userId: ctx.userId,
        reviewId: review.id,
        ipHash: ctx.ip ? lookupHash(`ip:${ctx.ip}`) : null,
        userAgentHash: ctx.userAgent ? lookupHash(`ua:${ctx.userAgent}`) : null,
        attestationVersion: ATTESTATION_VERSION,
      },
    });

    if (status === "rejected") {
      await tx.moderationEvent.create({ data: { targetType: "review", targetId: review.id, action: "reject", reasonCode: "auto_screen", notes: result.reasons.join(",") } });
      if (result.enforcement === "strike") await applyStrike(tx, reviewer.id, review.id, result.reasons[0] ?? "policy", false, null);
    }
    if (status === "published") {
      await tx.reviewer.update({ where: { id: reviewer.id }, data: { approvedReviewCount: { increment: 1 } } });
      await recomputePropertyStats(tx, property.id);
    }

    return {
      reviewId: review.id,
      propertyId: property.id,
      propertyPath: propertyPath(property),
      status,
      reasons: result.reasons,
      mergedOntoExisting: merged,
    } as SubmitOutcome;
  });
  await locateProperty(outcome.propertyId);
  return outcome;
}

/** Puts a property on the map once (retry: also try again if an earlier lookup found nothing). Uses the street address only — never the listing link. */
export async function locateProperty(propertyId: string, opts: { retry?: boolean } = {}) {
  const db = getDb();
  const p = await db.property.findUnique({ where: { id: propertyId }, select: { streetAddress: true, city: true, state: true, postalCode: true, geocodedAt: true, latitude: true } });
  if (!p || p.latitude !== null || (p.geocodedAt && !opts.retry)) return;
  const pt = await geocoder().locate({ street: p.streetAddress, city: p.city, state: p.state, postalCode: p.postalCode || null });
  await db.property.update({ where: { id: propertyId }, data: { latitude: pt?.latitude ?? null, longitude: pt?.longitude ?? null, geocodedAt: new Date() } });
}

/** Author edit: allowed once per 30 days; always re-enters moderation (FR-05). */
export async function editReview(ctx: ReviewContext, reviewId: string, input: Pick<ReviewInput, "visitType" | "priceOpinionUsd" | "askingPriceUsd" | "tags" | "commentary" | "conflictAttested">) {
  const db = getDb();
  await assertReviewerCanPost(ctx.reviewerId);
  const review = await db.review.findUnique({ where: { id: reviewId } });
  if (!review || review.reviewerId !== ctx.reviewerId) throw new UserError("Review not found.", "not_found");
  if (!["published", "pending_moderation"].includes(review.status)) throw new UserError("Only active reviews can be edited. Submit a new review instead.");
  const since = review.lastEditedAt ?? null;
  if (since && Date.now() - since.getTime() < LIMITS.editCooldownDays * 86_400_000)
    throw new UserError(`You can edit a review once every ${LIMITS.editCooldownDays} days.`, "edit_cooldown");
  const v = validateReviewFields(input);
  if (Object.keys(v.errors).length) throw new UserError("Please fix the highlighted fields.", "invalid_fields", v.errors);
  if (!input.conflictAttested) throw new UserError("Confirm the conflict-of-interest statement to submit.", "attestation");
  const result = screen(v.commentary, ctx.devScreenerOverride);
  if (result.decision === "auto_reject") throw new UserError("Your edit needs changes before it can be saved.", "screen_rejected", { commentary: result.reasons.join(",") });

  await db.$transaction(async (tx) => {
    const wasPublished = review.status === "published";
    const property = await tx.property.findUniqueOrThrow({ where: { id: review.propertyId } });
    await tx.review.update({
      where: { id: reviewId },
      data: {
        visitType: input.visitType as VisitType,
        priceOpinionUsd: v.price,
        userReportedAskingPriceUsd: v.asking,
        askingPriceReportedOn: v.asking ? new Date() : null,
        tags: v.tags,
        commentary: v.commentary,
        status: "pending_moderation",
        autoScreenResult: result.decision,
        autoScreenReasons: result.reasons,
        holdReasons: ["edited", ...(result.decision === "flag_for_review" ? ["flagged"] : []), ...(property.brigadingHold ? ["brigading_alert"] : [])],
        lastEditedAt: new Date(),
        moderatorNote: null,
      },
    });
    await tx.submissionAudit.createMany({
      data: { userId: ctx.userId, reviewId, ipHash: ctx.ip ? lookupHash(`ip:${ctx.ip}`) : null, userAgentHash: ctx.userAgent ? lookupHash(`ua:${ctx.userAgent}`) : null, attestationVersion: ATTESTATION_VERSION },
    });
    if (wasPublished) await recomputePropertyStats(tx, review.propertyId);
  });
}

export async function retractReview(ctx: Pick<ReviewContext, "reviewerId">, reviewId: string) {
  const db = getDb();
  const review = await db.review.findUnique({ where: { id: reviewId } });
  if (!review || review.reviewerId !== ctx.reviewerId) throw new UserError("Review not found.", "not_found");
  if (!["published", "pending_moderation"].includes(review.status)) throw new UserError("This review is not active.");
  await db.$transaction(async (tx) => {
    await tx.review.update({ where: { id: reviewId }, data: { status: "retracted" } });
    if (review.status === "published") await recomputePropertyStats(tx, review.propertyId);
  });
}

export async function appealReview(ctx: Pick<ReviewContext, "reviewerId">, reviewId: string, body: string) {
  const db = getDb();
  const review = await db.review.findUnique({ where: { id: reviewId }, include: { appeal: true } });
  if (!review || review.reviewerId !== ctx.reviewerId) throw new UserError("Review not found.", "not_found");
  if (review.status !== "rejected" && review.status !== "removed") throw new UserError("Only rejected or removed reviews can be appealed.");
  if (review.appeal) throw new UserError("You've already appealed this review.");
  const rejectedAt = (await db.moderationEvent.findFirst({ where: { targetId: reviewId, action: { in: ["reject", "remove"] } }, orderBy: { createdAt: "desc" } }))?.createdAt ?? review.updatedAt;
  if (Date.now() - rejectedAt.getTime() > LIMITS.appealWindowDays * 86_400_000) throw new UserError("The 14-day appeal window has passed.");
  const text = (body ?? "").trim();
  if (text.length < 20 || text.length > 1000) throw new UserError("Explain your appeal in 20 to 1,000 characters.");
  await db.appeal.create({ data: { reviewId, body: text } });
}

// ── Aggregates (FR-09) ───────────────────────────────────

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

export async function recomputePropertyStats(tx: Tx, propertyId: string) {
  const published = await tx.review.findMany({ where: { propertyId, status: "published" }, select: { priceOpinionUsd: true, visitType: true, tags: true } });
  const count = published.length;
  const tagCounts = new Map<string, number>();
  for (const r of published) for (const t of r.tags) tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1);
  const topTags = [...tagCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 3).map(([t]) => t);
  await tx.property.update({
    where: { id: propertyId },
    data: {
      publishedReviewCount: count,
      medianPriceOpinion: count >= LIMITS.aggregateMinReviews ? median(published.map((r) => r.priceOpinionUsd)) : null,
      inPersonCount: published.filter((r) => r.visitType === "in_person").length,
      topTags,
    },
  });
}

// ── Strikes (§12.2) ──────────────────────────────────────

/**
 * 1st violation = warning; 2nd within 90 days = 14-day cooldown + loss of graduation;
 * 3rd within 90 days, or any severe violation = permanent ban enforced via dedupe_token.
 */
export async function applyStrike(tx: Tx, reviewerId: string, reviewId: string | null, reasonCode: string, severe: boolean, moderatorId: string | null) {
  await tx.reviewerStrike.create({ data: { reviewerId, reviewId, reasonCode, severe } });
  await tx.moderationEvent.create({ data: { targetType: "reviewer", targetId: reviewerId, moderatorId, action: "strike", reasonCode, notes: severe ? "severe" : null } });
  const windowStart = new Date(Date.now() - LIMITS.strikeWindowDays * 86_400_000);
  const recent = await tx.reviewerStrike.count({ where: { reviewerId, createdAt: { gte: windowStart } } });
  if (severe || recent >= 3) {
    await banReviewer(tx, reviewerId, reasonCode, moderatorId);
    return "banned" as const;
  }
  await tx.reviewer.update({ where: { id: reviewerId }, data: { isGraduated: false } });
  if (recent === 2) {
    await tx.reviewer.update({ where: { id: reviewerId }, data: { status: "cooldown", cooldownUntil: new Date(Date.now() + LIMITS.cooldownDays * 86_400_000) } });
    return "cooldown" as const;
  }
  return "warning" as const;
}

export async function banReviewer(tx: Tx, reviewerId: string, reasonCode: string, moderatorId: string | null) {
  await tx.reviewer.update({ where: { id: reviewerId }, data: { status: "banned", isGraduated: false } });
  // Reverse lookup + ban happens inside a SECURITY DEFINER function so the app role never reads pseudonym_links.
  await tx.$executeRaw`SELECT "private_identity"."ban_identity_for_reviewer"(${reviewerId}::uuid, ${reasonCode})`;
  await tx.moderationEvent.create({ data: { targetType: "reviewer", targetId: reviewerId, moderatorId, action: "ban_user", reasonCode } });
  // Unpublish everything from a banned reviewer
  const affected = await tx.review.findMany({ where: { reviewerId, status: { in: ["published", "pending_moderation"] } }, select: { id: true, propertyId: true } });
  await tx.review.updateMany({ where: { reviewerId, status: { in: ["published", "pending_moderation"] } }, data: { status: "removed" } });
  for (const pid of new Set(affected.map((a) => a.propertyId))) await recomputePropertyStats(tx, pid);
}

/** Recomputes graduation after an approval (3 approved, 0 violations ever). */
export async function refreshGraduation(tx: Tx, reviewerId: string) {
  const r = await tx.reviewer.findUniqueOrThrow({ where: { id: reviewerId } });
  const strikes = await tx.reviewerStrike.count({ where: { reviewerId } });
  const grad = r.approvedReviewCount >= LIMITS.graduationApprovedCount && strikes === 0 && r.status === "active";
  if (grad !== r.isGraduated) await tx.reviewer.update({ where: { id: reviewerId }, data: { isGraduated: grad } });
}

// ── Dead links & off-market (FR-11) ──────────────────────

export async function flagLinkOrSold(reviewerId: string, propertyId: string, kind: "dead_link" | "sold", linkId?: string) {
  const db = getDb();
  await assertReviewerCanPost(reviewerId);
  return db.$transaction(async (tx) => {
    const property = await tx.property.findUnique({ where: { id: propertyId } });
    if (!property) throw new UserError("Home not found.", "not_found");
    if (kind === "dead_link") {
      const link = linkId ? await tx.propertyLink.findFirst({ where: { id: linkId, propertyId } }) : null;
      if (!link) throw new UserError("Link not found.", "not_found");
      const dup = await tx.linkFlag.findFirst({ where: { reviewerId, propertyId, linkId: link.id, kind } });
      if (dup) return { already: true };
      await tx.linkFlag.create({ data: { reviewerId, propertyId, linkId: link.id, kind } });
      const n = await tx.linkFlag.count({ where: { linkId: link.id, kind } });
      await tx.propertyLink.update({ where: { id: link.id }, data: { brokenFlagCount: n, ...(n >= LIMITS.deadLinkFlagsNeeded ? { status: "inactive" } : {}) } });
      return { already: false, count: n };
    }
    const dup = await tx.linkFlag.findFirst({ where: { reviewerId, propertyId, linkId: null, kind } });
    if (dup) return { already: true };
    await tx.linkFlag.create({ data: { reviewerId, propertyId, kind } });
    const n = await tx.linkFlag.count({ where: { propertyId, linkId: null, kind } });
    await tx.property.update({ where: { id: propertyId }, data: { soldFlagCount: n, ...(n >= LIMITS.deadLinkFlagsNeeded ? { marketStatus: "off_market" } : {}) } });
    return { already: false, count: n };
  });
}
