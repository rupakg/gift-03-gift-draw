// Gift Draw: pure logic (no DOM), shared by the browser and the Node tests.
//
// DESIGN (written first, see README "Secrecy design"):
//  - The organizer types names and optional rules. The draw runs in the organizer's browser.
//  - Rules: nobody draws themselves (always); "couple" = neither draws the other; "oneway" = A cannot
//    draw B; optional global "no swaps" = if A draws B then B does not draw A.
//  - The result is one private link per person (link.js). A link holds only that person's own
//    pairing, lightly scrambled. Fun-grade secrecy, not security.
//  - A draw exists exactly when a perfect matching exists (givers to receivers over the allowed pairs).
//    Without "no swaps" that is checked exactly with Kuhn's algorithm. With "no swaps" a bounded
//    randomized search is used: if it exhausts the search space the draw is proven impossible; if it
//    runs out of budget it is reported as "could not find one".
//  - When no draw exists we do not just say "impossible": we find the group that is stuck (a Hall
//    violator), then the rule(s) that, if relaxed, make a draw possible, and say so in plain words.
//  - Randomness is injected (a seeded PRNG in tests, crypto in the browser). The draw is a pure function
//    of (setup, seed), so the organizer page can rebuild the links after a reload from the saved seed.

export const LIMITS = Object.freeze({
  minPeople: 2, maxPeople: 30, maxName: 30, maxTitle: 50, maxBudget: 30, maxNote: 140, maxRules: 60,
});

const DRAW_BUDGET = 20000;     // search nodes for an actual draw with "no swaps"
const DIAGNOSE_BUDGET = 4000;  // search nodes per feasibility probe while diagnosing

// ---------- text helpers ----------
// Strip control and bidirectional-override characters, collapse whitespace, trim.
export function cleanText(s) {
  return String(s ?? "")
    .replace(/[\u0000-\u001F\u007F-\u009F؜‎‏‪-‮⁦-⁩]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
export const charCount = (s) => [...String(s)].length;
const keyOf = (s) => s.normalize("NFC").toLocaleLowerCase("en-US");

/** Split a pasted list (one per line; commas and semicolons also separate). Returns { names, errors }. */
export function parseNames(text) {
  const errors = [];
  const names = [];
  const seen = new Map();
  for (const raw of String(text ?? "").split(/[\n\r,;]+/)) {
    const name = cleanText(raw);
    if (!name) continue;
    if (charCount(name) > LIMITS.maxName) { errors.push(`"${[...name].slice(0, 12).join("")}..." is longer than ${LIMITS.maxName} characters.`); continue; }
    const k = keyOf(name);
    if (seen.has(k)) { errors.push(`"${name}" appears twice. Give each person a different name, for example "${name} B".`); continue; }
    seen.set(k, true);
    names.push(name);
  }
  if (names.length > LIMITS.maxPeople) errors.push(`At most ${LIMITS.maxPeople} people (you have ${names.length}).`);
  return { names, errors };
}

// ---------- rules ----------
// rule = { type: "couple" | "oneway", a: name, b: name }. Rule ids are array indexes; the global option is the id "noSwaps".
export function ruleLabel(rule) {
  return rule.type === "couple"
    ? `${rule.a} and ${rule.b} (a couple): neither draws the other`
    : `${rule.a} cannot draw ${rule.b}`;
}
function ruleExcludes(rule, from, to) {
  if (rule.type === "couple") return (rule.a === from && rule.b === to) || (rule.b === from && rule.a === to);
  return rule.a === from && rule.b === to;
}
export const NO_SWAPS = "noSwaps";
export const NO_SWAPS_LABEL = "No swaps: if one person draws another, that person does not draw them back";

/** Check names and rules together. Returns [] when fine, otherwise plain-language problems. */
export function validateSetup({ names, rules = [] }) {
  const problems = [];
  if (names.length < LIMITS.minPeople) problems.push(`Add at least ${LIMITS.minPeople} names.`);
  if (names.length > LIMITS.maxPeople) problems.push(`At most ${LIMITS.maxPeople} people.`);
  if (rules.length > LIMITS.maxRules) problems.push(`At most ${LIMITS.maxRules} rules.`);
  const have = new Set(names);
  rules.forEach((r, i) => {
    if (r.type !== "couple" && r.type !== "oneway") problems.push(`Rule ${i + 1} has an unknown type.`);
    if (!have.has(r.a) || !have.has(r.b)) problems.push(`A rule mentions a name that is not in the list (${ruleLabel(r)}). Remove the rule or fix the name.`);
    else if (r.a === r.b) problems.push(`A rule names ${r.a} twice.`);
  });
  return problems;
}

function allowedMatrix(names, rules, skip = new Set()) {
  const n = names.length;
  const A = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => i !== j));
  rules.forEach((r, id) => {
    if (skip.has(id)) return;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (A[i][j] && ruleExcludes(r, names[i], names[j])) A[i][j] = false;
  });
  return A;
}

