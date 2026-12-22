import { ImageResponse } from "next/og";
import { WordmarkHorizontal } from "@/components/brand/Wordmark";

// The COULD IT BE THIS? logo as a picture, for emails (which can't draw SVG).
// Drawn at double size so it stays sharp on phones; transparent background.
export function GET() {
  return new ImageResponse(<WordmarkHorizontal width={1000} letters="#FFFFFF" mark="#A7AEBB" />, {
    width: 1000,
    height: Math.round((1000 * 128.9) / 724),
  });
}
