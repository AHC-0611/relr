import { config, LIMITS } from "./config";
import { bandBySlug } from "./budget";
import { getPublicDb } from "./db";
import { findPlaceBySlug, slugify } from "./places";
import { propertyPath } from "./reviews";
import { badgeFor } from "./verification";

/**
 * Everything public pages, sitemaps and public APIs read. Uses the public-read DB role and explicit
 * `select`s: there is no code path here that can return private_identity data.
 */

const reviewSelect = {
  id: true,
  visitType: true,
  priceOpinionUsd: true,
  userReportedAskingPriceUsd: true,
  askingPriceReportedOn: true,
  tags: true,
  commentary: true,
  publishedAt: true,
  pseudonymAtSubmission: true,
  reviewer: { select: { pseudonymDisplay: true, pseudonymSlug: true, disclosureRole: true, isVerified: true } },
} as const;

type RawReview = {
  id: string;
  visitType: string;
  priceOpinionUsd: number;
  userReportedAskingPriceUsd: number | null;
  askingPriceReportedOn: Date | null;
  tags: string[];
  commentary: string;
  publishedAt: Date | null;
  pseudonymAtSubmission: string;
  reviewer: { pseudonymDisplay: string; pseudonymSlug: string; disclosureRole: string; isVerified: boolean };
};

export type PublicReview = ReturnType<typeof toPublicReview>;

export function toPublicReview(r: RawReview) {
  return {
    id: r.id,
    pseudonym: r.reviewer.pseudonymDisplay,
    buyerSlug: r.reviewer.pseudonymSlug,
    previouslyReviewedAs: r.pseudonymAtSubmission !== r.reviewer.pseudonymDisplay ? r.pseudonymAtSubmission : null,
    disclosureBadge: badgeFor(r.reviewer.disclosureRole),
    verified: r.reviewer.isVerified,
    visitType: r.visitType as "in_person" | "online_only",
    priceOpinionUsd: r.priceOpinionUsd,
    userReportedAskingPriceUsd: config.allowUserReportedAskingPrice ? r.userReportedAskingPriceUsd : null,
    askingPriceReportedOn: config.allowUserReportedAskingPrice && r.userReportedAskingPriceUsd ? r.askingPriceReportedOn : null,
    tags: r.tags,
    commentary: r.commentary,
    publishedAt: r.publishedAt,
  };
}

export async function getPropertyPage(state: string, citySlug: string, slug: string) {
  const db = getPublicDb();
  const p = await db.property.findFirst({
    where: { state: state.toUpperCase(), citySlug, slug },
    select: {
      id: true, streetAddress: true, unit: true, city: true, state: true, postalCode: true, slug: true, citySlug: true,
      marketStatus: true, publishedReviewCount: true, medianPriceOpinion: true, inPersonCount: true, topTags: true,
      links: { where: { status: { in: ["active", "inactive"] } }, select: { id: true, normalizedUrl: true, sourceDomain: true, status: true }, orderBy: { createdAt: "asc" } },
      reviews: { where: { status: "published" }, select: reviewSelect, orderBy: { publishedAt: "desc" } },
      ownerResponses: { where: { status: "published" }, select: { id: true, responderRole: true, body: true, publishedAt: true }, take: 1, orderBy: { publishedAt: "desc" } },
    },
  });
  if (!p) return null;
  const reviews = p.reviews.map(toPublicReview);
  const showAggregate = p.publishedReviewCount >= LIMITS.aggregateMinReviews;
  return {
    id: p.id,
    address: { street: p.streetAddress, unit: p.unit, city: p.city, state: p.state, postalCode: p.postalCode },
    path: propertyPath(p),
    citySlug: p.citySlug,
    marketStatus: p.marketStatus,
    publishedReviewCount: p.publishedReviewCount,
    aggregate: showAggregate
      ? { medianPriceOpinionUsd: p.medianPriceOpinion, inPerson: p.inPersonCount, onlineOnly: p.publishedReviewCount - p.inPersonCount, topTags: p.topTags }
      : null,
    links: p.links,
    reviews,
    ownerResponse: p.ownerResponses[0] ?? null,
    indexable: p.publishedReviewCount >= 1,
  };
}

export async function resolveBuyerSlug(slug: string): Promise<{ current: string } | null> {
  const db = getPublicDb();
  const h = await db.pseudonymHistory.findUnique({ where: { pseudonymSlug: slug }, select: { reviewer: { select: { pseudonymSlug: true } } } });
  return h ? { current: h.reviewer.pseudonymSlug } : null;
}

