import { ImageResponse } from "next/og";
import { WORDMARK_RATIO, wordmarkSrc } from "@/lib/wordmark-image";

// The wordmark on a cobalt strip, for email signatures. Emails already sent
// use this address too, so the strip keeps its size (960x108).
export function GET() {
  const logo = 326;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", paddingLeft: 33, background: "#0A1F5C" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={wordmarkSrc()} width={logo} height={Math.round(logo * WORDMARK_RATIO)} alt="" />
      </div>
    ),
    { width: 960, height: 108 },
  );
}
