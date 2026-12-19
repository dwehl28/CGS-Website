import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/lib/seo";
import { siteRoutes } from "@/lib/site-content";

export default function sitemap(): MetadataRoute.Sitemap {
  return siteRoutes.map(({ href }) => ({
    url: absoluteUrl(href),
    changeFrequency: href === "/cgl/live" ? "hourly" : "weekly",
    priority: href === "/cgl" ? 1 : 0.7,
  }));
}
