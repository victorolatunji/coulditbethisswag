import { ImageResponse } from "next/og";
import { logoSvg } from "./logo";

// The "?" logo (logo.ts) as a PNG picture, for what can't use an SVG.
export function brandIcon(size: number) {
  const src = `data:image/svg+xml;base64,${Buffer.from(logoSvg(size)).toString("base64")}`;
  // eslint-disable-next-line @next/next/no-img-element
  return new ImageResponse(<img src={src} width={size} height={size} alt="" />, { width: size, height: size });
}
