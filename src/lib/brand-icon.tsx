import { ImageResponse } from "next/og";
import { silverLogoSvg, type LogoLook } from "./logo";

// The "?" logo with its silver edge (logo.ts) as a PNG picture.
export function brandIcon(size: number, look: LogoLook = "blue") {
  const src = `data:image/svg+xml;base64,${Buffer.from(silverLogoSvg(size, look)).toString("base64")}`;
  // eslint-disable-next-line @next/next/no-img-element
  return new ImageResponse(<img src={src} width={size} height={size} alt="" />, { width: size, height: size });
}
