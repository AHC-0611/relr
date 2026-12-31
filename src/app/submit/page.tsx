import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { config } from "@/lib/config";
import { getDb } from "@/lib/db";
import { marketPlaces, US_STATES } from "@/lib/places";
import { REVIEW_TAGS } from "@/lib/reviews";
import { devScreenerOverride, requireReviewer } from "@/server/session";
import { ReviewForm } from "./ReviewForm";

export const metadata: Metadata = { title: "Review a listing", robots: { index: false, follow: false } };

export default async function Submit({ searchParams }: { searchParams: Promise<{ url?: string; property?: string; edit?: string }> }) {
  const u = await requireReviewer();
  const sp = await searchParams;
  const db = getDb();
  const reviewer = await db.reviewer.findUniqueOrThrow({ where: { id: u.reviewerId } });
  const places = marketPlaces();
  const states = US_STATES;
  const override = await devScreenerOverride();

  let defaults: Record<string, unknown> = { listingUrl: sp.url, state: reviewer.marketState, city: reviewer.marketCity };
  let mode: "create" | "edit" = "create";
  let reviewId: string | undefined;
  let heading = "Review a listing";

  if (sp.edit) {
    const r = await db.review.findUnique({ where: { id: sp.edit }, include: { property: true } });
    if (!r || r.reviewerId !== u.reviewerId) notFound();
    mode = "edit";
    reviewId = r.id;
    heading = `Edit your review of ${r.property.streetAddress}`;
    defaults = { visitType: r.visitType, priceOpinionUsd: r.priceOpinionUsd, askingPriceUsd: r.userReportedAskingPriceUsd, tags: r.tags, commentary: r.commentary };
  } else if (sp.property) {
    const m = sp.property.match(/^\/p\/([a-z]{2})\/([^/]+)\/([^/?#]+)$/);
    const prop = m ? await db.property.findFirst({ where: { state: m[1].toUpperCase(), citySlug: m[2], slug: m[3] }, include: { links: { where: { status: "active" }, take: 1 } } }) : null;
    if (prop) {
      heading = `Review ${prop.streetAddress}`;
      defaults = { listingUrl: prop.links[0]?.normalizedUrl, street: prop.streetAddress, unit: prop.unit ?? undefined, city: prop.city, state: prop.state, postalCode: prop.postalCode };
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <p className="eyebrow mb-1">Posting as {reviewer.pseudonymDisplay}</p>
      <h1 className="mb-6 text-3xl font-bold">{heading}</h1>
      {override !== "none" && <p className="notice-warn mb-4">Dev toggle active: screener forced to “{override}”. Change it at /admin/dev.</p>}
      <ReviewForm
        mode={mode}
        reviewId={reviewId}
        tags={[...REVIEW_TAGS]}
        allowAskingPrice={config.allowUserReportedAskingPrice}
        disclosed={reviewer.disclosureRole !== "consumer_buyer"}
        states={states}
        cities={places.map((p) => p.city)}
        defaults={defaults}
      />
    </div>
  );
}
