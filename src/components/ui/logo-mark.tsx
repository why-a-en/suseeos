import type { CSSProperties } from "react";

/**
 * The SuSeeOS mark, as parts — shared by <Logo> and the launch splash
 * (components/splash/splash-screen.tsx), which animates each part on its own.
 *
 * A soft-bevel cart in motion carrying a struck gold coin: product moving,
 * money counted. All geometry sits on a 24-unit grid.
 *
 * - Speed lines: two short strokes in the ink colour at 42%.
 * - Cart: handle, basket and wheels in one material, lit from above — a
 *   three-stop vertical gradient, a highlight along the basket's top edge and
 *   a hub in each wheel. Porcelain on dark, graphite on light, via the
 *   --logo-cart-* tokens (tokens/colors.css), so it follows the theme with no
 *   branching here. The handle curves and runs into the basket's top-left
 *   corner, so cart and handle read as one solid shape.
 * - Coin: the only colour. A bevelled rim, a domed face, an embossed `$` and
 *   a specular highlight. It sits in a cut-out ring through the basket, so it
 *   separates from the cart on any surface.
 *
 * The gradients are defined ONCE per document by <LogoDefs> (mounted in the
 * root layout) and referenced by id: a mark rendered many times on a page
 * doesn't repeat its gradients, and server components need no per-instance
 * ids.
 */

export const MARK = {
  handle: "M1.9 3.3h1.4c.5 0 .75.25.9.7L5.45 8.3",
  body: "M8.4 6.2h9.2a3.6 3.6 0 0 1 3.6 3.6v3a3.6 3.6 0 0 1-3.6 3.6H8.4a3.6 3.6 0 0 1-3.6-3.6v-3a3.6 3.6 0 0 1 3.6-3.6Zm5 1.6a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z",
  shine: "M8.2 6.85H11.4M15.4 6.85H18.6",
  lines: ["M1.4 11.4h2.4", "M2.5 14.6h1.6"],
  wheels: [
    [9.3, 19.9],
    [17.1, 19.9],
  ],
  coin: { cx: 13.4, cy: 11.3, r: 2.55 },
} as const;

const ID = {
  cart: "ssos-cart",
  rim: "ssos-gold-rim",
  face: "ssos-gold-face",
} as const;

const stop = (offset: number, token: string): { offset: number; style: CSSProperties } => ({
  offset,
  style: { stopColor: `var(${token})` },
});

/** The mark's shared paint servers. Mount once, in the root layout. Not
 *  display:none — gradients inside an undisplayed <svg> don't paint in every
 *  browser — just a zero-size, out-of-flow box. */
export function LogoDefs() {
  return (
    <svg aria-hidden="true" focusable="false" width="0" height="0" style={{ position: "absolute", overflow: "hidden" }}>
      <defs>
        <linearGradient id={ID.cart} x1="0" y1="0" x2="0" y2="1">
          <stop {...stop(0, "--logo-cart-top")} />
          <stop {...stop(0.55, "--logo-cart-mid")} />
          <stop {...stop(1, "--logo-cart-bottom")} />
        </linearGradient>
        <linearGradient id={ID.rim} x1="0" y1="0" x2="0" y2="1">
          <stop {...stop(0, "--logo-gold-rim-hi")} />
          <stop {...stop(0.55, "--logo-gold-rim")} />
          <stop {...stop(1, "--logo-gold-rim-lo")} />
        </linearGradient>
        <radialGradient id={ID.face} cx="0.36" cy="0.3" r="0.8">
          <stop {...stop(0, "--logo-gold-hi")} />
          <stop {...stop(0.4, "--logo-gold")} />
          <stop {...stop(0.8, "--logo-gold-mid")} />
          <stop {...stop(1, "--logo-gold-low")} />
        </radialGradient>
      </defs>
    </svg>
  );
}

export function MarkLines({ className, opacity = 0.42 }: { className?: string; opacity?: number }) {
  return (
    <g className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" opacity={opacity}>
      {MARK.lines.map((d) => (
        <path key={d} d={d} />
      ))}
    </g>
  );
}

export function MarkCart() {
  const paint = `url(#${ID.cart})`;
  return (
    <>
      <path d={MARK.handle} fill="none" stroke={paint} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
      <path d={MARK.body} fill={paint} fillRule="evenodd" clipRule="evenodd" />
      <path d={MARK.shine} stroke="#fff" strokeWidth="0.3" strokeLinecap="round" style={{ opacity: "var(--logo-cart-shine)" }} />
      {MARK.wheels.map(([cx, cy]) => (
        <g key={cx}>
          <circle cx={cx} cy={cy} r="1.8" fill={paint} />
          <circle cx={cx} cy={cy} r="0.55" style={{ fill: "var(--logo-cart-hub)" }} />
        </g>
      ))}
    </>
  );
}

const DOLLAR: CSSProperties = {
  fontFamily: "var(--font-public-sans), Helvetica, Arial, sans-serif",
  fontWeight: 800,
  fontSize: 3.1,
};

export function MarkCoin() {
  const { cx, cy, r } = MARK.coin;
  return (
    <>
      <circle cx={cx} cy={cy} r={r} fill={`url(#${ID.rim})`} />
      <circle cx={cx} cy={cy} r="2.05" fill={`url(#${ID.face})`} />
      <circle cx={cx} cy={cy} r="2.05" fill="none" strokeWidth="0.14" style={{ stroke: "var(--logo-gold-line)" }} />
      <text x={cx - 0.07} y={cy + 1.06} textAnchor="middle" opacity="0.8" style={{ ...DOLLAR, fill: "var(--logo-gold-emboss)" }}>
        $
      </text>
      <text x={cx} y={cy + 1.15} textAnchor="middle" style={{ ...DOLLAR, fill: "var(--logo-gold-ink)" }}>
        $
      </text>
      <ellipse cx="12.35" cy="10.15" rx="0.95" ry="0.45" transform="rotate(-38 12.35 10.15)" fill="#fff" opacity="0.5" />
    </>
  );
}
