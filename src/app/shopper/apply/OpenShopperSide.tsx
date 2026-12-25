"use client";

import Link from "next/link";
import { useInHomeApp } from "@/lib/home-screen";
import { SHOPPER_APP_NAME } from "@/lib/site";

// For a shopper who tapped Become a shopper in the main app. On the web
// they're in a new tab and can go on; inside the main app on a phone, the
// shopper side is its own app.
export function OpenShopperSide() {
  if (useInHomeApp()) return <p className="mt-1 text-[12px] text-card-muted">Open {SHOPPER_APP_NAME} from your home screen, or sign in at coulditbethis.com/shopper.</p>;
  return (
    <Link href="/shopper" className="mt-3 grid h-8 place-items-center bg-card-accent text-[11px] font-semibold text-card-accent-text">
      Open shopper side
    </Link>
  );
}
