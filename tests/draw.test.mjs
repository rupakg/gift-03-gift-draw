import test from "node:test";
import assert from "node:assert/strict";
import { draw, drawFromSeed, rngFromSeed, verifyPairs, parseNames, validateSetup, relaxSentence, NO_SWAPS, LIMITS } from "../draw.js";
import { people, bruteForce } from "./helpers.mjs";

const couple = (a, b) => ({ type: "couple", a, b });
const oneway = (a, b) => ({ type: "oneway", a, b });
const key = (pairs, names) => pairs.map((p) => names.indexOf(p.to)).join(",");

// ---------- the gate: 2, 3, 5 and 20 people, plus couple exclusions ----------
test("2 people: the only draw is each other, every time", () => {
  const names = people(2);
  for (let seed = 1; seed <= 50; seed++) {
    const r = drawFromSeed({ names }, seed);
    assert.equal(r.ok, true);
    assert.deepEqual(r.pairs, [{ from: "P1", to: "P2" }, { from: "P2", to: "P1" }]);
    assert.equal(verifyPairs({ names }, r.pairs), null);
  }
});
test("2 people + a couple rule: impossible, and the couple rule is named", () => {
  const setup = { names: people(2), rules: [couple("P1", "P2")] };
  const r = drawFromSeed(setup, 1);
  assert.equal(r.ok, false);
  assert.deepEqual(r.relax.ids, [0]);
  assert.match(relaxSentence(r), /P1 and P2 \(a couple\)/);
});
test("2 people + no swaps: impossible, 'no swaps' is the rule to relax", () => {
  const r = drawFromSeed({ names: people(2), noSwaps: true }, 1);
  assert.equal(r.ok, false);
  assert.equal(r.code, "no-swaps");
  assert.deepEqual(r.relax.ids, [NO_SWAPS]);
  assert.match(r.detail, /two people/);
});
test("3 people: both 3-cycles occur and nothing else; no swaps is automatic", () => {
  const names = people(3), seen = new Set();
  for (let seed = 1; seed <= 200; seed++) {
    const r = drawFromSeed({ names }, seed);
    assert.equal(verifyPairs({ names, noSwaps: true }, r.pairs), null);
    seen.add(key(r.pairs, names));
  }
  assert.deepEqual([...seen].sort(), ["1,2,0", "2,0,1"]);
});
test("3 people + one couple: impossible (two people would both have to draw the third), couple rule named", () => {
  const setup = { names: people(3), rules: [couple("P1", "P2")] };
  const r = drawFromSeed(setup, 7);
  assert.equal(r.ok, false);
  assert.equal(r.code, "stuck");
  assert.deepEqual(r.stuck.people.sort(), ["P1", "P2"]);
  assert.deepEqual(r.stuck.pool, ["P3"]);
  assert.deepEqual(r.relax, { kind: "any-one-of", ids: [0], labels: ["P1 and P2 (a couple): neither draws the other"] });
});
test("3 people + a one-way rule is still drawable and the rule is honoured", () => {
  const setup = { names: people(3), rules: [oneway("P1", "P2")] };
  for (let seed = 1; seed <= 50; seed++) {
    const r = drawFromSeed(setup, seed);
    assert.equal(r.ok, true);
    assert.deepEqual(r.pairs.find((p) => p.from === "P1"), { from: "P1", to: "P3" });
  }
});
test("5 people, two couples: draws match brute force exactly (valid set and full coverage)", () => {
  const names = people(5), rules = [couple("P1", "P2"), couple("P3", "P4")];
  const valid = new Set(bruteForce(names, rules, false).map((p) => p.join(",")));
  assert.ok(valid.size > 5);
  const seen = new Set();
  for (let seed = 1; seed <= 4000; seed++) {
    const r = drawFromSeed({ names, rules }, seed);
    assert.equal(r.ok, true);
    assert.equal(verifyPairs({ names, rules }, r.pairs), null);
    const k = key(r.pairs, names);
    assert.ok(valid.has(k), `draw ${k} is not in the brute-force set`);
    seen.add(k);
  }
  assert.equal(seen.size, valid.size, "every valid draw should show up in 4000 seeds");
});
test("5 people, two couples, no swaps: matches brute force with swaps removed", () => {
  const names = people(5), rules = [couple("P1", "P2"), couple("P3", "P4")];
  const valid = new Set(bruteForce(names, rules, true).map((p) => p.join(",")));
  const seen = new Set();
  for (let seed = 1; seed <= 3000; seed++) {
    const r = drawFromSeed({ names, rules, noSwaps: true }, seed);
    assert.equal(r.ok, true);
    const k = key(r.pairs, names);
    assert.ok(valid.has(k));
    seen.add(k);
  }
  assert.equal(seen.size, valid.size);
});
test("5 people, every person in a couple pair with 2 couples plus a loner: counts agree with brute force on rule combos", () => {
  const names = people(5);
  const cases = [[], [oneway("P1", "P2")], [couple("P1", "P2")], [couple("P1", "P2"), couple("P2", "P3"), couple("P4", "P5")]];
  for (const rules of cases) for (const noSwaps of [false, true]) {
    const expected = bruteForce(names, rules, noSwaps).length;
    const r = drawFromSeed({ names, rules, noSwaps }, 3);
    assert.equal(r.ok, expected > 0, `rules=${rules.length} noSwaps=${noSwaps} expected ${expected}`);
  }
});
test("20 people, 10 couples (everyone is in one): 500 draws all valid", () => {
  const names = people(20), rules = [];
  for (let i = 0; i < 20; i += 2) rules.push(couple(names[i], names[i + 1]));
  for (let seed = 1; seed <= 500; seed++) {
    const r = drawFromSeed({ names, rules }, seed);
    assert.equal(r.ok, true);
    assert.equal(verifyPairs({ names, rules }, r.pairs), null);
  }
});
test("20 people, 10 couples, no swaps: 200 draws all valid", () => {
  const names = people(20), rules = [];
  for (let i = 0; i < 20; i += 2) rules.push(couple(names[i], names[i + 1]));
  for (let seed = 1; seed <= 200; seed++) {
    const r = drawFromSeed({ names, rules, noSwaps: true }, seed);
    assert.equal(r.ok, true);
    assert.equal(verifyPairs({ names, rules, noSwaps: true }, r.pairs), null);
  }
});
test("20 people, no rules: nobody draws themselves and the result is one-to-one", () => {
  const names = people(20);
  for (let seed = 1; seed <= 300; seed++) assert.equal(verifyPairs({ names }, drawFromSeed({ names }, seed).pairs), null);
});
test("30 people (the cap) with 15 couples and no swaps finishes quickly", () => {
  const names = people(30), rules = [];
  for (let i = 0; i < 30; i += 2) rules.push(couple(names[i], names[i + 1]));
  const t = Date.now();
  const r = drawFromSeed({ names, rules, noSwaps: true }, 99);
  assert.equal(r.ok, true);
  assert.ok(Date.now() - t < 3000, "took " + (Date.now() - t) + " ms");
});

