import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// Search engines: browse the public pages, skip accounts, chats and admin.
// "/shopper" on its own would also block the public /shoppers pages.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/shopper/apply"], // Become a shopper is public
      disallow: ["/admin", "/shopper/", "/shopper$", "/chats", "/orders", "/me", "/login", "/reset-password", "/auth"],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
