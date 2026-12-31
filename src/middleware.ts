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

/** Trims spaces and one pair of surrounding quotes, which are easy to paste into a hosting dashboard by accident. */
function clean(v: string | undefined) {
  return (v ?? "").trim().replace(/^(["'])(.*)\1$/, "$2");
}

function stagingCreds() {
  return { user: clean(process.env.STAGING_BASIC_AUTH_USER), pass: clean(process.env.STAGING_BASIC_AUTH_PASSWORD) };
}

function basicAuthOk(req: NextRequest) {
  const { user, pass } = stagingCreds();
  if (!user || !pass) return false;
  const header = req.headers.get("authorization") ?? "";
  if (!header.startsWith("Basic ")) return false;
  try {
    const bytes = Uint8Array.from(atob(header.slice(6).trim()), (c) => c.charCodeAt(0));
    const decoded = new TextDecoder().decode(bytes);
    const i = decoded.indexOf(":");
    if (i < 0) return false;
    // Username ignores case (phones often capitalize the first letter); the password stays exact
    return decoded.slice(0, i).trim().toLowerCase() === user.toLowerCase() && decoded.slice(i + 1).trim() === pass;
  } catch {
    return false;
  }
}

/**
 * Writes one line to the hosting logs when someone sends a test-site login that doesn't match, to help fix setup
 * mistakes. Logs only lengths and which part matched — never the username or password themselves.
 */
function logFailedLogin(req: NextRequest) {
  const header = req.headers.get("authorization") ?? "";
  if (!header.startsWith("Basic ")) return; // first visit: the browser hasn't sent a login yet
  const { user, pass } = stagingCreds();
  let u = "", p = "";
  try {
    const d = new TextDecoder().decode(Uint8Array.from(atob(header.slice(6).trim()), (c) => c.charCodeAt(0)));
    const i = d.indexOf(":");
    u = i >= 0 ? d.slice(0, i).trim() : d;
    p = i >= 0 ? d.slice(i + 1) : "";
  } catch {}
  console.warn(
    `[test-site lock] login rejected: env=${process.env.VERCEL_ENV ?? process.env.NODE_ENV} ` +
      `usernameSetting=${user.length} chars, passwordSetting=${pass.length} chars; ` +
      `sent username ${u.length} chars (${u.toLowerCase() === user.toLowerCase() ? "matches" : "no match"}), password ${p.length} chars (${p.trim() === pass ? "matches" : "no match"})`,
  );
}

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const gated = !launchEnabled();

  if ((pathname === "/admin" || pathname.startsWith("/admin/")) && !adminEnabled()) {
    return new NextResponse("Not found", { status: 404, headers: { "X-Robots-Tag": "noindex" } });
  }

  if (gated && !pathname.startsWith("/api/webhooks/")) {
    const { user, pass } = stagingCreds();
    if (!user || !pass) {
      // Still locked, but say why instead of asking for a password that can never work
      return new NextResponse(
        "This test site is locked, but its login isn't set up yet: add STAGING_BASIC_AUTH_USER and STAGING_BASIC_AUTH_PASSWORD in your hosting settings, then redeploy.",
        { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8", "X-Robots-Tag": "noindex, nofollow" } },
      );
    }
  }

  if (gated && !pathname.startsWith("/api/webhooks/") && !basicAuthOk(req)) {
    logFailedLogin(req);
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