// ---------- impossible sets name the rule ----------
test("one person who may not draw anyone: that person is named, any of their rules fixes it", () => {
  const names = ["Ana", "Bo", "Cy", "Di"];
  const rules = [oneway("Ana", "Bo"), oneway("Ana", "Cy"), oneway("Ana", "Di")];
  const r = drawFromSeed({ names, rules }, 1);
  assert.equal(r.ok, false);
  assert.equal(r.detail, "Ana has nobody left to draw.");
  assert.deepEqual(r.relax.ids, [0, 1, 2]);
  assert.equal(relaxSentence(r).startsWith("Relax any one of these rules: Ana cannot draw Bo"), true);
});
test("nobody may draw one person: receiver side is named", () => {
  const names = ["Ana", "Bo", "Cy", "Di"];
  const rules = [oneway("Bo", "Ana"), oneway("Cy", "Ana"), oneway("Di", "Ana")];
  const r = drawFromSeed({ names, rules }, 1);
  assert.equal(r.ok, false);
  assert.equal(r.detail, "Nobody can draw Ana.");
  assert.deepEqual(r.relax.ids, [0, 1, 2]);
});
test("a group stuck together: 3 people who can only draw 2", () => {
  const names = people(6);
  // P1,P2,P3 may only draw P4 or P5 (P6 and each other excluded)
  const rules = [];
  for (const a of ["P1", "P2", "P3"]) for (const b of ["P1", "P2", "P3", "P6"]) if (a !== b) rules.push(oneway(a, b));
  const r = drawFromSeed({ names, rules }, 1);
  assert.equal(r.ok, false);
  assert.deepEqual(r.stuck.people, ["P1", "P2", "P3"]);
  assert.deepEqual(r.stuck.pool, ["P4", "P5"]);
  assert.match(r.detail, /3 people, 2 choices/);
});
test("relaxing exactly what the message names always makes the draw possible (random rule sets)", () => {
  let failures = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const rng = rngFromSeed(seed * 7919);
    const n = 3 + Math.floor(rng() * 5), names = people(n), rules = [];
    const k = 1 + Math.floor(rng() * (n * 2));
    for (let i = 0; i < k; i++) {
      const a = names[Math.floor(rng() * n)], b = names[Math.floor(rng() * n)];
      if (a !== b) rules.push(rng() < 0.5 ? couple(a, b) : oneway(a, b));
    }
    const noSwaps = rng() < 0.4;
    const setup = { names, rules, noSwaps };
    const r = drawFromSeed(setup, seed);
    const exists = bruteForce(names, rules, noSwaps).length > 0;
    assert.equal(r.ok, exists, `seed ${seed}: draw() says ${r.ok}, brute force says ${exists}`);
    if (r.ok) continue;
    failures++;
    const drop = new Set(r.relax.ids);
    const relaxed = { names, noSwaps: noSwaps && !drop.has(NO_SWAPS), rules: rules.filter((_, i) => r.relax.kind === "any-one-of" ? true : !drop.has(i)) };
    if (r.relax.kind === "any-one-of") {
      for (const id of r.relax.ids) {
        const one = { names, noSwaps: noSwaps && id !== NO_SWAPS, rules: rules.filter((_, i) => i !== id) };
        assert.ok(bruteForce(names, one.rules, one.noSwaps).length > 0, `seed ${seed}: relaxing ${id} should help`);
      }
    } else {
      assert.ok(bruteForce(names, relaxed.rules, relaxed.noSwaps).length > 0, `seed ${seed}: relaxing all named rules should help`);
    }
  }
  assert.ok(failures > 30, "the random sets should include plenty of impossible cases (saw " + failures + ")");
});

