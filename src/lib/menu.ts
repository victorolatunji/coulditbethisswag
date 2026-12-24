import { siInstagram, siPinterest, siTiktok, siX } from "simple-icons";

// The hamburger menu: only things that aren't reachable anywhere else
// (no Home, Heat, Request, Shoppers or Profile here), plus the short info
// pages it opens.
// Page text is placeholder copy for now: the final policies need a proper
// legal review before launch.

export type InfoPage = {
  slug: string;
  title: string;
  intro: string;
  points: string[];
  emails?: { label: string; address: string }[];
};

export const INFO_PAGES: InfoPage[] = [
  {
    slug: "how-it-works",
    title: "How it works",
    intro: "You name the piece. A vetted shopper finds it, checks it and quotes you.",
    points: [
      "Send a request with a photo, link or description. Asking is free.",
      "A vetted shopper replies with a quote, usually within a day.",
      "Accept the quote and pay. Your money is held safely until the piece is checked.",
      "Your shopper sources it, authenticates it and ships it to you, tracked.",
    ],
  },
  {
    slug: "authenticity",
    title: "Authenticity promise",
    intro: "Every piece is checked before it reaches you.",
    points: [
      "Shoppers send detailed photos of the actual piece before it ships.",
      "Pieces are checked against known details for that brand and release.",
      "If it is not what you paid for, you get your money back.",
    ],
  },
  {
    slug: "become-a-shopper",
    title: "Become a shopper",
    intro: "Know where to find the pieces people dream about? Shop for them and get paid.",
    points: [
      "Tell us your city, the worlds you know best and where you source.",
      "We vet every shopper: identity, track record and a test sourcing.",
      "Set your fee on each quote, up to 15% of the item price. Payouts go straight to your bank.",
      "Send the receipt for every piece you buy. Our team checks it against your quote.",
    ],
  },
  {
    slug: "shipping",
    title: "Shipping and delivery",
    intro: "Worldwide, tracked and insured.",
    points: [
      "Your shopper adds the courier and tracking number when it ships. You get them by email and in your deal chat.",
      "Customs and import duties depend on your country and are shown before you pay.",
      "Your full address is only asked for at checkout.",
    ],
  },
  {
    slug: "returns",
    title: "Returns and refunds",
    intro: "Sourced pieces are bought for you, so returns work a little differently. (Placeholder: full policy before launch.)",
    points: [
      "Cancel for a full refund until your shopper starts sourcing.",
      "If your shopper doesn't start within 3 days, the deal is cancelled by itself and you get a full refund.",
      "Once sourcing starts, you can ask to cancel (once per stage). Your shopper has 24 hours to answer, or it cancels automatically.",
      "If your shopper declines, they give a reason, and you can ask our team to review it once.",
      "If your shopper can't get the piece, or it fails authentication, you get a full refund.",
      "Once a piece has shipped, nobody can cancel. Use Report a problem in your deal chat.",
      "Lost in shipping: full refund once tracking confirms it. Fake: full refund once it's sent back.",
      "Not as described: full refund if you send it back, or a part refund if you keep it.",
      "Changed your mind after it shipped: no refund.",
      "Our team reviews every report, and the shopper isn't paid until we decide.",
      "Refunds go back to the way you paid.",
    ],
  },
  {
    slug: "fees",
    title: "Fees",
    intro: "No hidden costs. Everything is in the quote.",
    points: [
      "Requests are free.",
      "Pay by card now. Crypto payments are coming soon.",
      "Each quote shows the piece price, the shopper's fee and shipping.",
      "You only pay when you accept a quote.",
    ],
  },
  {
    slug: "help",
    title: "Help",
    intro: "Questions about a request, an order or your account.",
    points: [
      "Check the status of any order in Orders.",
      "Message your shopper from the order page.",
      "Still stuck? Contact us and a real person will reply.",
    ],
  },
  {
    slug: "contact",
    title: "Contact us",
    intro: "We usually reply within a day.",
    points: ["Live chat opens at launch. Until then, email is the quickest way to reach us."],
    // placeholder addresses until the company mailboxes are set up
    emails: [
      { label: "General", address: "hello@coulditbethis.com" },
      { label: "Help with an order", address: "support@coulditbethis.com" },
      { label: "Shoppers", address: "shoppers@coulditbethis.com" },
      { label: "Press and partnerships", address: "press@coulditbethis.com" },
    ],
  },
  {
    slug: "about",
    title: "About us",
    intro: "Could it be this? A personal shopping marketplace for luxury, streetwear, rare collabs, sports and every world in between.",
    points: [
      "Vetted shoppers around the world source what you can't find.",
      "No listed prices: every piece is quoted for you.",
    ],
  },
  {
    slug: "terms",
    title: "Terms of service",
    intro: "The rules for using CouldItBeThis.",
    points: ["Full terms will be published before launch."],
  },
  {
    slug: "privacy",
    title: "Privacy policy",
    intro: "What we collect, why, and how you stay in control.",
    points: ["We only collect what we need to source and deliver your pieces.", "We count how many people open each piece. No cookie is used and your IP address isn't kept.", "Full policy will be published before launch."],
  },
  {
    slug: "cookies",
    title: "Cookie policy",
    intro: "How we use cookies.",
    points: ["Only essential cookies unless you agree to more.", "Full policy will be published before launch."],
  },
];

type MenuLink = { href: string; label: string; blurb?: string };

// Big tiles at the top of the menu
export const MENU_FEATURED: MenuLink[] = [
  { href: "/info/how-it-works", label: "How it works", blurb: "Request, quote, delivered" },
  { href: "/info/authenticity", label: "Authenticity", blurb: "Every piece checked" },
  { href: "/info/become-a-shopper", label: "Become a shopper", blurb: "Source pieces, get paid" },
];

// Help, as a short list
export const MENU_HELP: MenuLink[] = [
  { href: "/faq", label: "FAQ" },
  { href: "/info/shipping", label: "Shipping and delivery" },
  { href: "/info/returns", label: "Returns and refunds" },
  { href: "/info/fees", label: "Fees and payments" },
  { href: "/info/contact", label: "Contact us" },
];

// Small links at the bottom
export const MENU_SMALL: MenuLink[] = [
  { href: "/info/about", label: "About" },
  { href: "/info/terms", label: "Terms" },
  { href: "/info/privacy", label: "Privacy" },
  { href: "/info/cookies", label: "Cookies" },
];

// Social handles, with each app's own icon (Simple Icons, free to use).
// Placeholders: swap in the real profile links once the accounts are claimed.
export const SOCIALS: { label: string; href: string; icon: string }[] = [
  { label: "Instagram", href: "https://instagram.com/coulditbethis.com", icon: siInstagram.path },
  { label: "TikTok", href: "https://tiktok.com/@coulditbethis.com", icon: siTiktok.path },
  { label: "X", href: "https://x.com/coulditbethis", icon: siX.path },
  { label: "Pinterest", href: "https://pinterest.com/coulditbethis_com", icon: siPinterest.path },
];
