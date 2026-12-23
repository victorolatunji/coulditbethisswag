import { ImageResponse } from "next/og";
import { QUESTION_MARK_PATH, QUESTION_MARK_VIEWBOX } from "@/components/brand/Wordmark";

// The tiny "?" Android shows in the bar at the top of the phone. It must be
// white on see-through: Android only uses its shape.
export function GET() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <svg viewBox={QUESTION_MARK_VIEWBOX} height={84} width={44}>
          <path fill="#FFFFFF" d={QUESTION_MARK_PATH} />
        </svg>
      </div>
    ),
    { width: 96, height: 96 },
  );
}
