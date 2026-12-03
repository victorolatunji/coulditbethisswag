import { brandIcon } from "@/lib/brand-icon";

// PWA icon, 192x192, used by app/manifest.ts
export function GET() {
  return brandIcon(192);
}
