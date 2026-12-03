import { ImageResponse } from "next/og";
import { QUESTION_MARK_PATH, QUESTION_MARK_VIEWBOX } from "@/components/brand/Wordmark";

// App icon: white "?" on Midnight Cobalt. No bone.
// Interim until the logo symbol is final.
export function brandIcon(size: number) {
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
          background: "#0A1F5C",
        }}
      >
        <svg viewBox={QUESTION_MARK_VIEWBOX} height={glyph} width={Math.round((glyph * 930) / 1775)}>
          <path fill="#FFFFFF" d={QUESTION_MARK_PATH} />
        </svg>
      </div>
    ),
    { width: size, height: size },
  );
}
