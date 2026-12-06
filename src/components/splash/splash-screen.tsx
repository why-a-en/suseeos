import { MARK, MarkCart, MarkCoin } from "@/components/ui/logo-mark";

/**
 * Launch splash — the animated mark shown on a full page load (a PWA launch
 * from the home screen, a reload, a typed URL). Never on in-app navigation:
 * it lives in the root layout, which persists across client-side route
 * changes, so it only ever paints once per document. It does not replace
 * route skeletons; those still cover loading inside the app.
 *
 * Server-rendered and pure CSS, so it paints with the first bytes of HTML,
 * before any JavaScript has loaded — the gap it exists to cover. The theme
 * script in the layout's <head> has already set data-theme by then, so the
 * backdrop (--surface-page) and the cart's material are right from the first
 * frame. <SplashDismiss> takes it away once the app has hydrated AND the
 * intro has played; src/styles/splash.css has the motion and a CSS-only
 * failsafe that hides it even if JavaScript never runs.
 *
 * The sequence (one 3.4s timeline, --dur-splash; the intro is done at 2.5s):
 *   0–0.9s   the cart is pushed from rest and rolls to a dead stop; its
 *            speed lines are tapered streaks whose length follows its speed
 *   0.9–1.6s a coin is tossed — it rises, tumbles three times and lands
 *            face-up in the basket, without a bounce
 *   1.5–2.5s a gold bloom and a glint across the coin, and the wordmark
 *            resolving out of a blur
 * Once the cart stops it never moves again: the coin is the highlight.
 * Physics keyframes are generated: scripts/generate-splash-keyframes.mts.
 */
export function SplashScreen() {
  const { cx, cy, r } = MARK.coin;
  return (
    <div id="splash" className="splash" aria-hidden="true">
      <div className="splash-stage">
        <svg className="splash-mark" viewBox="0 0 24 24" width="104" height="104" focusable="false">
          <defs>
            <clipPath id="splash-coin-clip">
              <circle cx={cx} cy={cy} r={r} />
            </clipPath>
            <linearGradient id="splash-taper-fade" gradientUnits="userSpaceOnUse" x1="-3" y1="0" x2="4" y2="0">
              <stop offset="0" stopColor="#fff" stopOpacity="0" />
              <stop offset="1" stopColor="#fff" />
            </linearGradient>
            <mask id="splash-taper" maskUnits="userSpaceOnUse" x="-12" y="0" width="18" height="24">
              <rect x="-12" y="0" width="18" height="24" fill="url(#splash-taper-fade)" />
            </mask>
            <linearGradient id="splash-band" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#fff" stopOpacity="0" />
              <stop offset="0.5" stopColor="#fff" stopOpacity="0.85" />
              <stop offset="1" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
            <radialGradient id="splash-glow-fill">
              <stop offset="0" style={{ stopColor: "var(--logo-gold)" }} stopOpacity="0.9" />
              <stop offset="0.45" style={{ stopColor: "var(--logo-gold-rim)" }} stopOpacity="0.35" />
              <stop offset="1" style={{ stopColor: "var(--logo-gold-rim)" }} stopOpacity="0" />
            </radialGradient>
          </defs>

          <g className="splash-cart">
            <g
              className="splash-trail"
              mask="url(#splash-taper)"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              opacity="0.42"
            >
              {MARK.lines.map((d) => (
                <path key={d} d={d} />
              ))}
            </g>
            <MarkCart />
          </g>

          <circle className="splash-glow" cx={cx} cy={cy} r="5.5" fill="url(#splash-glow-fill)" />

          <g className="splash-coin">
            <MarkCoin />
            <g clipPath="url(#splash-coin-clip)">
              <rect className="splash-glint" x="12.2" y="7" width="2.2" height="9" fill="url(#splash-band)" />
            </g>
          </g>
        </svg>
        <div className="splash-word">SuSeeOS</div>
      </div>
    </div>
  );
}
