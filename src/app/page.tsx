import { ReviewCard } from "@/components/ReviewCard";
import { HomeMap } from "@/components/HomeMap";
import { PriceDisclaimer } from "@/components/Disclaimer";
import { config } from "@/lib/config";
import { addressLine } from "@/lib/format";
import { marketPlaces, slugify } from "@/lib/places";
import { getHomeData } from "@/lib/public-data";

export default async function Home() {
  const { recent, cities, map } = await getHomeData();
  const lm = config.launchMarket;
  const places = marketPlaces();
  return (
    <div className="space-y-12">
      <section className="grid gap-8 md:grid-cols-[1.3fr_1fr] md:items-center">
        <div>
          <p className="eyebrow mb-3">Buyer reviews · Homes for sale{lm ? ` · ${lm.county} County, ${lm.state}` : ""}</p>
          <h1 className="text-4xl font-bold leading-tight sm:text-5xl">What would real buyers pay for this house?</h1>
          <p className="mt-4 max-w-xl text-lg text-ink-soft">
            Buyers review cars and hotels openly. Homes for sale get scattered threads. Here, buyers post what they'd pay, what
            stood out on the tour, and why they passed, on one page per address, linked to every listing site.
          </p>
        </div>
        <form action="/submit" method="get" className="card space-y-3 p-5">
          <label className="label" htmlFor="u">Paste a listing link from any site</label>
          <input id="u" name="url" type="url" inputMode="url" placeholder="https://www.zillow.com/homedetails/…" className="input" required />
          <button className="btn-primary w-full">Review this listing</button>
          <p className="hint">Zillow, Realtor.com, Trulia, Redfin, Homes.com or any other listing site. We just link to the page — no photos or descriptions copied.</p>
        </form>
      </section>

      <HomeMap items={map} />

      <section>
        <h2 className="mb-4 text-2xl font-bold">Recent reviews</h2>
        {recent.length ? (
          <div className="grid gap-4 md:grid-cols-2">
            {recent.map((r) => (
              <ReviewCard key={r.id} review={r} showReport={false} property={{ path: r.property.path, label: addressLine(r.property) }} />
            ))}
          </div>
        ) : (
          <p className="notice-info">No published reviews yet. Be the first in the launch market.</p>
        )}
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold">Browse by town</h2>
        <ul className="flex flex-wrap gap-2">
          {(cities.length ? cities.map((c) => ({ city: c.city, state: c.state, slug: c.citySlug, n: c.count })) : places.map((p) => ({ city: p.city, state: p.state, slug: slugify(p.city), n: 0 }))).map((c) => (
            <li key={c.state + c.slug}>
              <a href={`/markets/${c.state.toLowerCase()}/${c.slug}`} className="pill hover:border-ink hover:text-ink">
                {c.city}, {c.state}{c.n ? ` · ${c.n}` : ""}
              </a>
            </li>
          ))}
        </ul>
      </section>

      <PriceDisclaimer />
    </div>
  );
}
