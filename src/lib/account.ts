import { LIMITS } from "./config";
import { bandByLabel } from "./budget";
import { getDb } from "./db";
import { UserError } from "./errors";
import { inLaunchMarket, resolvePlace } from "./places";
import { allocatePseudonym } from "./verification";
import { recomputePropertyStats } from "./reviews";

/** Market/budget change (every 90 days, new handle) and account deletion (FR-14, CCPA/CPRA). */

export async function changeMarket(reviewerId: string, city: string, state: string, budgetBand: string) {
  const db = getDb();
  const r = await db.reviewer.findUnique({ where: { id: reviewerId } });
  if (!r) throw new UserError("Reviewer not found.", "not_found");
  const last = r.marketChangedAt ?? r.createdAt;
  if (Date.now() - last.getTime() < LIMITS.marketChangeCooldownDays * 86_400_000)
    throw new UserError(`You can change your market or budget once every ${LIMITS.marketChangeCooldownDays} days.`, "cooldown");
  const place = resolvePlace(city, state);
  if (!place || !inLaunchMarket(place)) throw new UserError("Enter a valid town and state.");
  if (!bandByLabel(budgetBand)) throw new UserError("Pick a budget band.");
  if (place.city === r.marketCity && place.state === r.marketState && budgetBand === r.budgetBand) throw new UserError("That's already your market and budget.");

  return db.$transaction(async (tx) => {
    const p = await allocatePseudonym(tx, place.city, place.state, budgetBand);
    await tx.pseudonymHistory.create({ data: { reviewerId, pseudonymDisplay: r.pseudonymDisplay, pseudonymSlug: r.pseudonymSlug } });
    await tx.reviewer.update({
      where: { id: reviewerId },
      data: {
        pseudonymDisplay: p.display,
        pseudonymSlug: p.slug,
        pseudonymRegion: p.region,
        marketCity: p.marketCity,
        marketState: p.marketState,
        budgetBand: p.budgetBand,
        sequenceNum: p.sequenceNum,
        marketChangedAt: new Date(),
      },
    });
    return p.display;
  });
}

/**
 * Deletes an account: redacts contact fields, ends sessions, retracts reviews.
 * Keeps only the minimal fraud/ban material: the IDV dedupe_token (so bans survive) and, for banned
 * accounts, the email/phone hashes. Audit logs are append-only and retained per the retention policy.
 */
export async function deleteAccount(userId: string, reviewerId: string | null) {
  const db = getDb();
  await db.$transaction(async (tx) => {
    const u = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    const keepHashes = u.accountStatus === "banned";
    await tx.user.update({
      where: { id: userId },
      data: {
        emailEncrypted: null,
        phoneEncrypted: null,
        emailHash: keepHashes ? u.emailHash : null,
        phoneHash: keepHashes ? u.phoneHash : null,
        totpSecretEncrypted: null,
        onboardingMarketCity: null,
        onboardingMarketState: null,
        onboardingBudgetBand: null,
        onboardingRole: null,
        accountStatus: keepHashes ? "banned" : "deleted",
        tier: 0,
      },
    });
    await tx.session.deleteMany({ where: { userId } });
    await tx.phoneOtp.deleteMany({ where: { userId } });
    if (!keepHashes) await tx.oAuthAccount.deleteMany({ where: { userId } });
    if (reviewerId) {
      const affected = await tx.review.findMany({ where: { reviewerId, status: { in: ["published", "pending_moderation"] } }, select: { propertyId: true } });
      await tx.review.updateMany({ where: { reviewerId, status: { in: ["published", "pending_moderation"] } }, data: { status: "retracted" } });
      for (const pid of new Set(affected.map((a) => a.propertyId))) await recomputePropertyStats(tx, pid);
      await tx.reviewer.update({ where: { id: reviewerId }, data: { status: keepHashes ? "banned" : "deleted", isGraduated: false } });
    }
  });
}

/** CCPA/CPRA access request: everything we hold about the signed-in user, as JSON. */
export async function exportAccountData(userId: string, reviewerId: string | null) {
  const db = getDb();
  const { decrypt } = await import("./crypto");
  const u = await db.user.findUniqueOrThrow({ where: { id: userId }, include: { verifications: { select: { provider: true, status: true, verifiedAt: true, createdAt: true } } } });
  const reviewer = reviewerId ? await db.reviewer.findUnique({ where: { id: reviewerId }, include: { reviews: true, history: true, strikes: true } }) : null;
  return {
    account: {
      email: u.emailEncrypted ? decrypt(u.emailEncrypted) : null,
      phone: u.phoneEncrypted ? decrypt(u.phoneEncrypted) : null,
      tier: u.tier,
      status: u.accountStatus,
      createdAt: u.createdAt,
      market: u.onboardingMarketCity ? `${u.onboardingMarketCity}, ${u.onboardingMarketState}` : null,
      budgetBand: u.onboardingBudgetBand,
      attestationVersion: u.attestationVersion,
      attestedAt: u.attestedAt,
    },
    verifications: u.verifications,
    reviewer,
    note: "Identity documents are held by our verification vendor, not by us.",
  };
}
