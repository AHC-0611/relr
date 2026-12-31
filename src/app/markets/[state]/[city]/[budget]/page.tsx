import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Breadcrumbs, JsonLd } from "@/components/JsonLd";
import { PriceDisclaimer } from "@/components/Disclaimer";
import { addressLine, usd } from "@/lib/format";
import { getBudgetHub } from "@/lib/public-data";

type Params = { state: string; city: string; budget: string };

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const p = await params;
  const hub = await getBudgetHub(p.state, p.city, p.budget);
  if (!hub) return { title: "Market not found", robots: { index: false, follow: true } };
  return {
    title: `${hub.city}, ${hub.state} buyers around ${hub.band.label}`,
    description: `Verified buyers shopping around ${hub.band.label} in ${hub.city}, ${hub.state}, and the homes they reviewed.`,
    alternates: { canonical: `/markets/${p.state.toLowerCase()}/${p.city}/${hub.band.slug}` },
    robots: hub.indexable ? { index: true, follow: true } : { index: false, follow: true },
  };
}

export default async function BudgetHub({ params }: { params: Promise<Params> }) {
  const p = await params;
  const hub = await getBudgetHub(p.state, p.city, p.budget);
  if (!hub) notFound();
  const cityPath = `/markets/${hub.state.toLowerCase()}/${hub.citySlug}`;
  const path = `${cityPath}/${hub.band.slug}`;
  const crumbs = [{ name: "Home", path: "/" }, { name: `${hub.city}, ${hub.state}`, path: cityPath }, { name: hub.band.label, path }];
  return (
    <div className="space-y-6">
      <JsonLd name={`${hub.city} buyers around ${hub.band.label}`} description={`Verified buyers around ${hub.band.label}`} path={path} crumbs={crumbs} />
      <Breadcrumbs crumbs={crumbs} />
      <h1 className="text-3xl font-bold">{hub.city}, {hub.state} buyers around {hub.band.label}</h1>
      <section>
        <h2 className="mb-2 text-lg font-bold">Buyers</h2>
        {hub.buyers.length ? (
          <ul className="flex flex-wrap gap-2">
            {hub.buyers.map((b) => (
              <li key={b.slug}><a href={`/b/${b.slug}`} className="pill hover:text-ink">{b.pseudonym}{b.verified ? " ✓" : ""}{b.badge ? ` · ${b.badge}` : ""}</a></li>
            ))}
          </ul>
        ) : (
          <p className="notice-info">No buyers with published reviews in this band yet.</p>
        )}
      </section>
      <section>
        <h2 className="mb-2 text-lg font-bold">Homes they reviewed</h2>
        <ul className="divide-y divide-paper-line card">
          {hub.properties.map((pr) => (
            <li key={pr.path} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <a href={pr.path} className="font-semibold hover:underline">{addressLine(pr)}</a>
              <span className="text-sm text-ink-soft">{pr.publishedReviewCount} review{pr.publishedReviewCount === 1 ? "" : "s"}{pr.medianPriceOpinion ? ` · median ${usd(pr.medianPriceOpinion)}` : ""}</span>
            </li>
          ))}
        </ul>
      </section>
      <PriceDisclaimer compact />
    </div>
  );
}
