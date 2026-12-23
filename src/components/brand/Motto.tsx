// A motto line, with SWAG in the logo's cool grey.
export function Motto({ children }: { children: string }) {
  const [before, after] = children.split("SWAG");
  if (after === undefined) return children;
  return (
    <>
      {before}
      <span className="text-[color:var(--wm-mark)]">SWAG</span>
      {after}
    </>
  );
}
