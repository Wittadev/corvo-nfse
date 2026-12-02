interface BrandLogoProps {
  size?: number;
  variant?: "green" | "white" | "black";
  className?: string;
}

export function ConceitoLogo({ size = 20, className }: BrandLogoProps) {
  const iconSize = Math.max(18, Math.round(size * 1.25));
  return (
    <img
      src="/logos/conceito-mark.png"
      alt="Conceito Fiscal"
      width={iconSize}
      height={iconSize}
      className={`shrink-0 object-contain ${className ?? ""}`}
      style={{ width: iconSize, height: iconSize }}
    />
  );
}

export function ConceitoWordmark({ size = 16, variant, className }: BrandLogoProps) {
  const textColor = variant === "black" ? "text-[#1d529b]" : "text-text";
  return (
    <div className={`flex items-center gap-2 ${className ?? ""}`}>
      <ConceitoLogo size={size} />
      <span
        className={`font-semibold tracking-tight whitespace-nowrap ${textColor}`}
        style={{ fontSize: size * 1.06 }}
      >
        Conceito <span className="text-accent">Fiscal</span>
      </span>
    </div>
  );
}

export const CorvoLogo = ConceitoLogo;
export const CorvoWordmark = ConceitoWordmark;
