import { sitemapUrls } from "@/lib/public-data";
import { urlset, xmlHeaders } from "@/lib/sitemap-xml";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const m = file.match(/^(properties|buyers|markets|pages)-(\d{1,5})\.xml$/);
  if (!m) return new Response("Not found", { status: 404 });
  const urls = await sitemapUrls(m[1] as "properties", Number(m[2]));
  if (!urls.length && m[1] !== "pages") return new Response("Not found", { status: 404 });
  return new Response(urlset(urls), { headers: xmlHeaders });
}
