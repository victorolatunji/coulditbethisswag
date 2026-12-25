import { brandIcon } from "@/lib/brand-icon";
import { logoSvg, type LogoLook } from "@/lib/logo";

// The app icons. blue: main app, white: shopper app, black: admin app.
// Like /icons/silver-blue-192 (a PNG, 192x192, with the silver edge) or
// /icons/white.svg (browser tab, flat).
// If they ever change, give them new names (and send the old ones on in
// next.config.ts): phones and browsers keep the ones they have.
const LOOKS: LogoLook[] = ["blue", "white", "black"];
const FILES = LOOKS.flatMap((look) => [
  { name: `${look}.svg`, look, size: 0 },
  ...[180, 192, 512].map((size) => ({ name: `silver-${look}-${size}`, look, size })),
]);

export const generateStaticParams = () => FILES.map(({ name }) => ({ name }));

export async function GET(_: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const file = FILES.find((f) => f.name === name);
  if (!file) return new Response(null, { status: 404 });
  if (file.size) return brandIcon(file.size, file.look);
  return new Response(logoSvg(file.look), { headers: { "content-type": "image/svg+xml" } });
}
