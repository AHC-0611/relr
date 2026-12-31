import crypto from "node:crypto";
import { createSession } from "./auth";
import { config } from "./config";
import { decrypt, encrypt, lookupHash, randomToken } from "./crypto";
import { getDb } from "./db";
import { UserError } from "./errors";
import { normalizeEmail } from "./providers/email";

/**
 * Social sign-in (Google, Facebook, X) with the OAuth 2.0 authorization-code flow + PKCE.
 * Each provider is turned on by its {PROVIDER}_CLIENT_ID / _CLIENT_SECRET env vars. With no keys and
 * MOCK_PROVIDERS=true, a test-mode screen stands in for the provider so the test site works without accounts.
 * These requests go only to the providers' own fixed endpoints, never to user-submitted URLs.
 */

export type OAuthProvider = "google" | "facebook" | "x";
export const OAUTH_PROVIDERS: { id: OAuthProvider; label: string }[] = [
  { id: "google", label: "Google" },
  { id: "facebook", label: "Facebook" },
  { id: "x", label: "X" },
];

export function isProvider(p: string): p is OAuthProvider {
  return p === "google" || p === "facebook" || p === "x";
}

/** Whether a sign-in button should show, and whether it goes to the real provider or the test screen. */
export function providerMode(p: OAuthProvider): "live" | "mock" | "off" {
  if (config.oauth(p)) return "live";
  return config.mockProviders ? "mock" : "off";
}

const ENDPOINTS = {
  google: {
    authorize: "https://accounts.google.com/o/oauth2/v2/auth",
    token: "https://oauth2.googleapis.com/token",
    scope: "openid email profile",
  },
  facebook: {
    authorize: "https://www.facebook.com/v19.0/dialog/oauth",
    token: "https://graph.facebook.com/v19.0/oauth/access_token",
    scope: "email public_profile",
  },
  x: {
    authorize: "https://x.com/i/oauth2/authorize",
    token: "https://api.x.com/2/oauth2/token",
    scope: "users.read tweet.read users.email",
  },
} as const;

export interface OAuthProfile {
  providerAccountId: string;
  email: string | null;
  emailVerified: boolean;
}

export function redirectUri(p: OAuthProvider) {
  return `${config.siteUrl}/auth/${p}/callback`;
}

export function pkcePair() {
  const verifier = randomToken(48);
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

export function authorizeUrl(p: OAuthProvider, state: string, challenge: string): string {
  const keys = config.oauth(p);
  if (!keys) throw new UserError(`${p} sign-in isn't set up yet.`);
  const u = new URL(ENDPOINTS[p].authorize);
  u.searchParams.set("client_id", keys.id);
  u.searchParams.set("redirect_uri", redirectUri(p));
  u.searchParams.set("response_type", "code");
  u.searchParams.set("scope", ENDPOINTS[p].scope);
  u.searchParams.set("state", state);
  u.searchParams.set("code_challenge", challenge);
  u.searchParams.set("code_challenge_method", "S256");
  if (p === "google") u.searchParams.set("prompt", "select_account");
  return u.toString();
}

async function postForm(url: string, body: Record<string, string>, basic?: string) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json", ...(basic ? { Authorization: `Basic ${basic}` } : {}) },
    body: new URLSearchParams(body).toString(),
    cache: "no-store",
  });
  if (!res.ok) throw new UserError("Sign-in with that provider failed. Try again.");
  return res.json() as Promise<Record<string, unknown>>;
}

async function getJson(url: string, token: string) {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, cache: "no-store" });
  if (!res.ok) throw new UserError("Couldn't read your profile from that provider.");
  return res.json() as Promise<Record<string, unknown>>;
}

