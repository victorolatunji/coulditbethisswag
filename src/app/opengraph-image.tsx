import { ImageResponse } from "next/og";
import { WORDMARK_RATIO, wordmarkSrc } from "@/lib/wordmark-image";

// The picture shown when a link to the site is shared (WhatsApp, iMessage, X…).
// Flat like the app: cobalt, the tight wordmark big on the left, the motto
// with SWAG in grey, and the address. No shadows or gradients.
export const alt = "COULD IT BE THIS? You name the SWAG, we find it.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const W = 960;

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "0 80px",
          background: "#0A1F5C",
          position: "relative",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={wordmarkSrc()} width={W} height={Math.round(W * WORDMARK_RATIO)} alt="" style={{ marginLeft: -28 }} />
        <div style={{ display: "flex", marginTop: 26, fontSize: 46, fontWeight: 500, color: "#FFFFFF" }}>
          You name the&nbsp;<span style={{ color: "#A7AEBB" }}>SWAG,</span>&nbsp;we find it.
        </div>
        <div style={{ position: "absolute", left: 80, bottom: 48, display: "flex", fontSize: 24, color: "#A7AEBB" }}>coulditbethis.com</div>
      </div>
    ),
    size,
  );
}
