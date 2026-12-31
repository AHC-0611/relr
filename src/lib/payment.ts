import Stripe from "stripe";
import { config, LIMITS } from "./config";
import { dedupeTokenFor, randomToken } from "./crypto";
import { decrypt } from "./crypto";
import { getDb } from "./db";
import { UserError } from "./errors";

/**
 * $1 verification (replaces document IDV for the beta). A paid card is the "real person" signal:
 * dedupe_token = HMAC(card fingerprint, OPERATOR_SALT), so one card verifies one account, and a ban
 * on an account also blocks that card. Stripe when STRIPE_SECRET_KEY is set; otherwise, with
 * MOCK_PROVIDERS=true, a test-mode checkout screen at /verify/mock-pay.
 */

let stripe: Stripe | undefined;
function getStripe() {
  if (!process.env.STRIPE_SECRET_KEY) throw new Error("STRIPE_SECRET_KEY is not set");
  return (stripe ??= new Stripe(process.env.STRIPE_SECRET_KEY));
}

export type PaymentOutcome = "verified" | "duplicate" | "banned" | "failed" | "ignored";

export async function startVerificationPayment(userId: string): Promise<string> {
  const db = getDb();
  const u = await db.user.findUnique({ where: { id: userId } });
  if (!u || !u.emailVerifiedAt) throw new UserError("Confirm your email first.");
  if (!u.reviewerIdEncrypted) throw new UserError("Pick your market and budget first.");
  if (u.tier >= 2) throw new UserError("You're already verified.");

  if (config.stripeEnabled) {
    const session = await getStripe().checkout.sessions.create({
      mode: "payment",
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: LIMITS.verificationPriceCents,
            product_data: { name: `${config.productName} verified buyer`, description: "One-time $1 verification. Unlocks the Verified badge and extras." },
          },
        },
      ],
      client_reference_id: userId,
      metadata: { userId },
      success_url: `${config.siteUrl}/verify/paid?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${config.siteUrl}/verify?result=cancelled`,
    });
    await db.verification.create({ data: { userId, provider: "stripe", providerRefId: session.id, status: "pending" } });
    return session.url!;
  }
  if (!config.mockProviders) throw new UserError("Verification payments aren't set up yet.");
  const ref = `mockpay_${randomToken(12)}`;
  await db.verification.create({ data: { userId, provider: "mock", providerRefId: ref, status: "pending" } });
  return `/verify/mock-pay?session=${encodeURIComponent(ref)}`;
}

/** Applies a finished payment. Idempotent on providerRefId. */
export async function completeVerificationPayment(providerRefId: string, result: { paid: boolean; cardFingerprint: string | null }): Promise<{ outcome: PaymentOutcome; userId?: string }> {
  const db = getDb();
  const ver = await db.verification.findUnique({ where: { providerRefId } });
  if (!ver) throw new UserError("Unknown payment session", "unknown_session");
  if (ver.status !== "pending") return { outcome: ver.status === "verified" ? "ignored" : "ignored", userId: ver.userId };
  if (!result.paid || !result.cardFingerprint) {
    await db.verification.update({ where: { id: ver.id }, data: { status: "failed" } });
    return { outcome: "failed", userId: ver.userId };
  }
  const dedupeToken = dedupeTokenFor(`card:${result.cardFingerprint}`);
  if (await db.bannedIdentity.findUnique({ where: { dedupeToken } })) {
    await db.$transaction([
      db.verification.update({ where: { id: ver.id }, data: { status: "failed" } }),
      db.user.update({ where: { id: ver.userId }, data: { accountStatus: "banned" } }),
    ]);
    return { outcome: "banned", userId: ver.userId };
  }
  const dup = await db.verification.findUnique({ where: { dedupeToken } });
  if (dup && dup.userId !== ver.userId) {
    await db.verification.update({ where: { id: ver.id }, data: { status: "failed" } });
    return { outcome: "duplicate", userId: ver.userId };
  }
  await db.$transaction(async (tx) => {
    await tx.verification.update({ where: { id: ver.id }, data: { status: "verified", dedupeToken, verifiedAt: new Date() } });
    const user = await tx.user.update({ where: { id: ver.userId }, data: { tier: 2 } });
    if (user.reviewerIdEncrypted) {
      await tx.reviewer.update({ where: { id: decrypt(user.reviewerIdEncrypted) }, data: { isVerified: true, verifiedAt: new Date() } });
    }
  });
  return { outcome: "verified", userId: ver.userId };
}

/** Reads a Stripe Checkout session and applies it (used by both the success page and the webhook). */
export async function completeStripeSession(sessionId: string) {
  const s = await getStripe().checkout.sessions.retrieve(sessionId, { expand: ["payment_intent.payment_method"] });
  const pi = s.payment_intent as Stripe.PaymentIntent | null;
  const pm = (pi?.payment_method ?? null) as Stripe.PaymentMethod | null;
  return completeVerificationPayment(s.id, { paid: s.payment_status === "paid", cardFingerprint: pm?.card?.fingerprint ?? null });
}

export function stripeWebhookEvent(rawBody: string, signature: string) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) throw new UserError("Webhook secret not set", "bad_signature");
  try {
    return getStripe().webhooks.constructEvent(rawBody, signature, secret);
  } catch {
    throw new UserError("Invalid webhook signature", "bad_signature");
  }
}

/** Test-mode: the card that seed data already used, so "same card" always collides. */
export const MOCK_DUPLICATE_CARD = "mock-card-already-used";
