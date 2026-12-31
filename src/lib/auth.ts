import { config } from "./config";
import { decrypt, encrypt, lookupHash, randomToken } from "./crypto";
import { getDb } from "./db";
import { UserError } from "./errors";
import { providers } from "./providers";
import { isDisposableEmail, normalizeEmail } from "./providers/email";
import { RATE, rateLimiter } from "./ratelimit";

/** Passwordless magic-link auth with server-side sessions (PRD Builder Instruction 6). Framework-agnostic. */

export const SESSION_COOKIE = "sid";
export const SESSION_DAYS = 30;
const MAGIC_LINK_MINUTES = 15;

export async function requestMagicLink(emailInput: string, ip: string | null, next = "/verify"): Promise<{ devLink?: string }> {
  if (!config.emailEnabled) throw new UserError("Email sign-in isn't turned on yet. Use Google, Facebook or X.");
  const email = normalizeEmail(emailInput);
  if (!email) throw new UserError("Enter a valid email address.");
  if (isDisposableEmail(email)) throw new UserError("Disposable email addresses can't be used. Please use your regular email.");

  const rl = rateLimiter();
  const byIp = await rl.hit(`ml:ip:${lookupHash(ip ?? "unknown")}`, RATE.magicLinkPerIp.limit, RATE.magicLinkPerIp.window);
  const byEmail = await rl.hit(`ml:em:${lookupHash(email)}`, RATE.magicLinkPerEmail.limit, RATE.magicLinkPerEmail.window);
  if (!byIp.ok || !byEmail.ok) throw new UserError("Too many sign-in requests. Try again in a little while.", "rate_limited");

  const emailHash = lookupHash(email);
  const existing = await getDb().user.findUnique({ where: { emailHash }, select: { accountStatus: true } });
  if (existing?.accountStatus === "banned") {
    // Neutral response; no link is sent to banned accounts.
    return {};
  }

  const token = randomToken(32);
  await getDb().magicLinkToken.create({
    data: {
      emailHash,
      emailEncrypted: encrypt(email),
      tokenHash: lookupHash(`ml:${token}`),
      expiresAt: new Date(Date.now() + MAGIC_LINK_MINUTES * 60_000),
    },
  });
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/verify";
  const link = `${config.siteUrl}/auth/callback?token=${encodeURIComponent(token)}&next=${encodeURIComponent(safeNext)}`;
  await providers.email.send(email, `Your ${config.productName} sign-in link`, `Sign in (link expires in ${MAGIC_LINK_MINUTES} minutes):\n${link}\n\nIf you didn't ask for this, ignore this email.`);
  return config.devShowMagicLinks ? { devLink: link } : {};
}

/**
 * Exchanges a magic-link token for a new session token. Creates the account on first sign-in.
 * If someone signed in with a provider that gave no email (some X accounts), the link confirms the email
 * onto that same account instead.
 */
export async function consumeMagicLink(token: string, currentUserId?: string | null): Promise<{ sessionToken: string; userId: string }> {
  const db = getDb();
  const tokenHash = lookupHash(`ml:${token}`);
  const row = await db.magicLinkToken.findUnique({ where: { tokenHash } });
  if (!row || row.usedAt || row.expiresAt < new Date()) throw new UserError("That sign-in link is invalid or has expired. Request a new one.");
  const claimed = await db.magicLinkToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
  if (claimed.count !== 1) throw new UserError("That sign-in link was already used.");

  let user = await db.user.findUnique({ where: { emailHash: row.emailHash } });
  if (user?.accountStatus === "banned") throw new UserError("This account can't sign in.");
  const current = !user && currentUserId ? await db.user.findUnique({ where: { id: currentUserId } }) : null;
  if (current && !current.emailVerifiedAt && current.accountStatus === "active") {
    user = await db.user.update({
      where: { id: current.id },
      data: { emailHash: row.emailHash, emailEncrypted: encrypt(decrypt(row.emailEncrypted)), emailVerifiedAt: new Date(), tier: Math.max(current.tier, 1) },
    });
  } else if (!user) {
    user = await db.user.create({ data: { emailHash: row.emailHash, emailEncrypted: encrypt(decrypt(row.emailEncrypted)), emailVerifiedAt: new Date(), tier: 1 } });
  } else if (!user.emailVerifiedAt) {
    user = await db.user.update({ where: { id: user.id }, data: { emailVerifiedAt: new Date(), tier: Math.max(user.tier, 1) } });
  }
  const sessionToken = await createSession(user.id);
  return { sessionToken, userId: user.id };
}

export async function createSession(userId: string): Promise<string> {
  const token = randomToken(32);
  await getDb().session.create({
    data: { userId, tokenHash: lookupHash(`s:${token}`), expiresAt: new Date(Date.now() + SESSION_DAYS * 86_400_000) },
  });
  return token;
}

export async function destroySession(token: string) {
  await getDb().session.deleteMany({ where: { tokenHash: lookupHash(`s:${token}`) } });
}

export interface SessionUser {
  id: string;
  sessionId: string;
  tier: number;
  accountStatus: string;
  staffRole: "none" | "moderator" | "admin" | "legal_admin";
  mfaPassed: boolean;
  hasTotp: boolean;
  reviewerId: string | null;
  emailVerified: boolean;
  onboarded: boolean;
}

export async function getSessionUser(token: string | undefined | null): Promise<SessionUser | null> {
  if (!token) return null;
  const s = await getDb().session.findUnique({ where: { tokenHash: lookupHash(`s:${token}`) }, include: { user: true } });
  if (!s || s.expiresAt < new Date()) return null;
  const u = s.user;
  if (u.accountStatus === "deleted" || u.accountStatus === "banned") return null;
  return {
    id: u.id,
    sessionId: s.id,
    tier: u.tier,
    accountStatus: u.accountStatus,
    staffRole: u.staffRole,
    mfaPassed: s.mfaPassed,
    hasTotp: !!u.totpSecretEncrypted,
    reviewerId: u.reviewerIdEncrypted ? decrypt(u.reviewerIdEncrypted) : null,
    emailVerified: !!u.emailVerifiedAt,
    onboarded: !!u.attestedAt && !!u.onboardingMarketCity,
  };
}

/** Decrypted email for the signed-in user's own dashboard. Never rendered on public pages. */
export async function getOwnEmail(userId: string): Promise<string | null> {
  const u = await getDb().user.findUnique({ where: { id: userId }, select: { emailEncrypted: true } });
  return u?.emailEncrypted ? decrypt(u.emailEncrypted) : null;
}