export async function getBuyerPage(slug: string) {
  const db = getPublicDb();
  const r = await db.reviewer.findUnique({
    where: { pseudonymSlug: slug },
    select: {
      id: true, pseudonymDisplay: true, pseudonymSlug: true, pseudonymRegion: true, marketCity: true, marketState: true, budgetBand: true,
      disclosureRole: true, approvedReviewCount: true, status: true, createdAt: true, isVerified: true,
      history: { select: { pseudonymDisplay: true } },
      reviews: {
        where: { status: "published" },
        orderBy: { publishedAt: "desc" },
        select: {
          ...reviewSelect,
          property: { select: { streetAddress: true, unit: true, city: true, state: true, slug: true, citySlug: true, marketStatus: true, links: { where: { status: "active" }, select: { normalizedUrl: true, sourceDomain: true } } } },
        },
      },
    },
  });
  if (!r || r.status === "deleted") return null;
  const reviews = r.reviews.map((rv) => ({ ...toPublicReview(rv), property: { ...rv.property, path: propertyPath(rv.property) } }));
  return {
    pseudonym: r.pseudonymDisplay,
    slug: r.pseudonymSlug,
    region: r.pseudonymRegion,
    marketState: r.marketState,
    marketCity: r.marketCity,
    marketCitySlug: slugify(r.marketCity),
    budgetBand: r.budgetBand,
    disclosureBadge: badgeFor(r.disclosureRole),
    verified: r.isVerified,
    formerHandles: r.history.map((h) => h.pseudonymDisplay),
    memberSince: r.createdAt,
    reviews,
    indexable: reviews.length >= 1 && r.status !== "banned",
  };
}

export async function getCityHub(state: string, citySlug: string) {
  const place = findPlaceBySlug(state, citySlug);
  const db = getPublicDb();
  const properties = await db.property.findMany({
    where: { state: state.toUpperCase(), citySlug, publishedReviewCount: { gte: 1 } },
    orderBy: { updatedAt: "desc" },
    take: 200,
    select: { streetAddress: true, unit: true, city: true, state: true, slug: true, citySlug: true, publishedReviewCount: true, medianPriceOpinion: true, marketStatus: true },
  });
  if (!place && !properties.length) return null;
  const bands = await db.reviewer.groupBy({
    by: ["budgetBand"],
    where: { marketState: state.toUpperCase(), marketCity: place?.city ?? properties[0]?.city ?? "", status: { in: ["active", "cooldown"] }, approvedReviewCount: { gte: 1 } },
    _count: { _all: true },
  });
  return {
    city: place?.city ?? properties[0].city,
    state: state.toUpperCase(),
    citySlug,
    properties: properties.map((p) => ({ ...p, path: propertyPath(p), medianPriceOpinion: p.publishedReviewCount >= LIMITS.aggregateMinReviews ? p.medianPriceOpinion : null })),
    budgetBands: bands.map((b) => ({ label: b.budgetBand, slug: b.budgetBand.replace("$", "").replace("+", "-plus").replace(".", "-").toLowerCase(), buyers: b._count._all })),
    indexable: properties.length >= 1,
  };
}

export async function getBudgetHub(state: string, citySlug: string, bandSlug: string) {
  const band = bandBySlug(bandSlug);
  if (!band) return null;
  const db = getPublicDb();
  const known = findPlaceBySlug(state, citySlug);
  const anyProp = known ? null : await db.property.findFirst({ where: { state: state.toUpperCase(), citySlug }, select: { city: true, state: true } });
  const place = known ?? (anyProp ? { city: anyProp.city, state: anyProp.state } : null);
  if (!place) return null;
  const buyers = await db.reviewer.findMany({
    where: { marketState: place.state, marketCity: place.city, budgetBand: band.label, status: { in: ["active", "cooldown"] }, approvedReviewCount: { gte: 1 } },
    select: { id: true, pseudonymDisplay: true, pseudonymSlug: true, disclosureRole: true, approvedReviewCount: true, isVerified: true },
    orderBy: { sequenceNum: "asc" },
  });
  const properties = buyers.length
    ? await db.property.findMany({
        where: { reviews: { some: { status: "published", reviewerId: { in: buyers.map((b) => b.id) } } } },
        select: { streetAddress: true, unit: true, city: true, state: true, slug: true, citySlug: true, publishedReviewCount: true, medianPriceOpinion: true, marketStatus: true },
        take: 200,
      })
    : [];
  return {
    city: place.city,
    state: place.state,
    citySlug,
    band,
    buyers: buyers.map((b) => ({ pseudonym: b.pseudonymDisplay, slug: b.pseudonymSlug, badge: badgeFor(b.disclosureRole), verified: b.isVerified, reviewCount: b.approvedReviewCount })),
    properties: properties.map((p) => ({ ...p, path: propertyPath(p), medianPriceOpinion: p.publishedReviewCount >= LIMITS.aggregateMinReviews ? p.medianPriceOpinion : null })),
    indexable: properties.length >= 1,
  };
}

