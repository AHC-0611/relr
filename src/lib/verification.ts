import { ATTESTATION_VERSION } from "./config";
import { bandByLabel } from "./budget";
import { encrypt } from "./crypto";
import { getDb, type Tx } from "./db";
import { UserError } from "./errors";
import { inLaunchMarket, pseudonymRegionFor, resolvePlace } from "./places";
import { formatPseudonym, pseudonymSlug } from "./pseudonym";
import type { DisclosureRole } from "@/generated/prisma/client";

/**
 * Account levels for the beta:
 *   tier 1 — email confirmed (Google / Facebook / X sign-in, or an email link). Can post; reviews show "Unverified".
 *   tier 2 — paid the $1 verification (lib/payment.ts). "Verified" badge, auto-publish eligibility, higher limits.
 * The pseudonym is assigned when someone picks their market and budget, so free accounts can post too.
 */

export const DISCLOSURE_ROLES: { value: DisclosureRole; label: string; badge: string | null }[] = [
  { value: "consumer_buyer", label: "I'm shopping for a home as a consumer buyer", badge: null },
  { value: "disclosed_agent", label: "I'm a real estate agent or broker", badge: "Disclosed Industry Participant" },
  { value: "disclosed_investor", label: "I'm an investor", badge: "Disclosed Investor" },
  { value: "disclosed_neighbor", label: "I live near homes I'll review (neighbor)", badge: "Disclosed Neighbor" },
];

export function badgeFor(role: string): string | null {
  return DISCLOSURE_ROLES.find((r) => r.value === role)?.badge ?? null;
}

export interface OnboardingInput {
  city: string;
  state: string;
  budgetBand: string;
  role: string;
  attest: boolean;
}

/** Saves market, budget, role and attestation, and creates the reviewer with its pseudonym. */
export async function saveOnboarding(userId: string, input: OnboardingInput): Promise<string> {
  const place = resolvePlace(input.city, input.state);
  if (!place) throw new UserError("Enter the town or city you're shopping in, and its state.");
  if (!inLaunchMarket(place)) throw new UserError("We're only open in our launch market right now.");
  if (!bandByLabel(input.budgetBand)) throw new UserError("Pick a budget band.");
  if (!DISCLOSURE_ROLES.some((r) => r.value === input.role)) throw new UserError("Choose how you'll be reviewing.");
  if (!input.attest) throw new UserError("You need to confirm the attestation to continue.");
  const db = getDb();
  const u = await db.user.findUnique({ where: { id: userId } });
  if (!u || !u.emailVerifiedAt) throw new UserError("Confirm your email first.");
  if (u.reviewerIdEncrypted) throw new UserError("You already have a pseudonym. Change your market from your account page.");

  return db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: {
        onboardingMarketCity: place.city,
        onboardingMarketState: place.state,
        onboardingBudgetBand: input.budgetBand,
        onboardingRole: input.role,
        attestationVersion: ATTESTATION_VERSION,
        attestedAt: new Date(),
      },
    });
    const p = await allocatePseudonym(tx, place.city, place.state, input.budgetBand);
    const r = await tx.reviewer.create({
      data: {
        pseudonymDisplay: p.display,
        pseudonymSlug: p.slug,
        pseudonymRegion: p.region,
        marketCity: p.marketCity,
        marketState: p.marketState,
        budgetBand: p.budgetBand,
        sequenceNum: p.sequenceNum,
        disclosureRole: input.role as DisclosureRole,
        isVerified: u.tier >= 2,
        verifiedAt: u.tier >= 2 ? new Date() : null,
      },
    });
    await tx.pseudonymLink.createMany({ data: { userId, publicReviewerId: r.id } });
    await tx.user.update({ where: { id: userId }, data: { reviewerIdEncrypted: encrypt(r.id) } });
    return p.display;
  });
}

/** Atomically allocates the next never-reused #{n} for a (region, state, band). */
export async function nextSequence(tx: Tx, region: string, state: string, band: string): Promise<number> {
  const rows = await tx.$queryRaw<{ last_num: number }[]>`
    INSERT INTO "public"."pseudonym_counters" ("region", "state", "budget_band", "last_num")
    VALUES (${region}, ${state}, ${band}, 1)
    ON CONFLICT ("region", "state", "budget_band")
    DO UPDATE SET "last_num" = "pseudonym_counters"."last_num" + 1
    RETURNING "last_num"`;
  return Number(rows[0].last_num);
}

export async function allocatePseudonym(tx: Tx, city: string, state: string, budgetBand: string) {
  const place = resolvePlace(city, state);
  const band = bandByLabel(budgetBand);
  if (!place || !band) throw new Error("Invalid market or budget for pseudonym");
  const region = pseudonymRegionFor(place);
  const n = await nextSequence(tx, region, place.state, band.label);
  return {
    region,
    sequenceNum: n,
    display: formatPseudonym(region, place.state, band.label, n),
    slug: pseudonymSlug(region, place.state, band.slug, n),
    marketCity: place.city,
    marketState: place.state,
    budgetBand: band.label,
  };
}

export async function verificationState(userId: string) {
  const u = await getDb().user.findUnique({
    where: { id: userId },
    select: {
      tier: true,
      emailVerifiedAt: true,
      attestedAt: true,
      reviewerIdEncrypted: true,
      verifications: { orderBy: { createdAt: "desc" }, take: 1, select: { status: true } },
    },
  });
  if (!u) return null;
  return {
    tier: u.tier,
    emailDone: !!u.emailVerifiedAt,
    onboardingDone: !!u.reviewerIdEncrypted,
    paid: u.tier >= 2,
    lastPaymentStatus: u.verifications[0]?.status ?? null,
  };
}
