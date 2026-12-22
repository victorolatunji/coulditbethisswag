import type { MetadataRoute } from "next";
import { INFO_PAGES } from "@/lib/menu";
import { SEARCH_ITEMS, SHOPPERS } from "@/lib/sample-data";
import { SITE_URL } from "@/lib/site";

// Every public page, for search engines (accounts and admin are left out).
export default function sitemap(): MetadataRoute.Sitemap {
  const page = (path: string, priority: number, changeFrequency: "daily" | "weekly" | "monthly") => ({
    url: `${SITE_URL}${path}`,
    lastModified: new Date(),
    changeFrequency,
    priority,
  });
  return [
    page("/", 1, "daily"),
    page("/heat", 0.9, "weekly"),
    page("/shoppers", 0.8, "weekly"),
    page("/request", 0.8, "monthly"),
    page("/faq", 0.6, "monthly"),
    ...INFO_PAGES.map((p) => page(`/info/${p.slug}`, 0.5, "monthly")),
    ...SEARCH_ITEMS.map((i) => page(`/p/${i.id}`, 0.7, "weekly")),
    ...SHOPPERS.map((s) => page(`/shoppers/${s.handle}`, 0.6, "weekly")),
  ];
}
