// An item's photo, filling its box. The box gives the size.
export function ItemPhoto({ src, alt = "", className = "" }: { src: string | undefined; alt?: string; className?: string }) {
  if (!src) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} loading="lazy" className={`bg-plate object-cover ${className}`} />;
}
