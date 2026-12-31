/**
 * Sample data so the test site has something to show: four reviewers (two Verified) and five reviews
 * in Nassau County, NY. Run with `npm run db:seed`. Creates NO staff/admin accounts; grant those locally
 * with `npm run make-staff`.
 */
import "dotenv/config";
import { dedupeTokenFor, encrypt, lookupHash } from "../src/lib/crypto";
import { getDb } from "../src/lib/db";
import { MOCK_DUPLICATE_CARD } from "../src/lib/payment";
import { slugify } from "../src/lib/places";
import { MockAddressNormalizer } from "../src/lib/providers/address";
import { locateProperty, recomputePropertyStats } from "../src/lib/reviews";
import { normalizeListingUrl } from "../src/lib/url";
import { allocatePseudonym } from "../src/lib/verification";
import type { DisclosureRole, VisitType } from "../src/generated/prisma/client";

const db = getDb();

async function reviewer(email: string, city: string, band: string, opts: { role?: DisclosureRole; approved?: number; card?: string } = {}) {
  const emailHash = lookupHash(email);
  const found = await db.user.findUnique({ where: { emailHash } });
  if (found?.reviewerIdEncrypted) return (await db.pseudonymLink.findFirstOrThrow({ where: { userId: found.id } })).publicReviewerId;
  return db.$transaction(async (tx) => {
    const verified = !!opts.card;
    const user = await tx.user.create({
      data: { emailHash, emailEncrypted: encrypt(email), emailVerifiedAt: new Date(), tier: verified ? 2 : 1, onboardingMarketCity: city, onboardingMarketState: "NY", onboardingBudgetBand: band, onboardingRole: opts.role ?? "consumer_buyer", attestationVersion: "seed", attestedAt: new Date() },
    });
    await tx.oAuthAccount.create({ data: { userId: user.id, provider: "google", providerAccountId: `seed-${user.id}` } });
    if (verified) {
      await tx.verification.create({ data: { userId: user.id, provider: "mock", providerRefId: `seed_${user.id}`, dedupeToken: dedupeTokenFor(`card:${opts.card}`), status: "verified", verifiedAt: new Date() } });
    }
    const p = await allocatePseudonym(tx, city, "NY", band);
    const approved = opts.approved ?? 0;
    const r = await tx.reviewer.create({
      data: {
        pseudonymDisplay: p.display, pseudonymSlug: p.slug, pseudonymRegion: p.region, marketCity: p.marketCity, marketState: p.marketState, budgetBand: p.budgetBand,
        sequenceNum: p.sequenceNum, disclosureRole: opts.role ?? "consumer_buyer", approvedReviewCount: approved, isGraduated: verified && approved >= 3,
        isVerified: verified, verifiedAt: verified ? new Date() : null,
      },
    });
    await tx.pseudonymLink.create({ data: { userId: user.id, publicReviewerId: r.id } });
    await tx.user.update({ where: { id: user.id }, data: { reviewerIdEncrypted: encrypt(r.id) } });
    return r.id;
  });
}

const addresses = new MockAddressNormalizer();

async function review(reviewerId: string, addr: { street: string; city: string; zip: string }, url: string, r: { visit: VisitType; price: number; asking?: number; tags: string[]; text: string; daysAgo: number }) {
  const a = await addresses.normalize({ street: addr.street, city: addr.city, state: "NY", postalCode: addr.zip });
  if (!a.ok) throw new Error(a.error);
  const link = normalizeListingUrl(url);
  if (!link.ok) throw new Error(link.error);
  const rv = await db.reviewer.findUniqueOrThrow({ where: { id: reviewerId } });
  const pid = await db.$transaction(async (tx) => {
    const n = a.address;
    const property =
      (await tx.property.findUnique({ where: { canonicalAddressKey: n.canonicalKey } })) ??
      (await tx.property.create({ data: { canonicalAddressKey: n.canonicalKey, streetAddress: n.streetAddress, unit: n.unit, city: n.city, county: n.county, state: n.state, postalCode: n.postalCode, slug: n.slug, citySlug: slugify(n.city) } }));
    await tx.propertyLink.upsert({
      where: { propertyId_normalizedUrl: { propertyId: property.id, normalizedUrl: link.url } },
      update: {},
      create: { propertyId: property.id, normalizedUrl: link.url, sourceDomain: link.sourceDomain, submittedByReviewerId: reviewerId },
    });
    if (await tx.review.findFirst({ where: { propertyId: property.id, reviewerId } })) return property.id;
    const when = new Date(Date.now() - r.daysAgo * 86_400_000);
    await tx.review.create({
      data: { propertyId: property.id, reviewerId, pseudonymAtSubmission: rv.pseudonymDisplay, visitType: r.visit, priceOpinionUsd: r.price, userReportedAskingPriceUsd: r.asking ?? null, askingPriceReportedOn: r.asking ? when : null, tags: r.tags, commentary: r.text, status: "published", autoScreenResult: "pass", publishedAt: when, createdAt: when },
    });
    await recomputePropertyStats(tx, property.id);
    return property.id;
  });
  await locateProperty(pid);
}

