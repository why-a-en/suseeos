import { cn } from "@/lib/utils";
import { MarkCart, MarkCoin, MarkLines } from "@/components/ui/logo-mark";

/** The SuSeeOS mark: a soft-bevel cart in motion carrying a struck gold coin —
 *  product moving, money counted. The coin is the logo's only colour; the cart
 *  is porcelain on dark and graphite on light. Geometry and paint live in
 *  logo-mark.tsx, which the launch splash animates part by part. */
export function Logo({ size = 22, wordmark = false, className }: { size?: number; wordmark?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex items-center text-text-strong", className)} style={{ gap: 0.44 * size }}>
      <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" className="block shrink-0">
        <MarkLines />
        <MarkCart />
        <MarkCoin />
      </svg>
      {wordmark ? (
        <span className="whitespace-nowrap font-display leading-none tracking-display" style={{ fontSize: size * 0.86 }}>
          SuSee<span className="text-text-strong">OS</span>
        </span>
      ) : null}
    </span>
  );
}