// ---------- determinism and input checks ----------
test("same setup and seed give the same draw; different seeds vary", () => {
  const setup = { names: people(8), rules: [couple("P1", "P2")] };
  assert.deepEqual(drawFromSeed(setup, 42), drawFromSeed(setup, 42));
  const keys = new Set(Array.from({ length: 30 }, (_, s) => key(drawFromSeed(setup, s + 1).pairs, setup.names)));
  assert.ok(keys.size > 20);
});
test("parseNames: lines, commas, spacing, duplicates, caps", () => {
  assert.deepEqual(parseNames("Ana\n  Bo  ,Cy;\n\nDi ").names, ["Ana", "Bo", "Cy", "Di"]);
  assert.match(parseNames("Ana\nana").errors[0], /appears twice/);
  assert.match(parseNames("x".repeat(31) + "\nBo").errors[0], /longer than 30/);
  assert.match(parseNames(Array.from({ length: 31 }, (_, i) => "N" + i).join("\n")).errors[0], /At most 30/);
  assert.deepEqual(parseNames("A‮b\u0000c").names, ["A b c"]); // control and bidi marks become spaces
  assert.deepEqual(parseNames("Zoë\nZOË").errors.length, 1);
});
test("validateSetup: too few people, rule naming a missing person, rule naming one person twice", () => {
  assert.match(validateSetup({ names: ["A"] })[0], /at least 2/);
  assert.match(validateSetup({ names: ["A", "B"], rules: [couple("A", "Z")] })[0], /not in the list/);
  assert.match(validateSetup({ names: ["A", "B"], rules: [couple("A", "A")] })[0], /twice/);
  assert.equal(drawFromSeed({ names: ["A"] }, 1).ok, false);
});
test("limits are what the README says", () => {
  assert.deepEqual({ ...LIMITS }, { minPeople: 2, maxPeople: 30, maxName: 30, maxTitle: 50, maxBudget: 30, maxNote: 140, maxRules: 60 });
});
