import { sitemapCounts, SITEMAP_PAGE_SIZE } from "@/lib/public-data";
import { sitemapIndex, xmlHeaders } from "@/lib/sitemap-xml";

export const dynamic = "force-dynamic";

export async function GET() {
  const c = await sitemapCounts();
  const files = ["pages-1.xml"];
  for (const [type, n] of [["properties", c.properties], ["buyers", c.buyers], ["markets", c.markets]] as const) {
    for (let p = 1; p <= Math.max(1, Math.ceil(n / SITEMAP_PAGE_SIZE)); p++) if (n > 0) files.push(`${type}-${p}.xml`);
  }
  return new Response(sitemapIndex(files), { headers: xmlHeaders });
}
