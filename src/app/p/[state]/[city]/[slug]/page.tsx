import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Breadcrumbs, JsonLd } from "@/components/JsonLd";
import { PriceDisclaimer } from "@/components/Disclaimer";
import { ReviewCard } from "@/components/ReviewCard";
import { addressLine, date, usd } from "@/lib/format";
import { getPropertyPage } from "@/lib/public-data";
import { flagAction } from "@/server/actions/flags";
import { currentUser } from "@/server/session";

type Params = { state: string; city: string; slug: string };

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const p = await params;
  const data = await getPropertyPage(p.state, p.city, p.slug);
  if (!data) return { title: "Home not found", robots: { index: false, follow: true } };
  const line = addressLine(data.address);
  const n = data.publishedReviewCount;
  return {
    title: `${line} — buyer reviews & price opinions`,
    description: n
      ? `${n} buyer review${n === 1 ? "" : "s"} of ${line}${data.aggregate ? `; median buyer price opinion ${usd(data.aggregate.medianPriceOpinionUsd)}` : ""}. Opinions, not appraisals.`
      : `Buyer reviews of ${line}. Opinions, not appraisals.`,
    alternates: { canonical: data.path },
    robots: data.indexable ? { index: true, follow: true } : { index: false, follow: true },
  };
}

export default async function PropertyPage({ params, searchParams }: { params: Promise<Params>; searchParams: Promise<{ notice?: string }> }) {
  const p = await params;
  const { notice } = await searchParams;
  const data = await getPropertyPage(p.state, p.city, p.slug);
  if (!data) notFound();
  const user = await currentUser();
  const canFlag = !!user && user.tier >= 2;
  const line = addressLine(data.address);
  const crumbs = [
    { name: "Home", path: "/" },
    { name: `${data.address.city}, ${data.address.state}`, path: `/markets/${data.address.state.toLowerCase()}/${data.citySlug}` },
    { name: data.address.street + (data.address.unit ? `, ${data.address.unit}` : ""), path: data.path },
  ];

  return (
    <div className="space-y-8">
      <JsonLd name={line} description={`Buyer reviews of ${line}`} path={data.path} crumbs={crumbs} />
      <Breadcrumbs crumbs={crumbs} />
      {notice && <p className="notice-ok">{notice}</p>}
      {data.marketStatus === "off_market" && (
        <p className="notice-warn"><strong>Off-Market / Historical Review.</strong> Buyers have reported this home is no longer for sale. Reviews are kept as a record.</p>
      )}

      <header>
        <h1 className="text-3xl font-bold sm:text-4xl">
          {data.address.street}
          {data.address.unit ? `, ${data.address.unit}` : ""}
        </h1>
        <p className="mt-1 text-lg text-ink-soft">
          {data.address.city}, {data.address.state} {data.address.postalCode}
        </p>
      </header>

      <PriceDisclaimer />

      <section className="grid gap-4 md:grid-cols-[1.4fr_1fr]">
        <div className="card p-5">
          <h2 className="mb-3 text-lg font-bold">Buyer signal</h2>
          {data.aggregate ? (
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              <div>
                <dt className="eyebrow">Median buyer price opinion</dt>
                <dd className="font-serif text-3xl">{usd(data.aggregate.medianPriceOpinionUsd)}</dd>
                <dd className="text-xs text-ink-faint">from {data.publishedReviewCount} buyers ({data.reviews.filter((r) => r.verified).length} verified)</dd>
              </div>
              <div>
                <dt className="eyebrow">How they saw it</dt>
                <dd className="text-sm">{data.aggregate.inPerson} toured in person</dd>
                <dd className="text-sm">{data.aggregate.onlineOnly} online only</dd>
              </div>
              <div>
                <dt className="eyebrow">Top tags</dt>
                {data.aggregate.topTags.map((t) => (
                  <dd key={t} className="text-sm">{t}</dd>
                ))}
              </div>
            </dl>
          ) : (
            <p className="text-sm text-ink-soft">
              A summary appears once 3 buyers have reviewed this home. {data.publishedReviewCount ? `So far: ${data.publishedReviewCount}.` : "No published reviews yet."}
            </p>
          )}
        </div>
        <div className="card p-5">
          <h2 className="mb-3 text-lg font-bold">Public listing links</h2>
          {data.links.length ? (
            <ul className="space-y-2 text-sm">
              {data.links.map((l) => (
                <li key={l.id} className="flex flex-wrap items-center justify-between gap-2">
                  {l.status === "active" ? (
                    <a href={l.normalizedUrl} target="_blank" rel="ugc nofollow noopener noreferrer" className="font-semibold text-brick hover:underline">
                      View on {l.sourceDomain} ↗
                    </a>
                  ) : (
                    <span className="text-ink-faint line-through">{l.sourceDomain}</span>
                  )}
                  {l.status === "inactive" ? (
                    <span className="pill">Reported dead</span>
                  ) : canFlag ? (
                    <form action={flagAction}>
                      <input type="hidden" name="propertyId" value={data.id} />
                      <input type="hidden" name="linkId" value={l.id} />
                      <input type="hidden" name="kind" value="dead_link" />
                      <input type="hidden" name="back" value={data.path} />
                      <button className="text-xs text-ink-faint hover:text-brick hover:underline">Link dead?</button>
                    </form>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-soft">No active links.</p>
          )}
          <p className="hint mt-3">Links go to third-party sites. We don't host listing photos, descriptions or specs.</p>
          {canFlag && data.marketStatus === "active" && (
            <form action={flagAction} className="mt-3">
              <input type="hidden" name="propertyId" value={data.id} />
              <input type="hidden" name="kind" value="sold" />
              <input type="hidden" name="back" value={data.path} />
              <button className="text-xs text-ink-faint hover:text-brick hover:underline">Report as sold / off market</button>
            </form>
          )}
        </div>
      </section>

      {data.ownerResponse && (
        <section className="card border-l-4 border-l-sage p-5">
          <p className="eyebrow mb-1">Owner/Agent Response · {data.ownerResponse.responderRole === "owner" ? "Owner" : "Listing agent"} · {date(data.ownerResponse.publishedAt)}</p>
          <p className="whitespace-pre-line text-[15px] leading-relaxed">{data.ownerResponse.body}</p>
          <p className="hint">Posted by someone who attested they are the owner or listing agent. Moderated; buyer reviews are not removed by responses.</p>
        </section>
      )}

      <section>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <h2 className="text-2xl font-bold">Buyer reviews ({data.publishedReviewCount})</h2>
          <a href={`/submit?property=${encodeURIComponent(data.path)}`} className="btn-secondary">Review this home</a>
        </div>
        <div className="space-y-4">
          {data.reviews.length ? data.reviews.map((r) => <ReviewCard key={r.id} review={r} />) : <p className="notice-info">No published reviews yet.</p>}
        </div>
      </section>

      <section className="text-sm text-ink-soft">
        Owner or listing agent? <a className="font-semibold text-brick hover:underline" href={`/dispute?property=${data.id}`}>Dispute a review or post a response</a>.
      </section>
    </div>
  );
}
