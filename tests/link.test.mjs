import test from "node:test";
import assert from "node:assert/strict";
import { encodeLink, decodeLink, MAX_HASH } from "../link.js";
import { drawFromSeed } from "../draw.js";
import { people } from "./helpers.mjs";

const b64 = (s) => Buffer.from(s, "utf8").toString("base64").replace(/=+$/, "");

test("known vector (computed independently in Python, salt 77)", () => {
  const h = encodeLink({ title: "Office Draw", budget: "About 20", note: "Wrap by Fri", giver: "Zoë", receiver: "Sam" }, 77);
  assert.equal(h, "gd1=TfKy0k9sU9xy77kimD4HoHNoRiDGj0UjwVNj69sC7yV00ZB-nms18As3i-qww2ZNqV6NzoMV3IEM");
  assert.deepEqual(decodeLink("#" + h), { ok: true, data: { title: "Office Draw", budget: "About 20", note: "Wrap by Fri", giver: "Zoë", receiver: "Sam" } });
});
test("round trips for ASCII, accents, CJK, emoji, quotes and script-like text", () => {
  for (const [giver, receiver] of [["Pat", "Sam"], ["Zoë", "Ångström"], ["李雷", "韩梅梅"], ["Gran 🎅", "Pop 🎄"], ['a"b', "c\\d"], ["<img src=x onerror=alert(1)>", "<script>x</script>"]]) {
    const r = decodeLink(encodeLink({ title: "T", giver, receiver }));
    assert.equal(r.ok, true);
    assert.equal(r.data.giver, giver);
    assert.equal(r.data.receiver, receiver);
  }
});
test("any salt from 1 to 255 round trips", () => {
  for (let s = 1; s <= 255; s++) assert.equal(decodeLink(encodeLink({ giver: "A", receiver: "B" }, s)).data.receiver, "B");
});
test("the receiver's name is not readable: not in plain base64, not as UTF-8 text", () => {
  for (let s = 1; s <= 255; s += 7) {
    const h = encodeLink({ giver: "Katherine", receiver: "Bartholomew" }, s);
    assert.ok(!h.includes("Bartholomew") && !h.includes(b64("Bartholomew")) && !h.includes(b64("Bartholomew").replace(/\+/g, "-").replace(/\//g, "_")));
    assert.ok(!Buffer.from(h.slice(4), "base64url").toString("latin1").includes("Bartholomew"));
  }
});
test("one link carries only its own pairing: no other name appears in it (draw of 5)", () => {
  const names = ["Alexandra", "Benedict", "Charlotte", "Dominique", "Evangeline"];
  const r = drawFromSeed({ names }, 11);
  for (const { from, to } of r.pairs) {
    const d = decodeLink(encodeLink({ title: "T", giver: from, receiver: to }, 5)).data;
    const text = JSON.stringify(d);
    assert.equal(d.giver, from); assert.equal(d.receiver, to);
    for (const other of names.filter((x) => x !== from && x !== to)) assert.ok(!text.includes(other));
  }
});
test("caps are enforced on encode", () => {
  assert.throws(() => encodeLink({ giver: "x".repeat(31), receiver: "B" }));
  assert.throws(() => encodeLink({ giver: "A", receiver: "B", title: "x".repeat(51) }));
  assert.throws(() => encodeLink({ giver: "A", receiver: "B", budget: "x".repeat(31) }));
  assert.throws(() => encodeLink({ giver: "A", receiver: "B", note: "x".repeat(141) }));
  assert.throws(() => encodeLink({ giver: "", receiver: "B" }));
  assert.doesNotThrow(() => encodeLink({ giver: "x".repeat(30), receiver: "y".repeat(30), title: "t".repeat(50), budget: "b".repeat(30), note: "n".repeat(140) }));
});
test("the worst-case link is far below the hash cap, and 4-byte emoji at every cap still fits", () => {
  const h = encodeLink({ giver: "🎅".repeat(30), receiver: "🎄".repeat(30), title: "🎁".repeat(50), budget: "💸".repeat(30), note: "✨".repeat(140) });
  assert.ok(h.length <= MAX_HASH, "length " + h.length);
  assert.equal(decodeLink(h).ok, true);
});
test("typical link is short", () => {
  assert.ok(encodeLink({ title: "Family 2026", budget: "$25", giver: "Grandma", receiver: "Auntie Rose" }).length < 120);
});
test("damaged, edited, truncated and foreign links are rejected, never half-shown", () => {
  const h = encodeLink({ title: "T", giver: "Pat", receiver: "Sam" }, 9);
  assert.equal(decodeLink("#nope").ok, false);
  assert.equal(decodeLink("").ok, false);
  assert.equal(decodeLink("#gd1=").ok, false);
  assert.equal(decodeLink("#gd2=" + h.slice(4)).ok, false);
  assert.equal(decodeLink(h.slice(0, -3)).ok, false);
  assert.equal(decodeLink(h + "AAAA").ok, false);
  assert.equal(decodeLink("#gd1=" + "A".repeat(2000)).ok, false);
  assert.equal(decodeLink("#gd1=@@@@").ok, false);
  const body = h.slice(4);
  let rejected = 0, total = 0;
  for (let i = 0; i < body.length; i++) {
    const flipped = body.slice(0, i) + (body[i] === "A" ? "B" : "A") + body.slice(i + 1);
    total++;
    const r = decodeLink("gd1=" + flipped);
    if (!r.ok) rejected++;
    else assert.notDeepEqual(r.data, { title: "T", budget: "", note: "", giver: "Pat", receiver: "Sam" }, "an edit must change the meaning or be rejected");
  }
  assert.ok(rejected / total > 0.9, `only ${rejected}/${total} edits were rejected`);
});
test("hand-crafted payload with the wrong shape is rejected", () => {
  // valid scramble and checksum is hard to forge by hand; a plain JSON string is not a link
  assert.equal(decodeLink("gd1=" + Buffer.from('[1,"a","b","c","d","e"]').toString("base64url")).ok, false);
});
