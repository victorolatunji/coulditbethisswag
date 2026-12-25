import clientApp from "../manifest";
import { SHOPPER_APP_NAME } from "@/lib/site";

// The shopper side as its own home screen app: own name, icon and first
// page, next to the client app (app/manifest.ts). shopper/layout.tsx links it.
export function GET() {
  return Response.json(
    {
      ...clientApp(),
      id: "/shopper",
      name: "CouldItBeThis Shopper",
      short_name: SHOPPER_APP_NAME,
      description: "For CouldItBeThis shoppers.",
      start_url: "/shopper",
      scope: "/shopper", // the whole shopper side, deal chats included (/shopper/chats)
      icons: [
        { src: "/icons/silver-white-192", sizes: "192x192", type: "image/png" },
        { src: "/icons/silver-white-512", sizes: "512x512", type: "image/png" },
        { src: "/icons/silver-white-512", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    },
    { headers: { "content-type": "application/manifest+json" } },
  );
}
