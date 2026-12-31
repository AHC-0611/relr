import { getSessionUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { mockProfile, signInWithProfile, type OAuthProvider } from "@/lib/oauth";
import { completeVerificationPayment, MOCK_DUPLICATE_CARD, startVerificationPayment } from "@/lib/payment";
import { MemoryRateLimiter, rateLimiter } from "@/lib/ratelimit";
import { saveOnboarding } from "@/lib/verification";

export const hasDb = !!process.env.TEST_DATABASE_URL;

export async function resetDb() {
  const db = getDb();
  const tables = await db.$queryRaw<{ s: string; t: string }[]>`
    SELECT table_schema AS s, table_name AS t FROM information_schema.tables
    WHERE table_schema IN ('public', 'private_identity') AND table_type = 'BASE TABLE' AND table_name <> '_prisma_migrations'`;
  await db.$executeRawUnsafe(`TRUNCATE ${tables.map((x) => `"${x.s}"."${x.t}"`).join(", ")} CASCADE`);
  (rateLimiter() as MemoryRateLimiter).reset();
}

let seq = 0;

/**
 * Signs up through the real service functions: social sign-in (test-mode profile) → market/budget →
 * optional $1 payment ("new" card, "duplicate" = the shared test card, or none).
 */
export async function signUp(opts: { email?: string; provider?: OAuthProvider; city?: string; state?: string; band?: string; role?: string; pay?: "new" | "duplicate" | "none" } = {}) {
  seq++;
  const email = opts.email ?? `user${seq}-${Date.now()}@example.com`;
  const { sessionToken, userId } = await signInWithProfile(opts.provider ?? "google", mockProfile(opts.provider ?? "google", email));
  const pseudonym = await saveOnboarding(userId, { city: opts.city ?? "Massapequa", state: opts.state ?? "NY", budgetBand: opts.band ?? "$500K", role: opts.role ?? "consumer_buyer", attest: true });
  let payOutcome: string | null = null;
  if (opts.pay && opts.pay !== "none") {
    const url = await startVerificationPayment(userId);
    const ref = new URL(url, "http://x").searchParams.get("session")!;
    payOutcome = (await completeVerificationPayment(ref, { paid: true, cardFingerprint: opts.pay === "duplicate" ? MOCK_DUPLICATE_CARD : `card-${seq}-${Date.now()}` })).outcome;
  }
  const user = await getSessionUser(sessionToken);
  return { email, userId, sessionToken, user: user!, pseudonym, payOutcome };
}

/** Marks a reviewer as verified + graduated (3 approvals, no strikes) so its reviews auto-publish. */
export async function graduate(reviewerId: string) {
  await getDb().reviewer.update({ where: { id: reviewerId }, data: { approvedReviewCount: 3, isGraduated: true, isVerified: true, verifiedAt: new Date() } });
}

export const STAFF = { id: "00000000-0000-0000-0000-000000000001", staffRole: "moderator" };
export const LEGAL = { id: "00000000-0000-0000-0000-000000000002", staffRole: "legal_admin" };

export const GOOD_TEXT =
  "Toured the open house Sunday. Kitchen cabinets are painted over older boxes and the upstairs bath needs a full gut. With renovated comps nearby around $520K, I would bid $465K.";

export function reviewInput(over: Record<string, unknown> = {}) {
  return {
    listingUrl: "https://www.zillow.com/homedetails/123-Main-St-Massapequa-NY-11758/1_zpid/",
    street: "123 Main Street",
    city: "Massapequa",
    state: "NY",
    postalCode: "11758",
    visitType: "in_person",
    priceOpinionUsd: 465000,
    askingPriceUsd: 499000,
    tags: ["Needs cosmetic updates"],
    commentary: GOOD_TEXT,
    conflictAttested: true,
    ...over,
  };
}
