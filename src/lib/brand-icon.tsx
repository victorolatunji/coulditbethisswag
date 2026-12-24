import { ImageResponse } from "next/og";
import { logoSvg, type LogoLook } from "./logo";

// The "?" logo (logo.ts) as a PNG picture, for what can't use an SVG.
export function brandIcon(size: number, look: LogoLook = "blue") {
  const src = `data:image/svg+xml;base64,${Buffer.from(logoSvg(size, look)).toString("base64")}`;
  // eslint-disable-next-line @next/next/no-img-element
  return new ImageResponse(<img src={src} width={size} height={size} alt="" />, { width: size, height: size });
}
