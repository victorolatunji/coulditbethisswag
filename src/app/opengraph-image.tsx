import { ImageResponse } from "next/og";
import { QUESTION_MARK_PATH, QUESTION_MARK_VIEWBOX } from "@/components/brand/Wordmark";
import { WORDMARK_RATIO, wordmarkSrc } from "@/lib/wordmark-image";

// The picture shown when a link to the site is shared (WhatsApp, iMessage, X…).
// Square and flat like the app: cobalt, the tight wordmark, the motto once,
// the four worlds and the address. Kept clear of the edges, since some apps
// crop it to a square.
export const alt = "COULD IT BE THIS? You name the SWAG, we find it.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const W = 820;

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#0A1F5C", color: "#FFFFFF", position: "relative" }}>
        {/* a big faint question mark, the brand's mark */}
        <svg viewBox={QUESTION_MARK_VIEWBOX} height={470} width={246} style={{ position: "absolute", right: 60, top: 30, opacity: 0.06 }}>
          <path fill="#FFFFFF" d={QUESTION_MARK_PATH} />
        </svg>

        <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", padding: "0 96px", width: "100%" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={wordmarkSrc()} width={W} height={Math.round(W * WORDMARK_RATIO)} alt="" style={{ marginLeft: -24 }} />
          <div style={{ display: "flex", marginTop: 34, fontSize: 46, fontWeight: 600, letterSpacing: -0.5 }}>
            You name the&nbsp;<span style={{ color: "#A7AEBB" }}>SWAG,</span>&nbsp;we find it.
          </div>
          <div style={{ display: "flex", marginTop: 40, gap: 12 }}>
            {["Luxury", "Streetwear", "Rare collabs", "Sports"].map((w) => (
              <div key={w} style={{ display: "flex", border: "2px solid rgba(255,255,255,0.35)", padding: "8px 18px", fontSize: 24, color: "#E4E8EF" }}>
                {w}
              </div>
            ))}
          </div>
        </div>

        {/* bottom strip */}
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: 64,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "0 96px",
            background: "#FFFFFF",
            color: "#0A1F5C",
            fontSize: 24,
            fontWeight: 700,
          }}
        >
          <span>coulditbethis.com</span>
          <span style={{ fontWeight: 500 }}>Personal shoppers · Every piece checked before it ships</span>
        </div>
      </div>
    ),
    size,
  );
}