// ---------- matching (Kuhn) ----------
// Maximum matching of the free givers to the free receivers over allowed edges A.
function matching(A, freeG, freeR) {
  const matchR = new Map(); // receiver -> giver
  const rOk = new Set(freeR);
  const tryGive = (g, seen) => {
    for (const r of freeR) {
      if (!A[g][r] || seen.has(r)) continue;
      seen.add(r);
      if (!matchR.has(r) || tryGive(matchR.get(r), seen)) { matchR.set(r, g); return true; }
    }
    return false;
  };
  let size = 0;
  const unmatched = [];
  for (const g of freeG) { if (tryGive(g, new Set())) size++; else unmatched.push(g); }
  return { size, matchR, unmatched, rOk };
}
const range = (n) => Array.from({ length: n }, (_, i) => i);
const transpose = (A) => A.map((_, i) => A.map((row) => row[i]));

// ---------- randomness ----------
/** Small seeded PRNG (mulberry32). Returns a function giving floats in [0, 1). */
export function rngFromSeed(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffled(arr, rng) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// ---------- search ----------
// Returns { found: number[]|null, exhausted: boolean }. exhausted=true with found=null means proven impossible.
function search(A0, noSwaps, rng, budget) {
  const n = A0.length;
  const A = A0.map((r) => r.slice());
  const to = new Array(n).fill(-1);
  const usedR = new Array(n).fill(false);
  let nodes = 0, complete = true;
  const free = () => ({ g: range(n).filter((i) => to[i] === -1), r: range(n).filter((j) => !usedR[j]) });
  const canFinish = () => { const f = free(); return matching(A, f.g, f.r).size === f.g.length; };
  if (!canFinish()) return { found: null, exhausted: true };
  function rec(done) {
    if (done === n) return true;
    if (++nodes > budget) { complete = false; return false; }
    // most constrained giver first (ties broken at random)
    let best = -1, bestOpts = null, bestCount = Infinity;
    for (const i of shuffled(range(n), rng)) {
      if (to[i] !== -1) continue;
      const opts = range(n).filter((j) => !usedR[j] && A[i][j]);
      if (opts.length < bestCount) { best = i; bestOpts = opts; bestCount = opts.length; }
    }
    for (const j of shuffled(bestOpts, rng)) {
      to[best] = j; usedR[j] = true;
      const cleared = noSwaps && A[j][best];
      if (cleared) A[j][best] = false;
      if (canFinish() && rec(done + 1)) return true;
      if (cleared) A[j][best] = true;
      to[best] = -1; usedR[j] = false;
      if (!complete) return false;
    }
    return false;
  }
  const ok = rec(0);
  return ok ? { found: to.slice(), exhausted: true } : { found: null, exhausted: complete };
}

// 'yes' | 'no' | 'unknown'
function drawable(names, rules, noSwaps, skipIds) {
  const skip = new Set(skipIds.filter((id) => id !== NO_SWAPS));
  const swaps = noSwaps && !skipIds.includes(NO_SWAPS);
  const A = allowedMatrix(names, rules, skip);
  const r = search(A, swaps, rngFromSeed(12345), DIAGNOSE_BUDGET);
  return r.found ? "yes" : r.exhausted ? "no" : "unknown";
}

// ---------- the draw ----------
/**
 * setup = { names, rules, noSwaps }. rng is a () => [0,1) function.
 * Success: { ok: true, pairs: [{ from, to }] } in the order of `names`.
 * Failure: { ok: false, code, message, ... } (see explain()).
 */
export function draw(setup, rng) {
  const { names, rules = [], noSwaps = false } = setup;
  const problems = validateSetup({ names, rules });
  if (problems.length) return { ok: false, code: "invalid", message: problems[0], problems };
  const A = allowedMatrix(names, rules);
  const r = search(A, noSwaps, rng, DRAW_BUDGET);
  if (r.found) return { ok: true, pairs: r.found.map((j, i) => ({ from: names[i], to: names[j] })) };
  return diagnose(setup, r.exhausted);
}
export const drawFromSeed = (setup, seed) => draw(setup, rngFromSeed(seed));

// ---------- diagnosis: name the stuck group and the rule(s) to relax ----------
function hallViolator(A) {
  const n = A.length;
  const side = (M) => {
    const m = matching(M, range(n), range(n));
    if (!m.unmatched.length) return null;
    const giverOf = m.matchR; // receiver -> giver
    const S = new Set([m.unmatched[0]]), R = new Set();
    const queue = [m.unmatched[0]];
    while (queue.length) {
      const g = queue.shift();
      for (let r = 0; r < n; r++) {
        if (!M[g][r] || R.has(r)) continue;
        R.add(r);
        const g2 = giverOf.get(r);
        if (g2 !== undefined && !S.has(g2)) { S.add(g2); queue.push(g2); }
      }
    }
    return { stuck: [...S].sort((a, b) => a - b), pool: [...R].sort((a, b) => a - b) };
  };
  const giverSide = side(A);
  const recvSide = side(transpose(A));
  if (!giverSide) return null;
  if (recvSide && recvSide.stuck.length < giverSide.stuck.length) return { side: "receivers", ...recvSide };
  return { side: "givers", ...giverSide };
}

function diagnose(setup, exhausted) {
  const { names, rules = [], noSwaps = false } = setup;
  const n = names.length;
  const A = allowedMatrix(names, rules);
  const hv = hallViolator(A);
  const ids = rules.map((_, i) => i);
  const all = noSwaps ? [...ids, NO_SWAPS] : ids;

  // Which rules touch the stuck group? Those are the best candidates to relax.
  const involved = (id) => {
    if (id === NO_SWAPS) return !hv;
    if (!hv) return false;
    const stuck = new Set(hv.stuck), pool = new Set(hv.pool);
    for (const s of stuck) for (let o = 0; o < n; o++) {
      if (o === s) continue;
      const [g, r] = hv.side === "givers" ? [s, o] : [o, s];
      const inPool = hv.side === "givers" ? pool.has(o) : pool.has(o);
      if (!inPool && ruleExcludes(rules[id], names[g], names[r])) return true;
    }
    return false;
  };

  let relax = { kind: "any-one-of", ids: all.filter((id) => drawable(names, rules, noSwaps, [id]) === "yes") };
  if (!relax.ids.length) {
    const order = [...all.filter(involved), ...all.filter((id) => !involved(id))];
    const removed = [];
    for (const id of order) { removed.push(id); if (drawable(names, rules, noSwaps, removed) === "yes") break; }
    // drop any rule that turned out not to be needed
    for (const id of [...removed]) {
      const rest = removed.filter((x) => x !== id);
      if (rest.length && drawable(names, rules, noSwaps, rest) === "yes") removed.splice(removed.indexOf(id), 1);
    }
    relax = { kind: "all-of", ids: removed };
  }

  const list = (xs) => xs.length <= 2 ? xs.join(" and ") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
  let headline, detail;
  if (hv) {
    const S = hv.stuck.map((i) => names[i]), P = hv.pool.map((i) => names[i]);
    headline = "No draw is possible with these rules.";
    if (hv.side === "givers") {
      detail = S.length === 1
        ? `${S[0]} has nobody left to draw.`
        : `${list(S)} can only draw from ${P.length ? list(P) : "nobody"} (${S.length} people, ${P.length} choice${P.length === 1 ? "" : "s"}), so someone would be left without a name.`;
    } else {
      detail = S.length === 1
        ? `Nobody can draw ${S[0]}.`
        : `${list(S)} can only be drawn by ${P.length ? list(P) : "nobody"} (${S.length} people, ${P.length} drawer${P.length === 1 ? "" : "s"}), so someone would go undrawn.`;
    }
  } else if (exhausted) {
    headline = "No draw is possible with these rules.";
    detail = n === 2
      ? "With two people, each can only draw the other, so \"no swaps\" cannot work."
      : "Every way of giving everyone a name has two people drawing each other, which \"no swaps\" does not allow.";
  } else {
    headline = "Could not find a draw with these rules.";
    detail = "A draw may exist, but the search ran out of time. Relaxing a rule will make it quick.";
  }
  const labelOf = (id) => id === NO_SWAPS ? NO_SWAPS_LABEL : ruleLabel(rules[id]);
  return {
    ok: false, code: hv ? "stuck" : exhausted ? "no-swaps" : "gave-up", message: `${headline} ${detail}`, headline, detail,
    stuck: hv ? { side: hv.side, people: hv.stuck.map((i) => names[i]), pool: hv.pool.map((i) => names[i]) } : null,
    relax: { kind: relax.kind, ids: relax.ids, labels: relax.ids.map(labelOf) },
  };
}

/** One sentence naming what to relax. */
export function relaxSentence(failure) {
  const { kind, labels } = failure.relax;
  if (!labels.length) return "";
  if (kind === "any-one-of") return labels.length === 1 ? `Relax this rule: ${labels[0]}.` : `Relax any one of these rules: ${labels.join("; ")}.`;
  return `Relax these ${labels.length} rules together: ${labels.join("; ")}.`;
}

/** Re-check a finished draw against the setup (used by tests and as a runtime assertion). */
export function verifyPairs(setup, pairs) {
  const { names, rules = [], noSwaps = false } = setup;
  if (pairs.length !== names.length) return "wrong number of pairs";
  const givers = new Set(), receivers = new Set(), map = new Map();
  for (const { from, to } of pairs) {
    if (from === to) return `${from} drew themselves`;
    if (givers.has(from)) return `${from} gives twice`;
    if (receivers.has(to)) return `${to} is drawn twice`;
    givers.add(from); receivers.add(to); map.set(from, to);
    if (rules.some((r) => ruleExcludes(r, from, to))) return `${from} drew ${to}, which a rule forbids`;
  }
  if (!names.every((nm) => givers.has(nm) && receivers.has(nm))) return "someone is missing";
  if (noSwaps) for (const [a, b] of map) if (map.get(b) === a) return `${a} and ${b} swapped`;
  return null;
}
