import { config } from "./config";

/** Rate-limiter seam (PRD §6 stack note, FR-12). Memory for dev/single instance; Upstash REST for prod. */

export interface RateLimitResult {
  ok: boolean;
  remaining: number;
  resetAt: number;
}

export interface RateLimiter {
  hit(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult>;
}

export class MemoryRateLimiter implements RateLimiter {
  private buckets = new Map<string, { count: number; resetAt: number }>();
  async hit(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult> {
    const now = Date.now();
    let b = this.buckets.get(key);
    if (!b || b.resetAt <= now) {
      b = { count: 0, resetAt: now + windowSeconds * 1000 };
      this.buckets.set(key, b);
    }
    b.count++;
    if (this.buckets.size > 50_000) {
      for (const [k, v] of this.buckets) if (v.resetAt <= now) this.buckets.delete(k);
    }
    return { ok: b.count <= limit, remaining: Math.max(0, limit - b.count), resetAt: b.resetAt };
  }
  reset() {
    this.buckets.clear();
  }
}

/** Fixed-window counter on Upstash Redis via its REST API (talks only to the configured Upstash host). */
export class UpstashRateLimiter implements RateLimiter {
  constructor(private url: string, private token: string) {}
  async hit(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult> {
    const k = `rl:${key}`;
    const res = await fetch(`${this.url}/pipeline`, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.token}`, "Content-Type": "application/json" },
      body: JSON.stringify([["INCR", k], ["EXPIRE", k, String(windowSeconds), "NX"], ["PTTL", k]]),
      cache: "no-store",
    });
    if (!res.ok) return { ok: true, remaining: limit, resetAt: Date.now() + windowSeconds * 1000 }; // fail open, logged by platform
    const data = (await res.json()) as { result: number }[];
    const count = Number(data[0]?.result ?? 0);
    const pttl = Number(data[2]?.result ?? windowSeconds * 1000);
    return { ok: count <= limit, remaining: Math.max(0, limit - count), resetAt: Date.now() + Number(pttl) };
  }
}

let limiter: RateLimiter | undefined;
export function rateLimiter(): RateLimiter {
  if (limiter) return limiter;
  if (config.rateLimiter === "upstash") {
    const url = process.env.UPSTASH_REDIS_REST_URL;
    const token = process.env.UPSTASH_REDIS_REST_TOKEN;
    if (!url || !token) throw new Error("RATE_LIMITER=upstash needs UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN");
    limiter = new UpstashRateLimiter(url.replace(/\/$/, ""), token);
  } else {
    limiter = new MemoryRateLimiter();
  }
  return limiter;
}

export const RATE = {
  magicLinkPerIp: { limit: 10, window: 3600 },
  magicLinkPerEmail: { limit: 5, window: 3600 },
  otpSendPerUser: { limit: 5, window: 3600 },
  idvStartPerUser: { limit: 5, window: 86400 },
  reportsPerIp: { limit: 10, window: 3600 },
  disputesPerIp: { limit: 5, window: 3600 },
} as const;
