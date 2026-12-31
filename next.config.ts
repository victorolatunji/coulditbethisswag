import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // this version of the app (Vercel gives each one an id), see src/lib/fresh.ts
  env: { APP_VERSION: process.env.VERCEL_DEPLOYMENT_ID ?? process.env.VERCEL_GIT_COMMIT_SHA ?? "local" },
  headers: async () => [
    // no other website can show our pages inside its own
    {
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
      ],
    },
    // the emails' pictures: mail apps may keep them, so they show at once
    ...["/email-logo.png", "/email/:file"].map((source) => ({ source, headers: [{ key: "Cache-Control", value: "public, max-age=604800" }] })),
  ],
  // the old info page: the form is on the shopper side now
  redirects: async () => [
    { source: "/info/become-a-shopper", destination: "/shopper/apply?from=app", permanent: true },
    // the icons' old addresses: phones that added the app before still ask for them
    { source: "/icons/:size(192|512)", destination: "/icons/silver-blue-:size", permanent: false },
    { source: "/icons/logo-:size(180|192|512)", destination: "/icons/silver-blue-:size", permanent: false },
    { source: "/icons/shopper-:size(180|192|512)", destination: "/icons/silver-white-:size", permanent: false },
    { source: "/icons/ink-:size(180|192|512)", destination: "/icons/silver-black-:size", permanent: false },
    { source: "/icons/:look(blue|white|black)-:size(180|192|512)", destination: "/icons/silver-:look-:size", permanent: false },
    { source: "/apple-icon", destination: "/icons/silver-blue-180", permanent: false },
  ],
  // item photos live in Supabase; lists show small copies of them
  images: {
    remotePatterns: [new URL(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/**`)],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
