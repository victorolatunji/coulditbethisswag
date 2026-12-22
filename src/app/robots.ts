import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// Search engines: browse the public pages, skip accounts, chats and admin.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/shopper", "/chats", "/orders", "/me", "/login", "/reset-password", "/auth"],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
