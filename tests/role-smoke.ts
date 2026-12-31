/**
 * Runs the main flows with the production DB roles from prisma/sql/roles.sql:
 *   DATABASE_URL=app_rw, DATABASE_URL_PUBLIC_READ=app_public_ro, DATABASE_URL_LEGAL=app_legal
 * Usage: npx tsx tests/role-smoke.ts   (after applying roles.sql to the target DB)
 */
import "./setup";
import { getPublicDb } from "@/lib/db";
import { legalIdentityLookup } from "@/lib/legal";
import { approveReview, rejectReview } from "@/lib/moderation-service";
import { getPropertyPage } from "@/lib/public-data";
import { submitReview } from "@/lib/reviews";
import { LEGAL, STAFF, reviewInput, signUp } from "./integration/helpers";

const tag = Date.now().toString().slice(-6);
const a = await signUp({ email: `role-smoke-${tag}@example.com`, pay: "new" });
if (!a.user.reviewerId) throw new Error("signup failed");
const r = await submitReview({ userId: a.userId, reviewerId: a.user.reviewerId!, ip: "1.2.3.4", userAgent: "smoke" }, reviewInput({ street: `${tag} Smoke St`, listingUrl: `https://www.zillow.com/smoke/${tag}` }));
await approveReview(STAFF, r.reviewId);
const page = await getPropertyPage("ny", "massapequa", `${tag}-smoke-st`);
if (page?.reviews.length !== 1) throw new Error("public page did not render the review");
const found = await legalIdentityLookup(LEGAL, page.reviews[0].pseudonym, "court_order", `SMOKE-${tag}`);
if (!found.found || !found.email.startsWith("role-smoke")) throw new Error("legal lookup failed");
let blocked = false;
try {
  await getPublicDb().user.count();
} catch {
  blocked = true;
}
if (!blocked) throw new Error("public-read role could read private_identity.users!");
// Ban path through the SECURITY DEFINER function
const b = await signUp({ email: `role-ban-${tag}@example.com`, pay: "new" });
const r2 = await submitReview({ userId: b.userId, reviewerId: b.user.reviewerId! }, reviewInput({ street: `${tag} Ban St`, listingUrl: `https://www.zillow.com/ban/${tag}` }));
const res = await rejectReview(STAFF, r2.reviewId, "pii_doxxing");
if (res.enforcement !== "banned") throw new Error("ban via SECURITY DEFINER failed");
console.log("ROLE SMOKE OK: social sign-in, $1 verify, submit, approve, public read, legal lookup, ban; public role blocked from private_identity");
process.exit(0);
