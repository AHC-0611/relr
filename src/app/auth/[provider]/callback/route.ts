import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, SESSION_DAYS } from "@/lib/auth";
import { config, isProduction } from "@/lib/config";
import { isUserError } from "@/lib/errors";
import { fetchProfile, isProvider, readStateCookie, signInWithProfile } from "@/lib/oauth";

export async function GET(req: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const fail = (msg: string) => NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(msg)}`, config.siteUrl));
  if (!isProvider(provider)) return fail("Unknown sign-in provider.");
  const saved = readStateCookie(req.cookies.get("oauth_state")?.value);
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  if (req.nextUrl.searchParams.get("error")) return fail("Sign-in was cancelled.");
  if (!saved || !code || saved.p !== provider || saved.state !== state) return fail("That sign-in expired. Try again.");
  try {
    const profile = await fetchProfile(provider, code, saved.verifier);
    const { sessionToken, needsEmail } = await signInWithProfile(provider, profile);
    const res = NextResponse.redirect(new URL(needsEmail ? "/verify" : saved.next, config.siteUrl));
    res.cookies.set(SESSION_COOKIE, sessionToken, { httpOnly: true, secure: isProduction, sameSite: "lax", path: "/", maxAge: SESSION_DAYS * 86400 });
    res.cookies.delete({ name: "oauth_state", path: "/auth" });
    return res;
  } catch (e) {
    return fail(isUserError(e) ? e.message : "Sign-in failed. Try again.");
  }
}
