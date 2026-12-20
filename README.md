# Plain template (HTML, CSS, JS)

Base for the plain-stack gift apps. No build step, no dependencies, no third-party scripts. MIT licensed.

## Use it

1. Copy this folder to `apps/gift-NN-<slug>/` (it is push-ready as its own repo).
2. In `index.html` set `data-gift="N"` on `<html>` (the gift number from `series-config.json`), set `data-skin` (`warm` or `utility`), replace `APP NAME` and the `REPLACE` text, and add your app markup inside `<main>`.
3. Put app logic in `app.js` (or new modules). Use token variables from `tokens/tokens.css`; never fork the token files.
4. Run locally: `python3 -m http.server 90NN` in this folder (NN = two-digit gift number, so 9001 for gift 1; the hub uses 9000), then open http://localhost:90NN (ES modules need http, not `file://`).
5. Checks: `npm run lint` and `npm run build` (the build step only runs the repo check: LICENSE, README, disclaimer plumbing, no third-party scripts, key-pattern scan).

## What is shared (do not edit the copies)

- `series-config.json` and `series-config.js`: series name, title pattern, disclaimer, license and hub URLs, the 16 gifts. Edit only `templates/series-config.json`, then run `python execution/scripts/holiday_sync_templates.py`.
- `tokens/`: tokens, motion primitives (`fx-fade-rise`, `fx-reveal`, `fx-sparkle`, `fx-ribbon`, `fx-confetti`) and `graphics.js` helpers. Frozen at end of Dec 14.
- `scripts/check-repo.mjs`: shared repo check, also run in CI.

## Shell

`shell.js` renders the header and footer from config: disclaimer, MIT link, "Gift N" badge (no total) and hub link. `share.js` provides the share button (Web Share API, copy-link fallback). Copy is never retyped per app.

## Data and "Data as of"

Put data in `data/*.json` with a `dataAsOf` field and call `loadData("name")` from `app.js`; the "Data as of" line fills itself.

## Open Graph

Per-app image slot: `og/og.png` (1200 x 630). Replace the `REPLACE_ME` host in `index.html` once the Vercel URL exists. Check the preview on the unlisted URL before release and never change the image afterwards.

## Motion

Animate `transform` and `opacity` only. Define animations inside `@media (prefers-reduced-motion: no-preference)`. See `tokens/motion.css`. No external assets.

## Security

`vercel.json` sets a strict Content-Security-Policy (self only), which also blocks accidental third-party scripts. Inline `<script>` is not allowed by it.

## Attributions

List any third-party art, fonts or code here (none by default).

## Responsive checklist

- [ ] Viewport meta (`width=device-width, initial-scale=1, viewport-fit=cover`) or Next.js `viewport` export present (enforced by `check-repo.mjs`).
- [ ] No horizontal scroll at 320 px wide; test 320, 375, 414, 768.
- [ ] Mobile-first CSS; breakpoints 360, 600, 900 px; fluid type and spacing from tokens.
- [ ] Tap targets at least 44x44 px (`--tap`); spacing between adjacent targets.
- [ ] Inputs at 16 px font-size minimum (no iOS zoom).
- [ ] `100dvh`, never `100vh`; safe-area insets respected (`--safe-*`).
- [ ] Canvas sized with `fitCanvas()` (devicePixelRatio); SVG uses viewBox and `width: 100%`.
- [ ] Every hover effect has a touch equivalent (`:active` or `:focus-visible`); use `@media (hover: hover)`.
- [ ] Print output unchanged.
- [ ] Checked on a real phone before release (not done by the foundation build).

## License

MIT, see `LICENSE`. Hosting: Vercel (`*.vercel.app`).
