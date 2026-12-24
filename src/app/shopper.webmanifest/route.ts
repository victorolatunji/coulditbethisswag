import clientApp from "../manifest";
import { SHOPPER_APP_NAME } from "@/lib/site";

// The shopper side as its own home screen app: own name and first
// page, same icon, next to the client app (app/manifest.ts). shopper/layout.tsx links it.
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
    },
    { headers: { "content-type": "application/manifest+json" } },
  );
}
