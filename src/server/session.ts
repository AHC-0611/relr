import "server-only";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { getSessionUser, SESSION_COOKIE, SESSION_DAYS, type SessionUser } from "@/lib/auth";
import { config, isProduction } from "@/lib/config";

export const currentUser = cache(async (): Promise<SessionUser | null> => {
  const jar = await cookies();
  return getSessionUser(jar.get(SESSION_COOKIE)?.value);
});

export async function setSessionCookie(token: string) {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, { httpOnly: true, secure: isProduction, sameSite: "lax", path: "/", maxAge: SESSION_DAYS * 86400 });
}

export async function clearSessionCookie() {
  (await cookies()).delete(SESSION_COOKIE);
}

export async function requireUser(next = "/account"): Promise<SessionUser> {
  const u = await currentUser();
  if (!u) redirect(`/login?next=${encodeURIComponent(next)}`);
  return u;
}

export async function requireReviewer(): Promise<SessionUser & { reviewerId: string }> {
  const u = await requireUser("/submit");
  if (!u.emailVerified || !u.reviewerId) redirect("/verify");
  return u as SessionUser & { reviewerId: string };
}

/** Staff gate; enforces TOTP MFA when required (always in production). */
export async function requireStaff(roles: Array<"moderator" | "admin" | "legal_admin"> = ["moderator", "admin", "legal_admin"]) {
  if (!config.adminUiEnabled) notFound();
  const u = await requireUser("/admin");
  if (!roles.includes(u.staffRole as "moderator")) redirect("/");
  if (config.requireStaffMfa && !u.mfaPassed) redirect("/admin/mfa");
  return u;
}

export async function requestMeta() {
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || null;
  return { ip, userAgent: h.get("user-agent"), nonce: h.get("x-nonce") ?? undefined };
}

export async function devScreenerOverride() {
  if (!config.mockProviders) return "none" as const;
  const v = (await cookies()).get("dev_screener")?.value;
  return (["pass", "flag", "reject"].includes(v ?? "") ? v : "none") as "none" | "pass" | "flag" | "reject";
}
