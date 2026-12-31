/** Central, typed access to environment configuration and feature flags. */

function bool(name: string, fallback: boolean): boolean {
  const v = process.env[name];
  if (v === undefined || v === "") return fallback;
  return ["1", "true", "yes", "on"].includes(v.toLowerCase());
}

function str(name: string, fallback = ""): string {
  const v = process.env[name];
  return v === undefined || v === "" ? fallback : v;
}

export const isProduction = process.env.NODE_ENV === "production";

export const config = {
  productName: str("NEXT_PUBLIC_PRODUCT_NAME", "RELR"),
  siteUrl: str("NEXT_PUBLIC_SITE_URL", "http://localhost:3000").replace(/\/$/, ""),

  get publicLaunchEnabled() {
    return bool("PUBLIC_LAUNCH_ENABLED", false);
  },
  get allowUserReportedAskingPrice() {
    return bool("ALLOW_USER_REPORTED_ASKING_PRICE", true);
  },
  get idvBiometricEnabled() {
    return bool("IDV_BIOMETRIC_ENABLED", false);
  },
  get mockProviders() {
    return bool("MOCK_PROVIDERS", !isProduction);
  },
  get devShowMagicLinks() {
    // Shown on screen in local dev, or on a basic-auth test site that still uses mock providers
    return bool("DEV_SHOW_MAGIC_LINKS", false) && (!isProduction || this.mockProviders);
  },
  get requireStaffMfa() {
    return isProduction || bool("REQUIRE_STAFF_MFA", false);
  },
  get launchMarket(): { county: string; state: string } | null {
    const raw = str("LAUNCH_MARKET");
    const m = raw.match(/^\s*(.+?)\s+County\s*,\s*([A-Za-z]{2})\s*$/);
    return m ? { county: m[1], state: m[2].toUpperCase() } : null;
  },
  get blockedLinkDomains(): string[] {
    return str("BLOCKED_LINK_DOMAINS")
      .split(",")
      .map((d) => d.trim().toLowerCase())
      .filter(Boolean);
  },
  /** Admin pages exist only where this is on: local `npm run dev` by default, never the deployed site. */
  get adminUiEnabled() {
    return bool("ADMIN_UI_ENABLED", !isProduction);
  },
  /** Email links work when a real email service is set, or on screen in dev/test mode. */
  get emailEnabled() {
    return str("EMAIL_PROVIDER", "console") !== "console" || this.devShowMagicLinks;
  },
  get stripeEnabled() {
    return !!process.env.STRIPE_SECRET_KEY;
  },
  oauth(provider: "google" | "facebook" | "x") {
    const P = provider.toUpperCase();
    const id = process.env[`${P}_CLIENT_ID`];
    const secret = process.env[`${P}_CLIENT_SECRET`];
    return id && secret ? { id, secret } : null;
  },
  get policyUrls(): Record<string, string | undefined> {
    return {
      privacy: process.env.ENZUZO_PRIVACY_URL || undefined,
      terms: process.env.ENZUZO_TERMS_URL || undefined,
      dmca: process.env.ENZUZO_DMCA_URL || undefined,
    };
  },
  get rateLimiter() {
    return str("RATE_LIMITER", "memory");
  },
};

/** Version string recorded with every attestation (bump when the wording changes). */
export const ATTESTATION_VERSION = "2026-12-30.v1";

/** Moderation and limit constants from PRD §8 and §12. */
export const LIMITS = {
  commentaryMin: 80,
  commentaryMax: 1200,
  priceMin: 10_000,
  priceMax: 100_000_000,
  tagsMin: 1,
  tagsMax: 4,
  ownerResponseMax: 800,
  reviewsPerDay: 5, // verified ($1) reviewers
  reviewsPerMonth: 20,
  unverifiedReviewsPerDay: 2, // free accounts
  unverifiedReviewsPerMonth: 6,
  verificationPriceCents: 100,
  brigadingThreshold: 5, // reviews on one property in 24h
  graduationApprovedCount: 3,
  aggregateMinReviews: 3,
  editCooldownDays: 30,
  marketChangeCooldownDays: 90,
  appealWindowDays: 14,
  strikeWindowDays: 90,
  cooldownDays: 14,
  smallTownPopulation: 15_000,
  deadLinkFlagsNeeded: 2,
  queueSlaHours: 24,
  legalSlaHours: 12,
} as const;
