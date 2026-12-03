import Link from "next/link";
import { StatusPill, type ItemStatus } from "./StatusPill";
import { ProductArt, type ArtKind } from "./ProductArt";

export type Product = {
  id: string;
  brand: string;
  name: string;
  status: ItemStatus;
  art: ArtKind;
};

// No price on purpose: the price only appears in the shopper's quote.
// Phone: fixed-width card in a swipe rail. Tablet and desktop: fills a grid cell.
// The whole card opens the product page (the title link stretches over it).
export function ProductCard({ product }: { product: Product }) {
  return (
    <article className="relative flex h-[176px] w-[152px] flex-none flex-col bg-surface p-2.5 text-surface-text outline-offset-2 transition-transform focus-within:outline-2 focus-within:outline-white hover:-translate-y-0.5 md:h-auto md:w-auto md:p-3">
      <span className="text-[11px] text-surface-muted">{product.brand}</span>
      <h3 className="mt-0.5 text-[12.5px] font-semibold leading-tight md:min-h-[2.5em] md:text-[13px]">
        <Link href={`/p/${product.id}`} className="outline-none after:absolute after:inset-0">
          {product.name}
        </Link>
      </h3>
      <div className="relative mt-auto grid h-[86px] place-items-center bg-plate md:mt-3 md:h-[150px]">
        <StatusPill status={product.status} className="absolute left-2 top-2" />
        <ProductArt kind={product.art} />
      </div>
    </article>
  );
}
