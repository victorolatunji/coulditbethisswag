import type { OwnItem } from "@/components/ui/nav-items";

export const APP_NAME = "CIBT"; // under the home screen icon

// The way in: the normal sign in, then on to admin (straight there when
// signed in). It works on any device; /admin itself shows "Not here" on one
// that hasn't been used for admin yet.
export const WAY_IN = "/login?next=/admin";

// The same bars as the other sides. The "?" opens Reviews (requests to
// check before shoppers see them, and cancels the client asked us to look at). Only for server files: the menu
// goes out with the admin pages, never in the files every visitor gets.
export const ITEMS: OwnItem[] = [
  { href: "/admin", label: "Home", count: ["emails", "support"] }, // emails that couldn't be sent, and messages to our team
  { href: "/admin/reports", label: "Reports", count: "reports" },
  { href: "/admin/reviews", label: "Reviews", isRequest: true, count: "reviews" },
  { href: "/admin/deals", label: "Deals", count: "stuck" }, // stopped moving, or with a receipt to check
  { href: "/admin/accounts", label: "Accounts", count: "accounts" },
  { href: "/admin/messages", label: "Messages", count: "support" }, // on phones it's on Home
];
