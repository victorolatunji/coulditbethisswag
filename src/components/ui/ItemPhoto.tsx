// An item's whole photo inside its box, never cut off. The box gives the
// size. Cut-outs sit straight on the plate. Photos with a white background
// (always saved as JPG, see lib/photos.ts) blend into it, so there's no
// white square around the item.
// `plate`: the colour behind it. `low`: the item sits at the bottom.
export function ItemPhoto({
  src,
  alt = "",
  className = "",
  plate = "bg-plate",
  low = false,
}: {
  src: string | undefined;
  alt?: string;
  className?: string;
  plate?: string;
  low?: boolean;
}) {
  if (!src) return null;
  const solid = /\.jpe?g(\?|$)/i.test(src);
  return (
    <span className={`isolate block overflow-hidden ${plate} ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        loading="lazy"
        className={`size-full object-contain ${low ? "object-bottom" : ""} ${solid ? "mix-blend-multiply" : ""}`}
      />
    </span>
  );
}
