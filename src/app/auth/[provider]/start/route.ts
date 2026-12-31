import { NextResponse, type NextRequest } from "next/server";
import { config, isProduction } from "@/lib/config";
import { randomToken } from "@/lib/crypto";
import { authorizeUrl, isProvider, pkcePair, providerMode, stateCookieValue } from "@/lib/oauth";

export async function GET(req: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const nextRaw = req.nextUrl.searchParams.get("next") ?? "/verify";
  const next = nextRaw.startsWith("/") && !nextRaw.startsWith("//") ? nextRaw : "/verify";
  if (!isProvider(provider)) return NextResponse.redirect(new URL("/login", config.siteUrl));
  const mode = providerMode(provider);
  if (mode === "mock") return NextResponse.redirect(new URL(`/auth/mock?provider=${provider}&next=${encodeURIComponent(next)}`, config.siteUrl));
  if (mode === "off") return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent("That sign-in option isn't available yet.")}`, config.siteUrl));
  const state = randomToken(16);
  const { verifier, challenge } = pkcePair();
  const res = NextResponse.redirect(authorizeUrl(provider, state, challenge));
  res.cookies.set("oauth_state", stateCookieValue({ p: provider, verifier, state, next }), { httpOnly: true, secure: isProduction, sameSite: "lax", path: "/auth", maxAge: 600 });
  return res;
}
