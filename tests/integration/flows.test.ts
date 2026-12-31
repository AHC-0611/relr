import http from "node:http";
import https from "node:https";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createReport, createOwnerResponse } from "@/lib/disputes";
import { changeMarket, deleteAccount } from "@/lib/account";
import { consumeMagicLink, requestMagicLink } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { mockProfile, signInWithProfile } from "@/lib/oauth";
import { saveOnboarding } from "@/lib/verification";
import { legalIdentityLookup } from "@/lib/legal";
import { approveReview, moderateOwnerResponse, rejectReview, resolveAppeal } from "@/lib/moderation-service";
import { getBuyerPage, getPropertyPage, getHomeData, sitemapUrls } from "@/lib/public-data";
import { appealReview, editReview, flagLinkOrSold, submitReview } from "@/lib/reviews";
import { GOOD_TEXT, LEGAL, STAFF, graduate, hasDb, resetDb, reviewInput, signUp } from "./helpers";

const d = hasDb ? describe : describe.skip;

d("integration (real Postgres)", () => {
  beforeEach(resetDb);
  afterEach(() => vi.restoreAllMocks());

  describe("Flow A — verification and pseudonyms", () => {
    it("social sign-in → market → pseudonym; $1 makes the reviewer Verified", async () => {
      const a = await signUp({ city: "Massapequa", band: "$500K" });
      expect(a.user.tier).toBe(1);
      expect(a.user.emailVerified).toBe(true);
      expect(a.pseudonym).toBe("Massapequa NY Buyer, $500K #1");
      const r = await getDb().reviewer.findUniqueOrThrow({ where: { id: a.user.reviewerId! } });
      expect(r.pseudonymDisplay).toBe("Massapequa NY Buyer, $500K #1");
      expect(r.pseudonymSlug).toBe("massapequa-ny-buyer-500k-1");
      const b = await signUp({ city: "Massapequa", band: "$500K", pay: "new" });
      expect(b.payOutcome).toBe("verified");
      expect(b.user.tier).toBe(2);
      const rb = await getDb().reviewer.findUniqueOrThrow({ where: { id: b.user.reviewerId! } });
      expect(rb).toMatchObject({ pseudonymDisplay: "Massapequa NY Buyer, $500K #2", isVerified: true });
    });

    it("accepts any U.S. town, not just the seeded list", async () => {
      const a = await signUp({ city: "  boise ", state: "ID", band: "$400K" });
      expect(a.pseudonym).toBe("Boise ID Buyer, $400K #1");
      const r = await submitReview({ userId: a.userId, reviewerId: a.user.reviewerId! }, reviewInput({ street: "12 Elm St", city: "Boise", state: "ID", postalCode: "83702", listingUrl: "https://www.zillow.com/homedetails/12-Elm-St-Boise-ID/1_zpid/" }));
      expect(r.propertyPath).toBe("/p/id/boise/12-elm-st");
    });

    it("the same social account signs back into the same RELR account", async () => {
      const a = await signUp({ email: "same@example.com" });
      const again = await signInWithProfile("google", mockProfile("google", "same@example.com"));
      expect(again.userId).toBe(a.userId);
      // A different provider with the same verified email links to the same account
      const fb = await signInWithProfile("facebook", mockProfile("facebook", "same@example.com"));
      expect(fb.userId).toBe(a.userId);
    });

    it("an X login with no email must confirm one before choosing a market", async () => {
      const x = await signInWithProfile("x", mockProfile("x", "noemail@example.com", false));
      expect(x.needsEmail).toBe(true);
      await expect(saveOnboarding(x.userId, { city: "Massapequa", state: "NY", budgetBand: "$500K", role: "consumer_buyer", attest: true })).rejects.toThrow(/Confirm your email/);
      const { devLink } = await requestMagicLink("noemail@example.com", "10.9.9.9");
      const token = new URL(devLink!).searchParams.get("token")!;
      const confirmed = await consumeMagicLink(token, x.userId);
      expect(confirmed.userId).toBe(x.userId);
      await saveOnboarding(x.userId, { city: "Massapequa", state: "NY", budgetBand: "$500K", role: "consumer_buyer", attest: true });
    });

    it("rolls small towns up to the county", async () => {
      const a = await signUp({ city: "Sea Cliff", band: "$750K" });
      const r = await getDb().reviewer.findUniqueOrThrow({ where: { id: a.user.reviewerId! } });
      expect(r.pseudonymDisplay).toBe("Nassau County NY Buyer, $750K #1");
    });

    it("FR-04: one card verifies one account", async () => {
      const first = await signUp({ pay: "duplicate" });
      expect(first.payOutcome).toBe("verified");
      const second = await signUp({ pay: "duplicate" });
      expect(second.payOutcome).toBe("duplicate");
      expect(second.user.tier).toBe(1);
      expect((await getDb().reviewer.findUniqueOrThrow({ where: { id: second.user.reviewerId! } })).isVerified).toBe(false);
    });

    it("never reuses #{n} even after a market change", async () => {
      const a = await signUp({ city: "Massapequa", band: "$500K" });
      await getDb().reviewer.update({ where: { id: a.user.reviewerId! }, data: { createdAt: new Date(Date.now() - 100 * 86_400_000) } });
      const handle = await changeMarket(a.user.reviewerId!, "Seaford", "NY", "$600K");
      expect(handle).toBe("Seaford NY Buyer, $600K #1");
      const b = await signUp({ city: "Massapequa", band: "$500K" });
      expect((await getDb().reviewer.findUniqueOrThrow({ where: { id: b.user.reviewerId! } })).pseudonymDisplay).toBe("Massapequa NY Buyer, $500K #2");
      await expect(changeMarket(a.user.reviewerId!, "Merrick", "NY", "$600K")).rejects.toThrow(/once every 90 days/);
    });
  });

  describe("Flow B — submission", () => {
    it("FR-01: submitting a URL makes zero outbound HTTP requests", async () => {
      const a = await signUp();
      const fetchSpy = vi.spyOn(globalThis, "fetch");
      const httpSpy = vi.spyOn(http, "request");
      const httpsSpy = vi.spyOn(https, "request");
      const httpGet = vi.spyOn(http, "get");
      const httpsGet = vi.spyOn(https, "get");
      await submitReview({ userId: a.userId, reviewerId: a.user.reviewerId! }, reviewInput());
      for (const s of [fetchSpy, httpSpy, httpsSpy, httpGet, httpsGet]) expect(s).not.toHaveBeenCalled();
    });

    it("FR-03: two portal URLs for the same address merge onto one property page", async () => {
      const a = await signUp();
      const b = await signUp();
      const r1 = await submitReview({ userId: a.userId, reviewerId: a.user.reviewerId! }, reviewInput());
      const r2 = await submitReview(
        { userId: b.userId, reviewerId: b.user.reviewerId! },
        reviewInput({ listingUrl: "https://www.redfin.com/NY/Massapequa/123-Main-St-11758/home/1?utm_source=share", street: "123 main st." }),
      );
      expect(r2.propertyId).toBe(r1.propertyId);
      expect(r2.mergedOntoExisting).toBe(true);
      const links = await getDb().propertyLink.findMany({ where: { propertyId: r1.propertyId } });
      expect(links.map((l) => l.sourceDomain).sort()).toEqual(["redfin.com", "zillow.com"]);
      expect(links.find((l) => l.sourceDomain === "redfin.com")!.normalizedUrl).not.toContain("utm_");
      expect(await getDb().property.count()).toBe(1);
    });

    it("reads the address from the link when none is typed, and pins the home on the map", async () => {
      const a = await signUp({ pay: "new" });
      await graduate(a.user.reviewerId!);
      const fetchSpy = vi.spyOn(globalThis, "fetch");
      const r = await submitReview(
        { userId: a.userId, reviewerId: a.user.reviewerId! },
        reviewInput({ listingUrl: "https://www.zillow.com/homedetails/77-Bay-Dr-Massapequa-NY-11758/5_zpid/", street: "", city: "", state: "", postalCode: "" }),
      );
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(r.propertyPath).toBe("/p/ny/massapequa/77-bay-dr");
      const p = await getDb().property.findUniqueOrThrow({ where: { id: r.propertyId } });
      expect(p.latitude).not.toBeNull();
      const home = await getHomeData();
      expect(home.map.map((m) => m.address)).toContain("77 Bay Dr, Massapequa, NY");
    });

    it("a link with no ZIP lands on the same page as one with a ZIP", async () => {
      const a = await signUp();
      const b = await signUp();
      const r1 = await submitReview({ userId: a.userId, reviewerId: a.user.reviewerId! }, reviewInput({ listingUrl: "https://www.zillow.com/homedetails/9-Clocks-Blvd-Seaford-NY-11783/1_zpid/", street: "", city: "", state: "" }));
      const r2 = await submitReview({ userId: b.userId, reviewerId: b.user.reviewerId! }, reviewInput({ listingUrl: "https://www.homes.com/property/9-clocks-blvd-seaford-ny/abc123/", street: "", city: "", state: "", postalCode: "" }));
      expect(r2.propertyId).toBe(r1.propertyId);
    });

    it("asks for the address when the link doesn't contain one", async () => {
      const a = await signUp();
      await expect(submitReview({ userId: a.userId, reviewerId: a.user.reviewerId! }, reviewInput({ listingUrl: "https://www.compass.com/listing/abc/", street: "", city: "", state: "" }))).rejects.toMatchObject({ code: "need_address" });
    });

    it("rejects the same link pointing at a different address", async () => {
      const a = await signUp();
      await submitReview({ userId: a.userId, reviewerId: a.user.reviewerId! }, reviewInput());
      const b = await signUp();
      await expect(submitReview({ userId: b.userId, reviewerId: b.user.reviewerId! }, reviewInput({ street: "125 Main St" }))).rejects.toThrow(/different address/);
    });

    it("FR-05: field validation and one active review per property", async () => {
      const a = await signUp();
      const ctx = { userId: a.userId, reviewerId: a.user.reviewerId! };
      await expect(submitReview(ctx, reviewInput({ priceOpinionUsd: 5000 }))).rejects.toMatchObject({ fieldErrors: { priceOpinionUsd: expect.any(String) } });
      await expect(submitReview(ctx, reviewInput({ tags: [] }))).rejects.toMatchObject({ fieldErrors: { tags: expect.any(String) } });
      await expect(submitReview(ctx, reviewInput({ tags: ["Nice people"] }))).rejects.toMatchObject({ fieldErrors: { tags: expect.any(String) } });
      await expect(submitReview(ctx, reviewInput({ tags: ["Small lot", "Strong layout", "Busy road / noise", "Good value for area", "Major renovation needed"] }))).rejects.toThrow();
      await expect(submitReview(ctx, reviewInput({ commentary: "Too short." }))).rejects.toThrow();
      await expect(submitReview(ctx, reviewInput({ conflictAttested: false }))).rejects.toThrow(/conflict/);
      await expect(submitReview(ctx, reviewInput({ listingUrl: "http://zillow.com/x" }))).rejects.toThrow(/https/);
      await submitReview(ctx, reviewInput());
      await expect(submitReview(ctx, reviewInput({ listingUrl: "https://www.redfin.com/x/1" }))).rejects.toThrow(/already have a review/);
    });

    it("disclosed agents must attest it isn't their own/competing listing", async () => {
      const a = await signUp({ role: "disclosed_agent" });
      const ctx = { userId: a.userId, reviewerId: a.user.reviewerId! };
      await expect(submitReview(ctx, reviewInput())).rejects.toThrow(/competing/);
      const r = await submitReview(ctx, reviewInput({ competitorAttested: true }));
      expect(r.status).toBe("pending_moderation");
    });

    it("unverified reviews are always moderated and show as Unverified", async () => {
      const a = await signUp();
      await getDb().reviewer.update({ where: { id: a.user.reviewerId! }, data: { approvedReviewCount: 5, isGraduated: true } });
      const r = await submitReview({ userId: a.userId, reviewerId: a.user.reviewerId! }, reviewInput());
      expect(r.status).toBe("pending_moderation");
      expect((await getDb().review.findUniqueOrThrow({ where: { id: r.reviewId } })).holdReasons).toContain("unverified");
      await approveReview(STAFF, r.reviewId);
      expect((await getPropertyPage("ny", "massapequa", "123-main-st"))!.reviews[0].verified).toBe(false);
    });

    it("unverified accounts are capped at 2 reviews a day", async () => {
      const a = await signUp();
      const ctx = { userId: a.userId, reviewerId: a.user.reviewerId! };
      for (let i = 0; i < 2; i++) await submitReview(ctx, reviewInput({ street: `${20 + i} Oak St`, listingUrl: `https://www.zillow.com/u/${i}` }));
      await expect(submitReview(ctx, reviewInput({ street: "29 Oak St", listingUrl: "https://www.zillow.com/u/9" }))).rejects.toThrow(/2 reviews a day.*verified/);
    });

    it("FR-08: verified reviewers are held for 3; graduation then auto-publishes", async () => {
      const a = await signUp({ pay: "new" });
      const ctx = { userId: a.userId, reviewerId: a.user.reviewerId! };
      const streets = ["1 Elm St", "2 Elm St", "3 Elm St", "4 Elm St"];
      const ids: string[] = [];
      for (const [i, s] of streets.slice(0, 3).entries()) {
        const r = await submitReview(ctx, reviewInput({ street: s, listingUrl: `https://www.zillow.com/h/${i}` }));
        expect(r.status).toBe("pending_moderation");
        ids.push(r.reviewId);
      }
      for (const id of ids) await approveReview(STAFF, id);
      const rv = await getDb().reviewer.findUniqueOrThrow({ where: { id: ctx.reviewerId } });
      expect(rv).toMatchObject({ approvedReviewCount: 3, isGraduated: true });
      const fourth = await submitReview(ctx, reviewInput({ street: streets[3], listingUrl: "https://www.zillow.com/h/3" }));
      expect(fourth.status).toBe("published");
      const events = await getDb().moderationEvent.count({ where: { action: "approve" } });
      expect(events).toBe(3);
    });

    it("FR-12: caps reviews at 5 per day", async () => {
      const a = await signUp();
      await graduate(a.user.reviewerId!);
      const ctx = { userId: a.userId, reviewerId: a.user.reviewerId! };
      for (let i = 0; i < 5; i++) await submitReview(ctx, reviewInput({ street: `${10 + i} Oak St`, listingUrl: `https://www.zillow.com/o/${i}` }));
      await expect(submitReview(ctx, reviewInput({ street: "99 Oak St", listingUrl: "https://www.zillow.com/o/99" }))).rejects.toThrow(/5 reviews a day/);
    });

    it("FR-12: 5 reviews on one property within 24h triggers a brigading hold", async () => {
      const users = [];
      for (let i = 0; i < 6; i++) users.push(await signUp());
      for (const u of users) await graduate(u.user.reviewerId!);
      const statuses = [];
      for (const [i, u] of users.entries()) {
        const r = await submitReview({ userId: u.userId, reviewerId: u.user.reviewerId! }, reviewInput({ listingUrl: `https://www.zillow.com/b/${i}` }));
        statuses.push(r.status);
      }
      expect(statuses.slice(0, 4)).toEqual(["published", "published", "published", "published"]);
      expect(statuses.slice(4)).toEqual(["pending_moderation", "pending_moderation"]);
      const p = await getDb().property.findFirstOrThrow();
      expect(p.brigadingHold).toBe(true);
      const held = await getDb().review.findFirstOrThrow({ where: { status: "pending_moderation" } });
      expect(held.holdReasons).toContain("brigading_alert");
    });

    it("FR-07: policy violations are saved as rejected with a strike; low-effort issues are returned to fix", async () => {
      const a = await signUp();
      const ctx = { userId: a.userId, reviewerId: a.user.reviewerId! };
      await expect(submitReview(ctx, reviewInput({ commentary: "THIS HOUSE IS WAY OVERPRICED AND THE KITCHEN IS TERRIBLE AND NOBODY SHOULD PAY THIS MUCH FOR IT" }))).rejects.toMatchObject({ code: "screen_fixable" });
      expect(await getDb().review.count()).toBe(0);
      const r = await submitReview(ctx, reviewInput({ commentary: "Nice house if you want to live next to immigrants moving onto the block, otherwise the price is about right at $500K." }));
      expect(r.status).toBe("rejected");
      expect(r.reasons).toContain("fair_housing");
      expect(await getDb().reviewerStrike.count({ where: { reviewerId: ctx.reviewerId } })).toBe(1);
    });

    it("flagged defect accusations wait for a human", async () => {
      const a = await signUp();
      await graduate(a.user.reviewerId!);
      const r = await submitReview(
        { userId: a.userId, reviewerId: a.user.reviewerId! },
        reviewInput({ commentary: "The seller is deliberately hiding black mold behind basement drywall and the agent forged the disclosure. Avoid at $499K." }),
      );
      expect(r.status).toBe("pending_moderation");
      const row = await getDb().review.findUniqueOrThrow({ where: { id: r.reviewId } });
      expect(row.holdReasons).toContain("flagged");
      expect(row.autoScreenReasons).toContain("defect_accusation");
    });

    it("asking-price flag off: field is ignored and never shown", async () => {
      process.env.ALLOW_USER_REPORTED_ASKING_PRICE = "false";
      try {
        const a = await signUp();
        await graduate(a.user.reviewerId!);
        const r = await submitReview({ userId: a.userId, reviewerId: a.user.reviewerId! }, reviewInput({ askingPriceUsd: 499000 }));
        const row = await getDb().review.findUniqueOrThrow({ where: { id: r.reviewId } });
        expect(row.userReportedAskingPriceUsd).toBeNull();
      } finally {
        process.env.ALLOW_USER_REPORTED_ASKING_PRICE = "true";
      }
    });

    it("edits re-enter moderation and are limited to once per 30 days", async () => {
      const a = await signUp();
      await graduate(a.user.reviewerId!);
      const ctx = { userId: a.userId, reviewerId: a.user.reviewerId! };
      const r = await submitReview(ctx, reviewInput());
      expect(r.status).toBe("published");
      await editReview(ctx, r.reviewId, { visitType: "in_person", priceOpinionUsd: 470000, tags: ["Strong layout"], commentary: GOOD_TEXT + " Updated after a second visit.", conflictAttested: true });
      const row = await getDb().review.findUniqueOrThrow({ where: { id: r.reviewId } });
      expect(row.status).toBe("pending_moderation");
      expect((await getDb().property.findFirstOrThrow()).publishedReviewCount).toBe(0);
      await expect(editReview(ctx, r.reviewId, { visitType: "in_person", priceOpinionUsd: 471000, tags: ["Strong layout"], commentary: GOOD_TEXT, conflictAttested: true })).rejects.toThrow(/once every 30 days/);
    });
  });

  describe("public pages and data isolation", () => {
    it("FR-09: aggregate median only appears at >= 3 published reviews", async () => {
      const users = [];
      for (let i = 0; i < 3; i++) users.push(await signUp());
      const prices = [450000, 480000, 465000];
      for (const [i, u] of users.entries()) {
        await graduate(u.user.reviewerId!);
        await submitReview({ userId: u.userId, reviewerId: u.user.reviewerId! }, reviewInput({ priceOpinionUsd: prices[i], listingUrl: `https://www.zillow.com/a/${i}`, visitType: i === 1 ? "online_only" : "in_person" }));
        const page = await getPropertyPage("ny", "massapequa", "123-main-st");
        if (i < 2) expect(page!.aggregate).toBeNull();
        else expect(page!.aggregate).toMatchObject({ medianPriceOpinionUsd: 465000, inPerson: 2, onlineOnly: 1 });
      }
    });

    it("no PII or verification tokens in any public payload", async () => {
      const a = await signUp({ email: "very-private-person@example.com", pay: "new" });
      await graduate(a.user.reviewerId!);
      const r = await submitReview({ userId: a.userId, reviewerId: a.user.reviewerId! }, reviewInput());
      await createOwnerResponse({ id: a.userId, tier: 1 }, r.propertyId, "owner", "The roof was replaced in 2024 and permits are on file with the town.", true).then((x) => moderateOwnerResponse(STAFF, x.id, true));
      const reviewer = await getDb().reviewer.findUniqueOrThrow({ where: { id: a.user.reviewerId! } });
      const payloads = JSON.stringify([
        await getPropertyPage("ny", "massapequa", "123-main-st"),
        await getBuyerPage(reviewer.pseudonymSlug),
        await getHomeData(),
        await sitemapUrls("properties", 1),
        await sitemapUrls("buyers", 1),
      ]);
      const user = await getDb().user.findUniqueOrThrow({ where: { id: a.userId }, include: { verifications: true } });
      expect(payloads).not.toContain("very-private-person");
      expect(payloads).not.toMatch(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i);
      expect(payloads).not.toMatch(/\+1\d{10}/);
      expect(payloads).not.toContain(a.userId);
      expect(payloads).not.toContain(user.verifications[0].dedupeToken!);
      expect(payloads).not.toContain(user.verifications[0].providerRefId);
      expect(payloads).not.toContain(user.emailHash!);
      expect(payloads).toContain("Massapequa NY Buyer, $500K #1");
    });

    it("0-review pages are not indexable and stay out of sitemaps", async () => {
      const a = await signUp();
      const r = await submitReview({ userId: a.userId, reviewerId: a.user.reviewerId! }, reviewInput());
      expect(r.status).toBe("pending_moderation");
      const page = await getPropertyPage("ny", "massapequa", "123-main-st");
      expect(page!.indexable).toBe(false);
      expect(await sitemapUrls("properties", 1)).toEqual([]);
      await approveReview(STAFF, r.reviewId);
      expect((await getPropertyPage("ny", "massapequa", "123-main-st"))!.indexable).toBe(true);
      expect((await sitemapUrls("properties", 1)).map((u) => u.loc)).toEqual(["/p/ny/massapequa/123-main-st"]);
    });
  });

  describe("enforcement, disputes and legal access", () => {
    it("§12.2 strikes: warning → cooldown → ban, enforced on the identity", async () => {
      const a = await signUp({ pay: "duplicate" });
      const ctx = { userId: a.userId, reviewerId: a.user.reviewerId! };
      const ids = [];
      for (let i = 0; i < 3; i++) ids.push((await submitReview(ctx, reviewInput({ street: `${i + 1} Birch St`, listingUrl: `https://www.zillow.com/s/${i}` }))).reviewId);
      expect((await rejectReview(STAFF, ids[0], "harassment")).enforcement).toBe("warning");
      expect((await rejectReview(STAFF, ids[1], "spam")).enforcement).toBe("cooldown");
      const rv = await getDb().reviewer.findUniqueOrThrow({ where: { id: ctx.reviewerId } });
      expect(rv.status).toBe("cooldown");
      await expect(submitReview(ctx, reviewInput({ street: "9 Birch St", listingUrl: "https://www.zillow.com/s/9" }))).rejects.toMatchObject({ code: "cooldown" });
      expect((await rejectReview(STAFF, ids[2], "harassment")).enforcement).toBe("banned");
      const u = await getDb().user.findUniqueOrThrow({ where: { id: a.userId } });
      expect(u.accountStatus).toBe("banned");
      expect(await getDb().bannedIdentity.count()).toBe(1);
      // Same person tries again with a new account and the same card
      const again = await signUp({ pay: "duplicate" });
      expect(again.payOutcome).toBe("banned");
    });

    it("appeals: one per rejected review; granting publishes and removes the strike", async () => {
      const a = await signUp();
      const ctx = { userId: a.userId, reviewerId: a.user.reviewerId! };
      const r = await submitReview(ctx, reviewInput());
      await rejectReview(STAFF, r.reviewId, "harassment");
      await appealReview(ctx, r.reviewId, "I only described the condition of the house; please take another look.");
      await expect(appealReview(ctx, r.reviewId, "Second appeal for the same review should fail here.")).rejects.toThrow(/already appealed/);
      const appeal = await getDb().appeal.findFirstOrThrow();
      await resolveAppeal(STAFF, appeal.id, true);
      expect((await getDb().review.findUniqueOrThrow({ where: { id: r.reviewId } })).status).toBe("published");
      expect(await getDb().reviewerStrike.count()).toBe(0);
    });

    it("FR-10: reports get priority; owner responses are moderated, one shown per property", async () => {
      const a = await signUp();
      await graduate(a.user.reviewerId!);
      const r = await submitReview({ userId: a.userId, reviewerId: a.user.reviewerId! }, reviewInput());
      const rep = await createReport({ targetType: "review", targetId: r.reviewId, reporterType: "owner_agent", reasonCode: "defamation", details: "This statement is false.", disputedStatement: "bath needs a full gut" }, "1.2.3.4");
      expect(rep.priority).toBe("legal");
      await expect(createReport({ targetType: "review", targetId: r.reviewId, reporterType: "visitor", reasonCode: "defamation", details: "This is false." }, "1.2.3.4")).rejects.toThrow(/exact statement/);
      const owner = await signUp();
      await expect(createOwnerResponse({ id: owner.userId, tier: 0 }, r.propertyId, "owner", "We replaced the roof last year.", true)).rejects.toThrow(/Verify/);
      await expect(createOwnerResponse({ id: owner.userId, tier: 1 }, r.propertyId, "owner", "Call me at 516-555-0100 for details about the house.", true)).rejects.toThrow();
      const resp1 = await createOwnerResponse({ id: owner.userId, tier: 1 }, r.propertyId, "owner", "The upstairs bath was renovated in 2023; photos are on the listing.", true);
      const resp2 = await createOwnerResponse({ id: owner.userId, tier: 1 }, r.propertyId, "listing_agent", "Updated: inspection report available to buyers on request.", true);
      await moderateOwnerResponse(STAFF, resp1.id, true);
      await moderateOwnerResponse(STAFF, resp2.id, true);
      const page = await getPropertyPage("ny", "massapequa", "123-main-st");
      expect(page!.ownerResponse!.body).toContain("inspection report");
      expect(await getDb().ownerResponse.count({ where: { status: "published" } })).toBe(1);
      expect(page!.reviews).toHaveLength(1); // responses never remove compliant reviews
    });

    it("FR-11: two verified flags mark a link inactive / property off market; reviews stay", async () => {
      const users = [await signUp(), await signUp(), await signUp()];
      await graduate(users[0].user.reviewerId!);
      const r = await submitReview({ userId: users[0].userId, reviewerId: users[0].user.reviewerId! }, reviewInput());
      const link = await getDb().propertyLink.findFirstOrThrow();
      await flagLinkOrSold(users[1].user.reviewerId!, r.propertyId, "dead_link", link.id);
      expect((await flagLinkOrSold(users[1].user.reviewerId!, r.propertyId, "dead_link", link.id)).already).toBe(true);
      expect((await getDb().propertyLink.findUniqueOrThrow({ where: { id: link.id } })).status).toBe("active");
      await flagLinkOrSold(users[2].user.reviewerId!, r.propertyId, "dead_link", link.id);
      expect((await getDb().propertyLink.findUniqueOrThrow({ where: { id: link.id } })).status).toBe("inactive");
      await flagLinkOrSold(users[1].user.reviewerId!, r.propertyId, "sold");
      await flagLinkOrSold(users[2].user.reviewerId!, r.propertyId, "sold");
      const page = await getPropertyPage("ny", "massapequa", "123-main-st");
      expect(page!.marketStatus).toBe("off_market");
      expect(page!.reviews).toHaveLength(1);
    });

    it("§11.2: legal lookup requires legal_admin and logs before reading", async () => {
      const a = await signUp({ email: "subject@example.com" });
      const reviewer = await getDb().reviewer.findUniqueOrThrow({ where: { id: a.user.reviewerId! } });
      await expect(legalIdentityLookup(STAFF, reviewer.pseudonymDisplay, "subpoena", "CASE-1")).rejects.toThrow(/legal admins/);
      await expect(legalIdentityLookup(LEGAL, reviewer.pseudonymDisplay, "subpoena", "")).rejects.toThrow(/ticket/);
      expect(await getDb().legalAccessLog.count()).toBe(0);
      const res = await legalIdentityLookup(LEGAL, reviewer.pseudonymDisplay, "subpoena", "CASE-1");
      expect(res).toMatchObject({ found: true, email: "subject@example.com" });
      const log = await getDb().legalAccessLog.findFirstOrThrow();
      expect(log).toMatchObject({ targetPublicReviewerId: reviewer.id, reasonCode: "subpoena", ticketRef: "CASE-1" });
    });

    it("audit tables are append-only", async () => {
      const a = await signUp();
      const r = await submitReview({ userId: a.userId, reviewerId: a.user.reviewerId! }, reviewInput());
      await approveReview(STAFF, r.reviewId);
      const ev = await getDb().moderationEvent.findFirstOrThrow();
      await expect(getDb().moderationEvent.update({ where: { id: ev.id }, data: { notes: "tampered" } })).rejects.toThrow();
      await expect(getDb().moderationEvent.delete({ where: { id: ev.id } })).rejects.toThrow();
      const audit = await getDb().submissionAudit.findFirstOrThrow();
      expect(audit.ipHash === null || audit.ipHash.length === 64).toBe(true);
      await expect(getDb().submissionAudit.delete({ where: { id: audit.id } })).rejects.toThrow();
    });

    it("FR-14: account deletion redacts contact fields and retracts reviews", async () => {
      const a = await signUp({ pay: "new" });
      await graduate(a.user.reviewerId!);
      await submitReview({ userId: a.userId, reviewerId: a.user.reviewerId! }, reviewInput());
      await deleteAccount(a.userId, a.user.reviewerId);
      const u = await getDb().user.findUniqueOrThrow({ where: { id: a.userId }, include: { verifications: true } });
      expect(u).toMatchObject({ emailEncrypted: null, emailHash: null, accountStatus: "deleted" });
      expect(u.verifications[0].dedupeToken).toBeTruthy(); // card code kept for fraud/ban enforcement
      expect(await getDb().oAuthAccount.count({ where: { userId: a.userId } })).toBe(0);
      expect(await getDb().session.count({ where: { userId: a.userId } })).toBe(0);
      expect((await getPropertyPage("ny", "massapequa", "123-main-st"))!.reviews).toHaveLength(0);
    });
  });
});