/** Exchanges the code for a token and reads the account id + email from the provider. */
export async function fetchProfile(p: OAuthProvider, code: string, verifier: string): Promise<OAuthProfile> {
  const keys = config.oauth(p)!;
  const common = { grant_type: "authorization_code", code, redirect_uri: redirectUri(p), code_verifier: verifier };
  if (p === "google") {
    const tok = await postForm(ENDPOINTS.google.token, { ...common, client_id: keys.id, client_secret: keys.secret });
    const me = await getJson("https://openidconnect.googleapis.com/v1/userinfo", String(tok.access_token));
    return { providerAccountId: String(me.sub), email: me.email ? String(me.email) : null, emailVerified: me.email_verified === true };
  }
  if (p === "facebook") {
    const tok = await postForm(ENDPOINTS.facebook.token, { ...common, client_id: keys.id, client_secret: keys.secret });
    const me = await getJson("https://graph.facebook.com/me?fields=id,email", String(tok.access_token));
    // Facebook only returns an email the person has confirmed with Facebook
    return { providerAccountId: String(me.id), email: me.email ? String(me.email) : null, emailVerified: !!me.email };
  }
  const basic = Buffer.from(`${keys.id}:${keys.secret}`).toString("base64");
  const tok = await postForm(ENDPOINTS.x.token, { ...common, client_id: keys.id }, basic);
  const me = await getJson("https://api.x.com/2/users/me?user.fields=confirmed_email", String(tok.access_token));
  const data = (me.data ?? {}) as Record<string, unknown>;
  const email = data.confirmed_email ? String(data.confirmed_email) : null;
  return { providerAccountId: String(data.id), email, emailVerified: !!email };
}

/**
 * Finds or creates the account for a social identity and starts a session.
 * Links to an existing account only through the same provider identity or the same verified email.
 */
export async function signInWithProfile(p: OAuthProvider, profile: OAuthProfile): Promise<{ sessionToken: string; userId: string; needsEmail: boolean }> {
  if (!profile.providerAccountId || profile.providerAccountId === "undefined") throw new UserError("That provider didn't return an account id.");
  const db = getDb();
  const email = profile.emailVerified && profile.email ? normalizeEmail(profile.email) : null;

  const link = await db.oAuthAccount.findUnique({ where: { provider_providerAccountId: { provider: p, providerAccountId: profile.providerAccountId } }, include: { user: true } });
  let user = link?.user ?? null;
  if (!user && email) user = await db.user.findUnique({ where: { emailHash: lookupHash(email) } });
  if (user?.accountStatus === "banned") throw new UserError("This account can't sign in.");
  if (user?.accountStatus === "deleted") user = null;

  if (!user) {
    user = await db.user.create({
      data: email
        ? { emailHash: lookupHash(email), emailEncrypted: encrypt(email), emailVerifiedAt: new Date(), tier: 1 }
        : { tier: 0 },
    });
  } else if (email && !user.emailVerifiedAt) {
    user = await db.user.update({ where: { id: user.id }, data: { emailVerifiedAt: new Date(), tier: Math.max(user.tier, 1) } });
  }
  if (!link) {
    await db.oAuthAccount.upsert({
      where: { provider_providerAccountId: { provider: p, providerAccountId: profile.providerAccountId } },
      update: {},
      create: { userId: user.id, provider: p, providerAccountId: profile.providerAccountId },
    });
  }
  const sessionToken = await createSession(user.id);
  return { sessionToken, userId: user.id, needsEmail: !user.emailVerifiedAt };
}

/** Test-mode stand-in profile: the same email always maps to the same fake provider account. */
export function mockProfile(p: OAuthProvider, emailInput: string, withEmail = true): OAuthProfile {
  const email = normalizeEmail(emailInput);
  if (!email) throw new UserError("Enter an email for the test account.");
  return { providerAccountId: `mock-${p}-${lookupHash(email).slice(0, 16)}`, email: withEmail ? email : null, emailVerified: withEmail };
}

export function stateCookieValue(v: { p: string; verifier: string; state: string; next: string }) {
  return Buffer.from(encrypt(JSON.stringify({ ...v, at: Date.now() }))).toString("base64url");
}

export function readStateCookie(raw: string | undefined): { p: string; verifier: string; state: string; next: string; at: number } | null {
  if (!raw) return null;
  try {
    const j = JSON.parse(decrypt(Buffer.from(raw, "base64url")));
    return Date.now() - j.at < 10 * 60_000 ? j : null;
  } catch {
    return null;
  }
}
