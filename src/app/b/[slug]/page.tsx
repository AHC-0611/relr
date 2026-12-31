import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { Breadcrumbs, JsonLd } from "@/components/JsonLd";
import { PriceDisclaimer } from "@/components/Disclaimer";
import { ReviewCard } from "@/components/ReviewCard";
import { addressLine, date } from "@/lib/format";
import { getBuyerPage, resolveBuyerSlug } from "@/lib/public-data";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const b = await getBuyerPage(slug);
  if (!b) return { title: "Buyer not found", robots: { index: false, follow: true } };
  return {
    title: `${b.pseudonym} — home reviews`,
    description: `${b.reviews.length} home review${b.reviews.length === 1 ? "" : "s"} by ${b.pseudonym}, a ${b.verified ? "verified " : ""}buyer shopping in ${b.region}, ${b.marketState}.`,
    alternates: { canonical: `/b/${b.slug}` },
    robots: b.indexable ? { index: true, follow: true } : { index: false, follow: true },
  };
}

export default async function BuyerPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const b = await getBuyerPage(slug);
  if (!b) {
    const moved = await resolveBuyerSlug(slug);
    if (moved) permanentRedirect(`/b/${moved.current}`);
    notFound();
  }
  const crumbs = [
    { name: "Home", path: "/" },
    { name: `${b.marketCity}, ${b.marketState}`, path: `/markets/${b.marketState.toLowerCase()}/${b.marketCitySlug}` },
    { name: b.pseudonym, path: `/b/${b.slug}` },
  ];
  return (
    <div className="space-y-6">
      <JsonLd name={b.pseudonym} description={`Verified buyer reviews by ${b.pseudonym}`} path={`/b/${b.slug}`} crumbs={crumbs} />
      <Breadcrumbs crumbs={crumbs} />
      <header>
        <p className="eyebrow mb-1">{b.verified ? "Verified buyer" : "Buyer (unverified)"}</p>
        <h1 className="text-3xl font-bold">{b.pseudonym}</h1>
        <p className="mt-1 text-ink-soft">
          Shopping in {b.region}, {b.marketState} · budget around {b.budgetBand} · member since {date(b.memberSince)}
        </p>
        {b.disclosureBadge && <p className="pill mt-2 border-amber/30 bg-amber-light text-amber">{b.disclosureBadge}</p>}
        {b.formerHandles.length > 0 && <p className="hint">Previously: {b.formerHandles.join(", ")}</p>}
        <p className="hint">{b.verified ? "Verified with a $1 card payment, so this is one real person with one account." : "Hasn't completed the $1 verification yet."} Pseudonyms are assigned by the system and can't be chosen.</p>
      </header>
      <PriceDisclaimer compact />
      <section className="space-y-4">
        {b.reviews.length ? (
          b.reviews.map((r) => (
            <div key={r.id}>
              <ReviewCard review={r} property={{ path: r.property.path, label: addressLine(r.property) }} />
              {r.property.links.length > 0 && (
                <p className="mt-1 pl-1 text-xs text-ink-faint">
                  Listing:{" "}
                  {r.property.links.map((l, i) => (
                    <span key={l.normalizedUrl}>
                      {i > 0 && " · "}
                      <a href={l.normalizedUrl} target="_blank" rel="ugc nofollow noopener noreferrer" className="hover:underline">{l.sourceDomain} ↗</a>
                    </span>
                  ))}
                </p>
              )}
            </div>
          ))
        ) : (
          <p className="notice-info">No published reviews yet.</p>
        )}
      </section>
    </div>
  );
}
