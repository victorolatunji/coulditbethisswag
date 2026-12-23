import { ImageResponse } from "next/og";
import { QUESTION_MARK_PATH, QUESTION_MARK_VIEWBOX } from "@/components/brand/Wordmark";

// App icon: white "?" on Midnight Cobalt. No bone. The shopper app has it
// the other way round, so the two are easy to tell apart.
// Interim until the logo symbol is final.
export function brandIcon(size: number, shopper = false) {
  const glyph = Math.round(size * 0.56);
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: shopper ? "#FFFFFF" : "#0A1F5C",
        }}
      >
        <svg viewBox={QUESTION_MARK_VIEWBOX} height={glyph} width={Math.round((glyph * 930) / 1775)}>
          <path fill={shopper ? "#0A1F5C" : "#FFFFFF"} d={QUESTION_MARK_PATH} />
        </svg>
      </div>
    ),
    { width: size, height: size },
  );
}
