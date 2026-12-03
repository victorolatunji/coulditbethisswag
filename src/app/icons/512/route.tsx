import { brandIcon } from "@/lib/brand-icon";

// PWA icon, 512x512, used by app/manifest.ts
export function GET() {
  return brandIcon(512);
}