export async function getHomeData() {
  const db = getPublicDb();
  const recent = await db.review.findMany({
    where: { status: "published" },
    orderBy: { publishedAt: "desc" },
    take: 6,
    select: { ...reviewSelect, property: { select: { streetAddress: true, unit: true, city: true, state: true, slug: true, citySlug: true } } },
  });
  const forMap = await db.review.findMany({
    where: { status: "published", property: { latitude: { not: null }, longitude: { not: null } } },
    orderBy: { publishedAt: "desc" },
    take: 40,
    select: { ...reviewSelect, property: { select: { id: true, streetAddress: true, unit: true, city: true, state: true, slug: true, citySlug: true, latitude: true, longitude: true } } },
  });
  // One card per home (its newest review), newest homes first
  const seen = new Set<string>();
  const map = forMap
    .filter((r) => (seen.has(r.property.id) ? false : (seen.add(r.property.id), true)))
    .slice(0, 20)
    .map((r) => ({
      id: r.id,
      lat: r.property.latitude!,
      lng: r.property.longitude!,
      address: `${r.property.streetAddress}${r.property.unit ? `, ${r.property.unit}` : ""}, ${r.property.city}, ${r.property.state}`,
      path: propertyPath(r.property),
      pseudonym: r.reviewer.pseudonymDisplay,
      verified: r.reviewer.isVerified,
      price: `$${r.priceOpinionUsd.toLocaleString("en-US")}`,
      visit: r.visitType === "in_person" ? "Toured in person" : "Reviewed online",
      snippet: r.commentary.length > 180 ? r.commentary.slice(0, 177).trimEnd() + "…" : r.commentary,
    }));
  const cities = await db.property.groupBy({ by: ["state", "citySlug", "city"], where: { publishedReviewCount: { gte: 1 } }, _count: { _all: true }, orderBy: { _count: { citySlug: "desc" } }, take: 12 });
  return {
    map,
    recent: recent.map((r) => ({ ...toPublicReview(r), property: { ...r.property, path: propertyPath(r.property) } })),
    cities: cities.map((c) => ({ city: c.city, state: c.state, citySlug: c.citySlug, count: c._count._all })),
  };
}

// ── Sitemaps (FR-13): indexable URLs only ────────────────

export const SITEMAP_PAGE_SIZE = 5000;

export async function sitemapCounts() {
  const db = getPublicDb();
  const [properties, buyers, cityRows, bandRows] = await Promise.all([
    db.property.count({ where: { publishedReviewCount: { gte: 1 } } }),
    db.reviewer.count({ where: { approvedReviewCount: { gte: 1 }, status: { in: ["active", "cooldown", "suspended"] } } }),
    db.property.groupBy({ by: ["state", "citySlug"], where: { publishedReviewCount: { gte: 1 } } }),
    marketBandUrls(),
  ]);
  return { properties, buyers, markets: cityRows.length + bandRows.length };
}

async function marketBandUrls() {
  const db = getPublicDb();
  const rows = await db.$queryRaw<{ state: string; city: string; budget_band: string }[]>`
    SELECT DISTINCT rv."market_state" AS state, rv."market_city" AS city, rv."budget_band"
    FROM "public"."reviewers" rv
    JOIN "public"."reviews" r ON r."reviewer_id" = rv."id" AND r."status" = 'published'
    WHERE rv."status" IN ('active', 'cooldown')`;
  return rows.map((r) => `/markets/${r.state.trim().toLowerCase()}/${slugify(r.city)}/${r.budget_band.replace("$", "").replace("+", "-plus").replace(".", "-").toLowerCase()}`);
}

export async function sitemapUrls(type: "properties" | "buyers" | "markets" | "pages", page: number): Promise<{ loc: string; lastmod?: Date }[]> {
  const db = getPublicDb();
  const skip = (page - 1) * SITEMAP_PAGE_SIZE;
  if (type === "properties") {
    const rows = await db.property.findMany({ where: { publishedReviewCount: { gte: 1 } }, select: { state: true, citySlug: true, slug: true, updatedAt: true }, orderBy: { createdAt: "asc" }, skip, take: SITEMAP_PAGE_SIZE });
    return rows.map((p) => ({ loc: propertyPath(p), lastmod: p.updatedAt }));
  }
  if (type === "buyers") {
    const rows = await db.reviewer.findMany({ where: { approvedReviewCount: { gte: 1 }, status: { in: ["active", "cooldown", "suspended"] } }, select: { pseudonymSlug: true }, orderBy: { createdAt: "asc" }, skip, take: SITEMAP_PAGE_SIZE });
    return rows.map((r) => ({ loc: `/b/${r.pseudonymSlug}` }));
  }
  if (type === "markets") {
    const cities = await db.property.groupBy({ by: ["state", "citySlug"], where: { publishedReviewCount: { gte: 1 } } });
    const all = [...cities.map((c) => `/markets/${c.state.toLowerCase()}/${c.citySlug}`), ...(await marketBandUrls())].sort();
    return all.slice(skip, skip + SITEMAP_PAGE_SIZE).map((loc) => ({ loc }));
  }
  return page === 1 ? ["/", "/policies/guidelines", "/policies/privacy", "/policies/terms", "/policies/dmca"].map((loc) => ({ loc })) : [];
}
