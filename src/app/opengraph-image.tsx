import { ImageResponse } from "next/og";
import { WORDMARK_RATIO, wordmarkSrc } from "@/lib/wordmark-image";

// The picture shown when a link to the site is shared (WhatsApp, iMessage, X…)
// and next to it in Google: only the small wordmark and the motto on cobalt.
// Google cuts out the middle square (630 x 630), so the words stay inside it.
export const alt = "COULD IT BE THIS? You name the SWAG, we find it.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const W = 400;

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          background: "#0A1F5C",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={wordmarkSrc()} width={W} height={Math.round(W * WORDMARK_RATIO)} alt="" />
        <div style={{ display: "flex", marginTop: 18, fontSize: 24, color: "#FFFFFF" }}>
          You name the&nbsp;<span style={{ color: "#A7AEBB" }}>SWAG,</span>&nbsp;we find it.
        </div>
      </div>
    ),
    size,
  );
}
