import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // this version of the app (Vercel gives each one an id), see src/lib/fresh.ts
  env: { APP_VERSION: process.env.VERCEL_DEPLOYMENT_ID ?? process.env.VERCEL_GIT_COMMIT_SHA ?? "local" },
  // the emails' pictures: mail apps may keep them, so they show at once
  headers: async () =>
    ["/email-logo.png", "/email/:file"].map((source) => ({ source, headers: [{ key: "Cache-Control", value: "public, max-age=604800" }] })),
  // the old info page: the form is on the shopper side now
  redirects: async () => [{ source: "/info/become-a-shopper", destination: "/shopper/apply?from=app", permanent: true }],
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
