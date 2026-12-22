import { ImageResponse } from "next/og";
import { QUESTION_MARK_PATH, QUESTION_MARK_VIEWBOX, WordmarkHorizontal } from "@/components/brand/Wordmark";

// The picture shown when a link to the site is shared (WhatsApp, iMessage, X…)
export const alt = "CouldItBeThis: you name the SWAG, we find it";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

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
          padding: "0 90px",
          background: "#0A1F5C",
          color: "#FFFFFF",
        }}
      >
        <WordmarkHorizontal width={760} letters="#FFFFFF" mark="#A7AEBB" />
        <div style={{ display: "flex", marginTop: 36, fontSize: 40, color: "#C9D0DC" }}>
          You name the&nbsp;<span style={{ color: "#FFFFFF", fontWeight: 700 }}>SWAG</span>, we find it.
        </div>
        <div style={{ display: "flex", marginTop: 14, fontSize: 28, color: "#A7AEBB" }}>
          Personal shoppers worldwide · Every piece authenticated
        </div>
        <svg viewBox={QUESTION_MARK_VIEWBOX} height={300} width={157} style={{ position: "absolute", right: 90, bottom: 60, opacity: 0.12 }}>
          <path fill="#FFFFFF" d={QUESTION_MARK_PATH} />
        </svg>
      </div>
    ),
    size,
  );
}
