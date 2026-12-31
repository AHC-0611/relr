import { NextResponse } from "next/server";
import { getPropertyPage } from "@/lib/public-data";

/** Public read-only JSON for a property page. Same data as the HTML page; never includes PII. */
export async function GET(_req: Request, { params }: { params: Promise<{ state: string; city: string; slug: string }> }) {
  const p = await params;
  const data = await getPropertyPage(p.state, p.city, p.slug);
  if (!data) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json(data, { headers: { "Cache-Control": "public, max-age=60", "X-Robots-Tag": "noindex" } });
}
