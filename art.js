// Original inline SVG for Gift Draw. Static strings built from numbers only (no user text).
// Animation lives in styles.css and is skipped under prefers-reduced-motion.

/** Three gift tags swinging from a ribbon: the "names in the hat" hero. Decorative. */
export function tagsSVG() {
  const tag = (x, i, cls) => `<g class="tag tag-${i}" style="--i:${i}">
<g class="tag-swing" style="transform-origin:${x}px 14px"><path d="M${x} 14 L${x - 2} 36" stroke="var(--text)" stroke-width="1.4" opacity="0.5" fill="none"/>
<path d="M${x - 26} 44 L${x - 14} 34 H${x + 26} a6 6 0 0 1 6 6 V86 a6 6 0 0 1 -6 6 H${x - 20} a6 6 0 0 1 -6 -6 Z" class="${cls}"/>
<circle cx="${x - 14}" cy="43" r="3" fill="var(--bg)"/>
<text x="${x + 4}" y="74" text-anchor="middle" font-size="28" font-weight="700" fill="var(--on-accent)" font-family="var(--font-serif)">?</text></g></g>`;
  return `<svg class="tags-svg" viewBox="0 0 300 100" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
<path d="M6 12 Q150 26 294 12" fill="none" stroke="var(--text)" stroke-width="2" opacity="0.5"/>
${tag(60, 0, "tag-red")}${tag(150, 1, "tag-green")}${tag(240, 2, "tag-gold")}</svg>`;
}

/** A wrapped box with a lid that lifts when the wrapper gets class "is-open". Decorative. */
export function giftBoxSVG() {
  return `<svg class="box-svg" viewBox="0 0 200 190" aria-hidden="true" focusable="false">
<ellipse cx="100" cy="181" rx="78" ry="7" fill="var(--text)" opacity="0.12"/>
<g class="box-body"><rect x="30" y="78" width="140" height="98" rx="8" class="b-body"/>
<rect x="90" y="78" width="20" height="98" class="b-ribbon"/></g>
<g class="box-lid"><rect x="22" y="52" width="156" height="30" rx="8" class="b-lid"/>
<rect x="90" y="52" width="20" height="30" class="b-ribbon"/>
<g class="b-ribbon"><path d="M100 52 C 70 18 38 28 54 48 C 64 58 88 54 100 52Z"/><path d="M100 52 C 130 18 162 28 146 48 C 136 58 112 54 100 52Z"/></g>
<circle cx="100" cy="52" r="8" class="b-knot"/></g>
</svg>`;
}
