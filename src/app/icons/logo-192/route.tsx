import { brandIcon } from "@/lib/brand-icon";

// The app icon, 192x192. All three apps use it.
export function GET() {
  return brandIcon(192);
}
