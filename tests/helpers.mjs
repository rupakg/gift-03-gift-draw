// Shared test helpers: name makers and an independent brute-force enumerator (no code shared with draw.js).
export const people = (n) => Array.from({ length: n }, (_, i) => `P${i + 1}`);

/** All valid permutations by brute force, as arrays of receiver indexes. Only for n <= 8. */
export function bruteForce(names, rules, noSwaps) {
  const n = names.length, out = [];
  const bad = (a, b) => rules.some((r) => (r.a === a && r.b === b) || (r.type === "couple" && r.a === b && r.b === a));
  const perm = [], used = new Array(n).fill(false);
  (function rec(i) {
    if (i === n) {
      if (noSwaps && perm.some((j, k) => perm[j] === k)) return;
      out.push(perm.slice()); return;
    }
    for (let j = 0; j < n; j++) {
      if (used[j] || j === i || bad(names[i], names[j])) continue;
      used[j] = true; perm.push(j); rec(i + 1); perm.pop(); used[j] = false;
    }
  })(0);
  return out;
}
