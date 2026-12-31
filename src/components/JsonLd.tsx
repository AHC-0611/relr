import { config } from "@/lib/config";
import { requestMeta } from "@/server/session";

/** WebPage + BreadcrumbList only (PRD §13) — never Product/LocalBusiness AggregateRating on addresses. */
export async function JsonLd({ name, description, path, crumbs }: { name: string; description: string; path: string; crumbs: { name: string; path: string }[] }) {
  const { nonce } = await requestMeta();
  const data = [
    { "@context": "https://schema.org", "@type": "WebPage", name, description, url: config.siteUrl + path },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: config.siteUrl + c.path })),
    },
  ];
  // JSON.stringify output is escaped for "<" so user text can't close the script tag
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  return <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: json }} />;
}

export function Breadcrumbs({ crumbs }: { crumbs: { name: string; path: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="mb-4 text-xs text-ink-soft">
      <ol className="flex flex-wrap items-center gap-1">
        {crumbs.map((c, i) => (
          <li key={c.path} className="flex items-center gap-1">
            {i > 0 && <span aria-hidden>›</span>}
            {i === crumbs.length - 1 ? <span aria-current="page">{c.name}</span> : <a href={c.path} className="hover:text-ink hover:underline">{c.name}</a>}
          </li>
        ))}
      </ol>
    </nav>
  );
}
