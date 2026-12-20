// Gift Draw: the private link for one person. Pure logic, no DOM.
//
// FORMAT
//   #gd1=<base64url( [salt, check, ...scrambled UTF-8 JSON bytes] )>
//   JSON = [1, title, budget, note, giver, receiver]
//
// The link holds ONLY this person's pairing (their name and the name they drew) plus the group's
// title, budget and note. It does not contain anyone else's name or pairing.
//
// SCRAMBLE (not encryption): each JSON byte is XORed with a keystream seeded by a random one-byte
// salt, so the names are not readable by eye and not plain base64. Anyone with the code (it is
// public) can unscramble a link. That is the "fun-grade secrecy" promise, and the UI says so.
// `check` is a one-byte checksum of the plain bytes, so a damaged or hand-edited link is rejected.
import { LIMITS, cleanText, charCount } from "./draw.js";

export const PREFIX = "gd1=";
export const MAX_HASH = 2000;
export const FORMAT_VERSION = 1;

const enc = new TextEncoder();
const dec = new TextDecoder("utf-8", { fatal: true });

function keystream(salt, length) {
  let s = Math.imul(salt, 0x9E3779B1) >>> 0 || 0x1234567;
  const out = new Uint8Array(length);
  for (let i = 0; i < length; i++) {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    out[i] = s & 255;
  }
  return out;
}
function checksum(bytes) { // FNV-1a folded to one byte
  let h = 0x811C9DC5;
  for (const b of bytes) { h ^= b; h = Math.imul(h, 0x01000193) >>> 0; }
  return (h ^ (h >>> 8) ^ (h >>> 16) ^ (h >>> 24)) & 255;
}
function toB64Url(bytes) {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromB64Url(s) {
  if (!/^[A-Za-z0-9_-]*$/.test(s) || s.length % 4 === 1) throw new Error("bad base64");
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

const FIELD_CAPS = [["title", LIMITS.maxTitle], ["budget", LIMITS.maxBudget], ["note", LIMITS.maxNote], ["giver", LIMITS.maxName], ["receiver", LIMITS.maxName]];

/** Build the hash string (without the leading "#"). `salt` is optional (1..255) so tests can pin it. */
export function encodeLink({ title = "", budget = "", note = "", giver, receiver }, salt) {
  const f = { title: cleanText(title), budget: cleanText(budget), note: cleanText(note), giver: cleanText(giver), receiver: cleanText(receiver) };
  if (!f.giver || !f.receiver) throw new Error("A link needs a giver and a receiver.");
  for (const [k, cap] of FIELD_CAPS) if (charCount(f[k]) > cap) throw new Error(`${k} is longer than ${cap} characters.`);
  if (salt === undefined) salt = 1 + (crypto.getRandomValues(new Uint8Array(1))[0] % 255);
  const plain = enc.encode(JSON.stringify([FORMAT_VERSION, f.title, f.budget, f.note, f.giver, f.receiver]));
  const ks = keystream(salt, plain.length);
  const body = new Uint8Array(plain.length + 2);
  body[0] = salt; body[1] = checksum(plain);
  for (let i = 0; i < plain.length; i++) body[i + 2] = plain[i] ^ ks[i];
  const hash = PREFIX + toB64Url(body);
  if (hash.length > MAX_HASH) throw new Error("Link would be too long.");
  return hash;
}

/** Parse a location.hash (with or without "#"). Returns { ok: true, data } or { ok: false, error }. */
export function decodeLink(hash) {
  const h = String(hash ?? "").replace(/^#/, "");
  if (!h.startsWith(PREFIX)) return { ok: false, error: "This is not a Gift Draw link." };
  if (h.length > MAX_HASH) return { ok: false, error: "This link is too long to be one of ours." };
  try {
    const body = fromB64Url(h.slice(PREFIX.length));
    if (body.length < 3 || body[0] === 0) return { ok: false, error: "This link is damaged." };
    const salt = body[0], ks = keystream(salt, body.length - 2);
    const plain = new Uint8Array(body.length - 2);
    for (let i = 0; i < plain.length; i++) plain[i] = body[i + 2] ^ ks[i];
    if (checksum(plain) !== body[1]) return { ok: false, error: "This link is damaged or was edited." };
    const arr = JSON.parse(dec.decode(plain));
    if (!Array.isArray(arr) || arr.length !== 6 || arr[0] !== FORMAT_VERSION || arr.slice(1).some((x) => typeof x !== "string")) {
      return { ok: false, error: "This link is from a different version of the app." };
    }
    const [, title, budget, note, giver, receiver] = arr.map((x, i) => (i === 0 ? x : cleanText(x)));
    const data = { title, budget, note, giver, receiver };
    for (const [k, cap] of FIELD_CAPS) if (charCount(data[k]) > cap) return { ok: false, error: "This link is damaged." };
    if (!data.giver || !data.receiver) return { ok: false, error: "This link is damaged." };
    return { ok: true, data };
  } catch {
    return { ok: false, error: "This link is damaged." };
  }
}