async function main() {
  // This reviewer's card is the one the test checkout's "card already used" button reuses
  const a = await reviewer("sample.a@example.com", "Massapequa", "$500K", { approved: 3, card: MOCK_DUPLICATE_CARD });
  const b = await reviewer("sample.b@example.com", "Massapequa", "$550K", { approved: 4, card: "seed-card-b" });
  const c = await reviewer("sample.c@example.com", "Seaford", "$500K", { approved: 1 });
  const d = await reviewer("sample.d@example.com", "Sea Cliff", "$750K", { role: "disclosed_agent", approved: 1 });

  const main1 = { street: "123 Main Street", city: "Massapequa", zip: "11758" };
  await review(a, main1, "https://www.zillow.com/homedetails/123-Main-St-Massapequa-NY-11758/000000_zpid/?utm_source=share", {
    visit: "in_person", price: 465000, asking: 499000, tags: ["Needs cosmetic updates", "Priced above recent comps"], daysAgo: 6,
    text: "Toured the open house Sunday. Kitchen cabinets are painted over older boxes and the upstairs bath needs a full gut. With renovated comps nearby around $520K, I would bid $465K.",
  });
  await review(b, main1, "https://www.redfin.com/NY/Massapequa/123-Main-St-11758/home/0000000", {
    visit: "online_only", price: 480000, tags: ["Strong layout", "Needs cosmetic updates"], daysAgo: 4,
    text: "Reviewed online only. The floor plan is a classic high ranch with a good flow from kitchen to deck, but the photos show original windows and an older boiler. I'd stretch to $480K, not more.",
  });
  await review(c, main1, "https://www.trulia.com/home/123-main-st-massapequa-ny-11758-00000000", {
    visit: "in_person", price: 455000, tags: ["Priced above recent comps", "Small lot"], daysAgo: 2,
    text: "Walked through on Saturday. Bedrooms are a decent size, but the yard is tiny for this block and the driveway only fits one car. Compared with the two sales on the next street I'd cap it at $455K.",
  });
  await review(d, { street: "48 Ocean Avenue", city: "Massapequa", zip: "11758" }, "https://www.realtor.com/realestateandhomes-detail/48-Ocean-Ave_Massapequa_NY_11758_M00000-00000", {
    visit: "online_only", price: 525000, asking: 580000, tags: ["Busy road / noise", "Priced above recent comps"], daysAgo: 3,
    text: "Reviewed online only. Given the corner lot on a four-lane road, $580K feels high to me; I would top out at $525K. The interior looks recently painted and the roof appears newer in the photos.",
  });
  await review(b, { street: "9 Clocks Blvd", city: "Seaford", zip: "11783" }, "https://www.homes.com/property/9-clocks-blvd-seaford-ny/0000000/", {
    visit: "in_person", price: 610000, tags: ["Good value for area", "Strong layout"], daysAgo: 1,
    text: "Open house on Sunday was busy. Updated kitchen with an island, three real bedrooms upstairs and a finished basement with good ceiling height. For this part of Seaford I think $610K is fair value.",
  });
  console.log("Seeded sample reviews. No admin accounts were created.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
