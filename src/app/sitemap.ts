import type { MetadataRoute } from "next";
import { INFO_PAGES } from "@/lib/menu";
import { getItems } from "@/lib/items-server";
import { getShoppers } from "@/lib/requests";
import { SITE_URL } from "@/lib/site";

// Every public page, for search engines (accounts and admin are left out).
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [items, shoppers] = await Promise.all([getItems(), getShoppers()]);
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
    page("/shopper/apply", 0.6, "monthly"),
    ...INFO_PAGES.map((p) => page(`/info/${p.slug}`, 0.5, "monthly")),
    ...[...new Set(items.flatMap((i) => i.worlds))].map((w) => page(`/worlds/${w}`, 0.7, "weekly")),
    ...items.map((i) => page(`/p/${i.id}`, 0.7, "weekly")),
    ...shoppers.map((s) => page(`/shoppers/${s.handle}`, 0.6, "weekly")),
  ];
}
