import type { MetadataRoute } from "next";
import { config } from "@/lib/config";

export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  if (!config.publicLaunchEnabled) return { rules: [{ userAgent: "*", disallow: "/" }] };
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/account", "/verify", "/submit", "/api/", "/dispute", "/login", "/auth/"] }],
    sitemap: `${config.siteUrl}/sitemap.xml`,
  };
}
