import { LOGO_QUESTION_SHARE, QUESTION_MARK_HEIGHT, QUESTION_MARK_PATH, QUESTION_MARK_WIDTH } from "@/components/brand/Wordmark";

// The "?" logo as an SVG file: cobalt "?" in the middle of a white square.
// Every icon outside the pages is made from this one: home screen icons, the
// browser tab, notifications and the email picture. Inside the pages it's
// <Logo> in components/brand/Wordmark.tsx, with the same shape and sizes.
export function logoSvg(size = 100) {
  const scale = (size * LOGO_QUESTION_SHARE) / QUESTION_MARK_HEIGHT;
  const x = (size - QUESTION_MARK_WIDTH * scale) / 2;
  const y = (size - QUESTION_MARK_HEIGHT * scale) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" fill="#FFFFFF"/><path fill="#0A1F5C" transform="translate(${x} ${y}) scale(${scale})" d="${QUESTION_MARK_PATH}"/></svg>`;
}
