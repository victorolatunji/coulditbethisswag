import { brandIcon } from "@/lib/brand-icon";

// The "?" logo for email signatures. Emails already sent use this address too.
export function GET() {
  return brandIcon(240);
}
