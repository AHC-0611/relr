import { config } from "./config";

/**
 * FR-02 — Universal link normalization. Pure string work: this module never makes a network request.
 */

const TRACKING_PARAMS = new Set(["fbclid", "gclid", "ref", "msclkid", "dclid", "yclid", "mc_cid", "mc_eid", "igshid"]);

export const URL_SHORTENERS = new Set([
  "bit.ly", "t.co", "tinyurl.com", "goo.gl", "ow.ly", "is.gd", "buff.ly", "rebrand.ly", "cutt.ly",
  "shorturl.at", "tiny.cc", "lnkd.in", "rb.gy", "t.ly", "bl.ink", "s.id", "v.gd", "qr.ae", "trib.al",
  "fb.me", "amzn.to", "youtu.be", "shorturl.com", "short.io", "linktr.ee", "zws.im",
]);

/** Default blocklist: adult, malware-adjacent or abuse-prone hosts, plus our own domain. Extend via BLOCKED_LINK_DOMAINS. */
const DEFAULT_BLOCKED = ["pastebin.com", "4chan.org", "kiwifarms.net", "onion.ws", "grabify.link", "iplogger.org"];

export type NormalizeResult =
  | { ok: true; url: string; sourceDomain: string }
  | { ok: false; error: string };

function isIpv4(host: string) {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || /^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host);
}

function hostMatches(host: string, domain: string) {
  return host === domain || host.endsWith("." + domain);
}

export function normalizeListingUrl(input: string): NormalizeResult {
  const raw = (input ?? "").trim();
  if (!raw) return { ok: false, error: "Paste a link to a public listing page." };
  if (raw.length > 2048) return { ok: false, error: "That link is too long." };
  if (!/^https:\/\//i.test(raw)) return { ok: false, error: "Only secure https:// links are accepted." };

  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return { ok: false, error: "That doesn't look like a valid link." };
  }
  if (u.protocol !== "https:") return { ok: false, error: "Only secure https:// links are accepted." };
  if (u.username || u.password) return { ok: false, error: "Links with embedded credentials are not accepted." };
  if (u.port && u.port !== "443") return { ok: false, error: "Links with a custom port are not accepted." };

  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  if (host.startsWith("[") || host.includes(":")) return { ok: false, error: "IP-address links are not accepted. Use the listing site's address." };
  if (isIpv4(host)) return { ok: false, error: "IP-address links are not accepted. Use the listing site's address." };
  if (
    host === "localhost" ||
    hostMatches(host, "localhost") ||
    /\.(local|internal|lan|home|corp|intranet|localdomain|test|invalid|example)$/.test(host)
  ) {
    return { ok: false, error: "Private or local network links are not accepted." };
  }
  const labels = host.split(".");
  if (labels.length < 2 || !/^[a-z]{2,63}$|^xn--[a-z0-9-]+$/.test(labels[labels.length - 1])) {
    return { ok: false, error: "That link doesn't have a valid public website address." };
  }
  if (!labels.every((l) => /^(?!-)[a-z0-9-]{1,63}(?<!-)$/.test(l))) {
    return { ok: false, error: "That link doesn't have a valid public website address." };
  }

  const bare = host.replace(/^www\./, "");
  if ([...URL_SHORTENERS].some((d) => hostMatches(bare, d))) {
    return { ok: false, error: "Shortened links are not accepted. Paste the full listing page address." };
  }
  const siteHost = (() => {
    try {
      return new URL(config.siteUrl).hostname.replace(/^www\./, "");
    } catch {
      return "";
    }
  })();
  const blocked = [...DEFAULT_BLOCKED, ...config.blockedLinkDomains, ...(siteHost && siteHost !== "localhost" ? [siteHost] : [])];
  if (blocked.some((d) => hostMatches(bare, d))) {
    return { ok: false, error: "Links to that website are not accepted." };
  }

  // Strip tracking params and fragment; sort the remaining params for stable dedupe
  const kept: [string, string][] = [];
  u.searchParams.forEach((value, k) => {
    const lk = k.toLowerCase();
    if (lk.startsWith("utm_") || TRACKING_PARAMS.has(lk)) return;
    kept.push([k, value]);
  });
  kept.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const qs = new URLSearchParams(kept).toString();

  let path = u.pathname.replace(/\/{2,}/g, "/");
  if (path.length > 1) path = path.replace(/\/$/, "");

  const url = `https://${host}${path}${qs ? "?" + qs : ""}`;
  return { ok: true, url, sourceDomain: bare };
}
