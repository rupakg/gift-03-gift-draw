# Gift Draw (Gift 3)

![Gift Draw preview](og/og.png)

Draw names for a gift exchange. Add the names, say who should not draw whom, and get one private link per person. Free, MIT licensed, provided as-is.

Part of the Playing Santa: Gifts Unwrapped series. Find every gift at the [Gifting Apps Hub](https://playing-santa-hub.vercel.app/).

Try it: [Gift Draw](https://gift-03-gift-draw.vercel.app/)

**Fun-grade secrecy: the organizer may be able to work out the pairings.** Each link holds only its own person's pairing, lightly scrambled (not encrypted). Whoever runs the draw sees every link, and anyone who collects several links or reads the code can unscramble them. Use it for fun exchanges, not for anything that must stay secret.

## How to use

**Organizer**

1. Give the draw a name, then add everyone under **Who is taking part?** (2 to 30 people, one name each).
2. Add rules under **Who should not draw whom?** if you need them. Pick **Couple: neither draws the other** or **First cannot draw second**, choose the people and press **Add rule**. Nobody ever draws themselves.
3. Under **Details everyone sees**, add a **Budget** and a **Note** if you like.
4. Press **Draw names**. If no draw is possible, the app tells you which rule to relax and gives you a button to remove it.
5. Copy each person's private link and send it to that person only. Check the **How private is it?** note first.
6. Lost a link? Press **Show my links again** and the app rebuilds them from your last draw. Press **Draw again** for a fresh draw, or **Back to editing** to change the setup.

**Everyone else**

1. Open your link. You will see a wrapped box.
2. Press **Reveal who I drew** to see your person. Press it again to hide the name.
3. Keep it secret!

This is fun-grade secrecy: the organizer may be able to work out the pairings.

## Stack

Plain HTML, CSS and ES modules. No dependencies, no build step, no backend, no third-party scripts, no API keys. The pairing lives in the URL hash (never sent to a server). The organizer's draft, and the seed of the last draw, are kept in `localStorage` only (`giftdraw.draft.v1`) so a lost link can be fetched again; editing the setup clears the seed.

## Run it

```
python3 -m http.server 9003   # then open http://localhost:9003 (ES modules need http, not file://)
npm test                      # draw logic, link format, copy checks (node:test, Node 20+)
npm run lint
npm run build                 # repo check: LICENSE, README, disclaimer, no third-party scripts, key scan
node --experimental-websocket scripts/browser-check.mjs [screenshotDir]   # optional: needs Google Chrome; layout at 320/375/414/768, full draw-to-reveal path
```

## Secrecy design

1. The organizer enters names and rules; the draw runs in the organizer's browser.
2. The result is one link per person: `#gd1=<base64url( [salt, check, ...scrambled UTF-8 JSON] )>` where the JSON is `[1, title, budget, note, giver, receiver]`.
3. A link contains only its owner's name and the name they drew, plus the group's title, budget and note. No other name or pairing is in it (a test asserts this).
4. Scramble: each byte is XORed with a keystream seeded by a random one-byte salt, so names are not readable by eye and not plain base64. A one-byte checksum rejects damaged or edited links. This is obfuscation, not encryption, and the page says so.
5. The receiver sees a wrapped box and taps "Reveal who I drew" (and can hide it again), so a glance over the shoulder or an accidental open shows nothing.
6. The organizer is the fallback: if a link is lost, "Show my links again" rebuilds all links from the saved seed. Anyone with access to the organizer's browser can do the same.

Caps: 2 to 30 people, 30 characters per name, 50 title, 30 budget, 140 note, 60 rules, 2000-character hash (the longest possible link, with 4-byte emoji in every field, is under that). A typical link is under 120 characters.

## Rules and impossible draws

- Nobody draws themselves (always).
- Couple: neither draws the other. One way: A cannot draw B. Optional "No swaps": if A draws B, B does not draw A.
- A draw exists exactly when everyone can be matched to a different receiver. Without "No swaps" this is checked exactly (Kuhn's matching, with matching used to prune the random search so the draw never dead-ends). With "No swaps" a bounded randomized search is used; exhausting it proves the draw impossible, running out of budget reports "could not find one".
- When no draw exists the app names the stuck group ("Ana and Bo can only draw from Cy"), then the rule or rules to relax: any single rule that fixes it, or the smallest set found that fixes it together, each with a button to remove it. Two people with "No swaps" and two people with a couple rule are named as such.
- The draw is a pure function of (setup, seed). Draws are random, not perfectly uniform (the search picks the most constrained giver first); that is fine for a gift swap.

## Tests

`tests/draw.test.mjs`: 2, 3, 5, 20 and 30 people, couple exclusions, no swaps; draws checked against an independent brute-force enumerator (every valid draw appears, no invalid draw does) for 5 people; 300 random rule sets compared with brute force for "possible or not" and for "does relaxing what was named fix it"; one stuck person, one undrawable person, a stuck group; name parsing and caps. `tests/link.test.mjs`: a known vector computed independently in Python, all 255 salts, Unicode and script-like text, "no other name in a link", caps, edit detection. `tests/copy.test.mjs`: the secrecy sentence appears on all three views, no overclaiming, no network calls in app code. `scripts/browser-check.mjs`: headless Chrome path described above.

## Files

- `draw.js` pure logic (rules, matching, search, diagnosis); `link.js` link format; `art.js` SVG builders; `app.js` UI wiring; `styles.css`
- `shell.js`, `share.js`, `series-config.*`, `tokens/`, `scripts/check-repo.mjs`, `scripts/lint.mjs` come from the plain template (do not edit)
- `og/og.png` original Open Graph image (1200 x 630); its OG tags point at https://gift-03-gift-draw.vercel.app/

## Attributions

All graphics (gift tags, gift box, sparkles, Open Graph image) are original inline SVG or generated art; no third-party fonts, images or code. System fonts only.

## License

MIT, see `LICENSE`. Hosting: Vercel (`*.vercel.app`).
