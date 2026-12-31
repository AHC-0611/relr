import { NextResponse, type NextRequest } from "next/server";
import { consumeMagicLink, getSessionUser, SESSION_COOKIE, SESSION_DAYS } from "@/lib/auth";
import { config, isProduction } from "@/lib/config";
import { isUserError } from "@/lib/errors";

/** Email link: signs in, or confirms the email onto the account that is already signed in. */
export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token") ?? "";
  const nextRaw = req.nextUrl.searchParams.get("next") ?? "/verify";
  const next = nextRaw.startsWith("/") && !nextRaw.startsWith("//") ? nextRaw : "/verify";
  try {
    const current = await getSessionUser(req.cookies.get(SESSION_COOKIE)?.value);
    const { sessionToken } = await consumeMagicLink(token, current?.id);
    const res = NextResponse.redirect(new URL(next, config.siteUrl));
    res.cookies.set(SESSION_COOKIE, sessionToken, { httpOnly: true, secure: isProduction, sameSite: "lax", path: "/", maxAge: SESSION_DAYS * 86400 });
    return res;
  } catch (e) {
    const msg = isUserError(e) ? e.message : "Sign-in failed.";
    return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(msg)}`, config.siteUrl));
  }
}
