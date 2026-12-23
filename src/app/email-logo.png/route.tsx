import { ImageResponse } from "next/og";
import { WORDMARK_RATIO, wordmarkSrc } from "@/lib/wordmark-image";

// The COULD IT BE THIS? logo as a picture, for emails (which can't draw SVG).
// Drawn at double size so it stays sharp on phones; transparent background.
export function GET() {
  const width = 1000;
  const height = Math.round(width * WORDMARK_RATIO);
  // eslint-disable-next-line @next/next/no-img-element
  return new ImageResponse(<img src={wordmarkSrc()} width={width} height={height} alt="" />, { width, height });
}
