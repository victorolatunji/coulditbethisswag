import { ImageResponse } from "next/og";
import { WORDMARK_RATIO, wordmarkSrc } from "@/lib/wordmark-image";

// The COULD IT BE THIS? logo as a picture, for emails (which can't draw SVG).
// Sharp on phones; transparent background. The emails show it 220 wide, and
// the empty space on the right is part of it: the logo itself comes out 160
// wide. So its size is set here, for every email, also the ones pasted into
// Supabase and the ones already sent.
export function GET() {
  const width = 1000;
  const logo = Math.round((width * 160) / 220);
  const height = Math.round(logo * WORDMARK_RATIO);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={wordmarkSrc()} width={logo} height={height} alt="" />
      </div>
    ),
    { width, height },
  );
}
