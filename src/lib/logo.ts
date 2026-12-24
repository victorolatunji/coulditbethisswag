import { QUESTION_MARK_HEIGHT, QUESTION_MARK_PATH, QUESTION_MARK_WIDTH } from "@/components/brand/Wordmark";

// The "?" logo as an SVG file. One drawing for every icon (home screen,
// browser tab, notifications, the email picture); only the colours differ:
// blue is the main app and the brand, white the shopper app, black admin.
const LOOKS = {
  blue: { back: "#0A1F5C", mark: "#FFFFFF" },
  white: { back: "#FFFFFF", mark: "#0A1F5C" },
  black: { back: "#0E0F1A", mark: "#FFFFFF" },
};
export type LogoLook = keyof typeof LOOKS;

const SHARE = 0.56; // how much of the height the "?" takes

export function logoSvg(size = 100, look: LogoLook = "blue") {
  const { back, mark } = LOOKS[look];
  const scale = (size * SHARE) / QUESTION_MARK_HEIGHT;
  const x = (size - QUESTION_MARK_WIDTH * scale) / 2;
  const y = (size - QUESTION_MARK_HEIGHT * scale) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" fill="${back}"/><path fill="${mark}" transform="translate(${x} ${y}) scale(${scale})" d="${QUESTION_MARK_PATH}"/></svg>`;
}
