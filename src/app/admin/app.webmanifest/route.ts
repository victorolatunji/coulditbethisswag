import clientApp from "../../manifest";
import { APP_NAME, WAY_IN } from "../nav";

// Admin as its own home screen app. Only admins can load this file, like
// everything under /admin (proxy.ts); layout.tsx links it.
export function GET() {
  return Response.json(
    {
      ...clientApp(),
      id: "/admin",
      name: APP_NAME,
      short_name: APP_NAME,
      description: undefined,
      start_url: WAY_IN,
      scope: "/", // the sign in is part of it
      background_color: "#0E0F1A",
      icons: [
        { src: "/icons/silver-black-192", sizes: "192x192", type: "image/png" },
        { src: "/icons/silver-black-512", sizes: "512x512", type: "image/png" },
        { src: "/icons/silver-black-512", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    },
    { headers: { "content-type": "application/manifest+json" } },
  );
}
