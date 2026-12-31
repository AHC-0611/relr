import { NextResponse, type NextRequest } from "next/server";

/**
 * 1. Staging gate (PRD Builder Instruction 5): until PUBLIC_LAUNCH_ENABLED=true every route sits behind
 *    HTTP basic auth and is served with X-Robots-Tag: noindex. IDV webhooks stay reachable.
 * 2. /admin returns 404 unless ADMIN_UI_ENABLED (see adminEnabled).
 * 3. Strict Content-Security-Policy with a per-request nonce (PRD §14).
 */

function launchEnabled() {
  return ["1", "true", "yes", "on"].includes((process.env.PUBLIC_LAUNCH_ENABLED ?? "").toLowerCase());
}

/** Admin pages only exist where ADMIN_UI_ENABLED is on (local `npm run dev` by default) — never on the deployed site. */
function adminEnabled() {
  const v = (process.env.ADMIN_UI_ENABLED ?? "").toLowerCase();
  if (v) return ["1", "true", "yes", "on"].includes(v);
  return process.env.NODE_ENV !== "production";
}

function basicAuthOk(req: NextRequest) {
  const user = process.env.STAGING_BASIC_AUTH_USER ?? "";
  const pass = process.env.STAGING_BASIC_AUTH_PASSWORD ?? "";
  if (!user || !pass) return false;
  const header = req.headers.get("authorization") ?? "";
  if (!header.startsWith("Basic ")) return false;
  try {
    const [u, ...rest] = atob(header.slice(6)).split(":");
    return u === user && rest.join(":") === pass;
  } catch {
    return false;
  }
}

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const gated = !launchEnabled();

  if ((pathname === "/admin" || pathname.startsWith("/admin/")) && !adminEnabled()) {
    return new NextResponse("Not found", { status: 404, headers: { "X-Robots-Tag": "noindex" } });
  }

  if (gated && !pathname.startsWith("/api/webhooks/") && !basicAuthOk(req)) {
    return new NextResponse("Staging site — authentication required.", {
      status: 401,
      headers: { "WWW-Authenticate": 'Basic realm="staging", charset="UTF-8"', "X-Robots-Tag": "noindex, nofollow" },
    });
  }

  const nonce = btoa(crypto.randomUUID());
  const dev = process.env.NODE_ENV !== "production";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self'${dev ? " ws: wss:" : ""}`,
    "frame-ancestors 'none'",
    "form-action 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");

  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("content-security-policy", csp);
  const res = NextResponse.next({ request: { headers: requestHeaders } });
  res.headers.set("Content-Security-Policy", csp);
  if (gated) res.headers.set("X-Robots-Tag", "noindex, nofollow");
  return res;
}

export const config = {
  matcher: [{ source: "/((?!_next/static|_next/image|favicon.ico).*)" }],
};
