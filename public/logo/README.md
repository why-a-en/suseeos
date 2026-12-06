# Assets

## Logo — authored for this system

No logo was supplied with the brief; this one was designed here, on request:
**a soft-bevel cart in motion carrying a struck gold coin.** Product moving,
money counted — the two things the tool exists to keep straight. Two short
motion strokes trail the cart at 42% opacity.

The basket is a solid capsule (3.6-unit corners on the 24 grid) with a circular
cut-out punched through it; the coin sits in that cut-out, so a ring of whatever
is behind the mark separates coin from basket on any surface. The handle curves
and runs into the basket's top-left corner, so cart and handle read as one shape.

**Materials.** The cart is one material lit from above: a three-stop vertical
gradient, a highlight along the basket's top edge, and a hub in each wheel —
porcelain on dark, graphite on light. The coin is the logo's only colour: struck
gold with a bevelled rim, a domed face, an embossed `$` and a specular highlight.
Gold is the same in both themes. In the app these come from the `--logo-*`
tokens (`src/styles/tokens/colors.css`) through `components/ui/logo-mark.tsx`;
the files below bake the same values in as hex.

The launch splash animates this mark part by part — see
`components/splash/splash-screen.tsx`.

| File | Use |
|---|---|
| `logo-mark-dark.svg` | Mark on dark surfaces (24×24 grid, scales freely) |
| `logo-mark-light.svg` | Mark on light surfaces |
| `logo-mark-mono.svg` | Single-colour `currentColor` mark, no gold, no shading. Stamps, embroidery, anywhere one ink is all you get |
| `logo-lockup-dark.svg` | Mark + wordmark, dark surfaces |
| `logo-lockup-light.svg` | Mark + wordmark, light surfaces |

**On the web, do not use the lockup files.** An `<img src="*.svg">` is an isolated
document and cannot see the page's webfonts, so the wordmark falls back to Helvetica.
Use `components/ui/logo.tsx` (or inline the same markup with HTML text) — it
draws the geometry inline, sets the wordmark in real Public Sans 800, and picks up the theme
automatically. The lockup SVGs are for contexts that rasterise them with fonts
resolved: print, decks, favicons, third-party uploads.

The mark files have no text and are safe as `<img>` anywhere.

### Rules

- Wordmark is **Public Sans 800**, 18px on the 24px grid, tracked `-0.7`. "OS"
  always takes `--accent-text`; "SuSee" always takes the ink colour. (It was
  Gloock; the serif was pulled from the system.) The system went fully
  monochrome after this rule was written — `--accent-text` is now the same
  value as ink in both themes (colors.css: "NOTHING in it carries a hue: not
  the accent...") — so "OS" and "SuSee" render identically today. The lockup
  SVGs used to hardcode a leftover pre-monochrome red (`#A6203A`) here that
  colors.css had already moved past; fixed to a flat fill matching ink,
  same as `components/ui/logo.tsx`'s live wordmark already did. If the
  system ever reintroduces a hued accent, update `--accent-text` and these
  two hex fills together — they don't derive from one source.
- Clear space on all sides = the coin's diameter, 5.7 units on the 24 grid.
- **Minimum mark size 16px**; minimum lockup width 120px (the lockup's own box is
  120×24 units — it widened from 116 when the wordmark went from "Mini POS" to
  "SuSeeOS"). Below that, mark alone.
- The coin is always gold and the cart never is. Don't tint the cart, don't
  flatten the coin to a single fill, and don't add colour anywhere else.
- Never fill the cut-out ring — the coin must always read as sitting *in* the
  basket, not printed on it.
  basket, not printed on it.
- Never add a container (app icons excepted), never rotate, never convert the solid basket to an
  outline, never place the lockup on a photograph, never remove the motion strokes.
- The `$` is a `<text>` glyph in Helvetica/Arial, not a path. Convert it to
  outlines before sending the files anywhere that may lack those faces.

## Iconography

Lucide v0.462.0, loaded from unpkg — a flagged substitution. See `readme.md`
§ICONOGRAPHY.

## App icons

`public/icons/*.png`, `public/apple-icon-*.png` and `src/app/favicon.ico` are
rasterised from the same mark with `rsvg-convert`: the `"any"` icons and the
favicon put the mark full-size on a dark rounded square (corner radius 21.5% of
the side); the maskable and Apple icons centre it at 62% of the side on a
full-bleed dark (or, for `apple-icon-light`, paper) ground. Re-render them all
together whenever the mark changes.
