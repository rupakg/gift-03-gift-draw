// Copy checks: the required secrecy sentence appears on every view, and the page never overclaims.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const SENTENCE = "Fun-grade secrecy: the organizer and anyone with the group link may be able to work out the pairings.";

test("the fun-grade secrecy sentence is on the setup, links and receiver views", () => {
  assert.equal(html.split(SENTENCE).length - 1, 3);
});
test("the page never claims the links are secure, encrypted or unbreakable", () => {
  const text = html.replace(/<[^>]+>/g, " ");
  for (const m of text.match(/[^.]*\b(secure|encrypt\w*|unbreakable|tamper-proof)\b[^.]*\./gi) ?? []) {
    assert.match(m, /\bnot\b/i, `claim without a negation: ${m.trim()}`);
  }
});
test("no external scripts, no server calls in the app code", () => {
  for (const f of ["app.js", "draw.js", "link.js", "art.js"]) {
    const src = readFileSync(new URL("../" + f, import.meta.url), "utf8");
    assert.ok(!/\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon|https?:\/\//.test(src), `${f} contains a network call or URL`);
  }
});
