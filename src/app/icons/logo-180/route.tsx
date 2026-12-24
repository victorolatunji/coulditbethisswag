import { brandIcon } from "@/lib/brand-icon";

// The app icon, 180x180. All three apps use it.
export function GET() {
  return brandIcon(180);
}
