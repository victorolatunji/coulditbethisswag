import { logoSvg } from "@/lib/logo";

// The browser tab icon.
export function GET() {
  return new Response(logoSvg(), { headers: { "content-type": "image/svg+xml" } });
}
