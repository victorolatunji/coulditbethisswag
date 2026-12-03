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
export function ProductCard({ product }: { product: Product }) {
  return (
    <article className="flex h-[176px] w-[152px] flex-none flex-col rounded-[20px] bg-surface p-2.5 text-surface-text md:h-auto md:w-auto md:p-3">
      <span className="text-[11px] text-surface-muted">{product.brand}</span>
      <h3 className="mt-0.5 text-[12.5px] font-semibold leading-tight md:min-h-[2.5em] md:text-[13px]">
        {product.name}
      </h3>
      <div className="relative mt-auto grid h-[86px] place-items-center rounded-[14px] bg-plate md:mt-3 md:h-[150px]">
        <StatusPill status={product.status} className="absolute left-2 top-2" />
        <ProductArt kind={product.art} />
      </div>
    </article>
  );
}
