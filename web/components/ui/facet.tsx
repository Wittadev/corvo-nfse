/** A small accent marker aligned with the Conceito Fiscal palette. */
export function Facet({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-block h-[9px] w-[14px] shrink-0 rounded-full bg-gradient-to-r from-[#008fd5] via-[#3498db] to-[#f9b233] ${className}`}
    />
  );
}
