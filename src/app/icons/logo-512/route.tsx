import { brandIcon } from "@/lib/brand-icon";

// The app icon, 512x512. All three apps use it.
export function GET() {
  return brandIcon(512);
}
