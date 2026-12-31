import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Breadcrumbs, JsonLd } from "@/components/JsonLd";
import { PriceDisclaimer } from "@/components/Disclaimer";
import { addressLine, usd } from "@/lib/format";
import { getCityHub } from "@/lib/public-data";

type Params = { state: string; city: string };

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const p = await params;
  const hub = await getCityHub(p.state, p.city);
  if (!hub) return { title: "Market not found", robots: { index: false, follow: true } };
  return {
    title: `${hub.city}, ${hub.state} homes for sale — buyer reviews`,
    description: `What buyers say about homes for sale in ${hub.city}, ${hub.state}: price opinions, tour notes and why they passed.`,
    alternates: { canonical: `/markets/${p.state.toLowerCase()}/${p.city}` },
    robots: hub.indexable ? { index: true, follow: true } : { index: false, follow: true },
  };
}

export default async function CityHub({ params }: { params: Promise<Params> }) {
  const p = await params;
  const hub = await getCityHub(p.state, p.city);
  if (!hub) notFound();
  const path = `/markets/${hub.state.toLowerCase()}/${hub.citySlug}`;
  const crumbs = [{ name: "Home", path: "/" }, { name: `${hub.city}, ${hub.state}`, path }];
  return (
    <div className="space-y-6">
      <JsonLd name={`${hub.city}, ${hub.state} buyer reviews`} description={`Verified buyer reviews in ${hub.city}`} path={path} crumbs={crumbs} />
      <Breadcrumbs crumbs={crumbs} />
      <h1 className="text-3xl font-bold">Homes reviewed by buyers in {hub.city}, {hub.state}</h1>
      {hub.budgetBands.length > 0 && (
        <section>
          <h2 className="mb-2 text-lg font-bold">Buyers by budget</h2>
          <ul className="flex flex-wrap gap-2">
            {hub.budgetBands.map((b) => (
              <li key={b.slug}><a className="pill hover:text-ink" href={`${path}/${b.slug}`}>{b.label} · {b.buyers} buyer{b.buyers === 1 ? "" : "s"}</a></li>
            ))}
          </ul>
        </section>
      )}
      <section>
        <h2 className="mb-2 text-lg font-bold">Reviewed homes</h2>
        {hub.properties.length ? (
          <ul className="divide-y divide-paper-line card">
            {hub.properties.map((pr) => (
              <li key={pr.path} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <a href={pr.path} className="font-semibold hover:underline">{addressLine(pr)}</a>
                <span className="text-sm text-ink-soft">
                  {pr.publishedReviewCount} review{pr.publishedReviewCount === 1 ? "" : "s"}
                  {pr.medianPriceOpinion ? ` · median opinion ${usd(pr.medianPriceOpinion)}` : ""}
                  {pr.marketStatus === "off_market" ? " · off market" : ""}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="notice-info">No reviewed homes here yet.</p>
        )}
      </section>
      <PriceDisclaimer compact />
    </div>
  );
}
