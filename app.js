// Gift Draw UI. Pure logic is in draw.js and link.js; this file wires the DOM.
// Every piece of user text goes in through textContent / .value, never innerHTML.
import config from "./series-config.js";
import { getGift, renderHeader, renderFooter, applyGiftTheme } from "./shell.js";
import { initShare } from "./share.js";
import { confettiBurst, sparkleSVG } from "./tokens/graphics.js";
import { tagsSVG, giftBoxSVG } from "./art.js";
import { LIMITS, parseNames, validateSetup, draw, rngFromSeed, ruleLabel, NO_SWAPS, NO_SWAPS_LABEL, cleanText } from "./draw.js";
import { encodeLink, decodeLink, PREFIX } from "./link.js";

const gift = getGift(document.documentElement.dataset.gift);
if (!gift) throw new Error("Set <html data-gift> to a gift number from series-config.json");
applyGiftTheme(gift);
renderHeader(document.getElementById("site-header"));
renderFooter(document.getElementById("site-footer"), gift);
initShare({
  button: document.getElementById("share-btn"),
  status: document.getElementById("share-status"),
  fallbackInput: document.getElementById("share-fallback"),
  title: `${gift.name} | ${config.seriesName}`,
});

const $ = (id) => document.getElementById(id);
const DRAFT_KEY = "giftdraw.draft.v1";

// ---------- storage (localStorage can be blocked; never let that break the app) ----------
function load() { try { const v = JSON.parse(localStorage.getItem(DRAFT_KEY)); return v && typeof v === "object" ? v : {}; } catch { return {}; } }
function save(v) { try { localStorage.setItem(DRAFT_KEY, JSON.stringify(v)); } catch { /* private mode or full: ignore */ } }

const draft = Object.assign({ title: "", names: "", rules: [], noSwaps: false, budget: "", note: "", seed: null }, load());
if (!Array.isArray(draft.rules)) draft.rules = [];

// ---------- fixed text limits from the logic module ----------
$("cap-people").textContent = String(LIMITS.maxPeople);
$("in-title").maxLength = LIMITS.maxTitle;
$("in-budget").maxLength = LIMITS.maxBudget;
$("in-note").maxLength = LIMITS.maxNote;
$("in-names").maxLength = LIMITS.maxPeople * (LIMITS.maxName + 2) + 200;

// ---------- decoration ----------
$("tags-hero").innerHTML = tagsSVG();
$("shuffle").innerHTML = tagsSVG();
$("box-wrap").innerHTML = giftBoxSVG();
for (const [i, cls] of [[0, "sp-1"], [2, "sp-2"], [4, "sp-3"]]) {
  const s = document.createElement("span");
  s.className = `hero-spark ${cls}`;
  s.innerHTML = sparkleSVG({ size: i === 2 ? 14 : 18, index: i });
  $("tags-hero").append(s);
}

// ---------- views ----------
const views = { setup: $("view-setup"), links: $("view-links"), reveal: $("view-reveal"), error: $("view-error") };
function show(name, focusEl) {
  for (const [k, el] of Object.entries(views)) el.hidden = k !== name;
  $("share-block").hidden = name !== "setup"; // never offer to share a page whose URL holds a private pairing
  window.scrollTo(0, 0);
  if (focusEl) focusEl.focus({ preventScroll: true });
}
document.querySelector(".skip-link")?.addEventListener("click", (e) => { e.preventDefault(); $("main").focus(); });
const pageUrl = (hash) => `${location.origin}${location.pathname}#${hash}`;

// =====================================================================
// Setup
// =====================================================================
const f = { title: $("in-title"), names: $("in-names"), budget: $("in-budget"), note: $("in-note"), noSwaps: $("in-noswaps") };
const selA = $("rule-a"), selB = $("rule-b"), selType = $("rule-type");

function persist() { save(draft); }
function invalidateDraw() { // any edit makes the saved draw stale
  draft.seed = null;
  $("saved-panel").hidden = true;
  $("fail-box").hidden = true;
  $("errors").textContent = "";
}

function fillSelect(sel, names, keep) {
  const frag = document.createDocumentFragment();
  const blank = document.createElement("option");
  blank.value = ""; blank.textContent = names.length ? "Choose a name" : "Add names first";
  frag.append(blank);
  for (const nm of names) { const o = document.createElement("option"); o.value = nm; o.textContent = nm; frag.append(o); }
  sel.replaceChildren(frag);
  if (names.includes(keep)) sel.value = keep;
}

function renderNames() {
  const { names, errors } = parseNames(f.names.value);
  const msg = $("names-count");
  msg.classList.toggle("is-over", errors.length > 0);
  msg.textContent = errors.length ? errors[0] : names.length ? `${names.length} ${names.length === 1 ? "person" : "people"}` : "";
  fillSelect(selA, names, selA.value);
  fillSelect(selB, names, selB.value);
  renderRules(names);
  return { names, errors };
}

function renderRules(names = parseNames(f.names.value).names) {
  const have = new Set(names);
  const frag = document.createDocumentFragment();
  draft.rules.forEach((r, i) => {
    const li = document.createElement("li");
    const text = document.createElement("span");
    text.textContent = ruleLabel(r);
    li.append(text);
    if (!have.has(r.a) || !have.has(r.b)) {
      li.classList.add("is-stale");
      const w = document.createElement("span"); w.className = "stale-note"; w.textContent = "A name in this rule is not in the list.";
      li.append(w);
    }
    const rm = document.createElement("button");
    rm.type = "button"; rm.className = "btn btn--ghost btn--small"; rm.textContent = "Remove";
    rm.setAttribute("aria-label", `Remove rule: ${ruleLabel(r)}`);
    rm.addEventListener("click", () => { draft.rules.splice(i, 1); invalidateDraw(); persist(); renderRules(); $("rule-status").textContent = "Rule removed."; });
    li.append(rm);
    frag.append(li);
  });
  $("rule-list").replaceChildren(frag);
}

const sameRule = (x, y) => x.type === y.type && (x.type === "couple" ? (x.a === y.a && x.b === y.b) || (x.a === y.b && x.b === y.a) : x.a === y.a && x.b === y.b);
$("add-rule").addEventListener("click", () => {
  const status = $("rule-status");
  const rule = { type: selType.value, a: selA.value, b: selB.value };
  if (!rule.a || !rule.b) { status.textContent = "Choose both people first."; return; }
  if (rule.a === rule.b) { status.textContent = "Choose two different people."; return; }
  if (draft.rules.some((r) => sameRule(r, rule))) { status.textContent = "That rule is already in the list."; return; }
  if (draft.rules.length >= LIMITS.maxRules) { status.textContent = `At most ${LIMITS.maxRules} rules.`; return; }
  draft.rules.push(rule);
  invalidateDraw(); persist(); renderRules();
  status.textContent = `Added: ${ruleLabel(rule)}.`;
  selA.value = ""; selB.value = ""; selA.focus();
});

function readFromFields() {
  draft.title = f.title.value; draft.names = f.names.value; draft.budget = f.budget.value; draft.note = f.note.value; draft.noSwaps = f.noSwaps.checked;
}
for (const el of [f.title, f.names, f.budget, f.note]) el.addEventListener("input", () => { readFromFields(); invalidateDraw(); if (el === f.names) renderNames(); persist(); });
f.noSwaps.addEventListener("change", () => { readFromFields(); invalidateDraw(); persist(); });

function hydrate() {
  f.title.value = draft.title; f.names.value = draft.names; f.budget.value = draft.budget; f.note.value = draft.note; f.noSwaps.checked = !!draft.noSwaps;
  renderNames();
  $("saved-panel").hidden = !(Number.isInteger(draft.seed) && currentSetupOk());
}
function currentSetup() {
  const { names, errors } = parseNames(draft.names);
  return { names, errors, rules: draft.rules, noSwaps: !!draft.noSwaps };
}
function currentSetupOk() { const s = currentSetup(); return !s.errors.length && !validateSetup(s).length; }
function randomSeed() { return crypto.getRandomValues(new Uint32Array(1))[0]; }

// ---------- draw ----------
$("setup").addEventListener("submit", (e) => { e.preventDefault(); readFromFields(); runDraw(randomSeed()); });

function runDraw(seed) {
  $("fail-box").hidden = true; $("errors").textContent = "";
  const setup = currentSetup();
  if (setup.errors.length) { $("errors").textContent = setup.errors[0]; f.names.focus(); return; }
  const problems = validateSetup(setup);
  if (problems.length) { $("errors").textContent = problems[0]; f.names.focus(); return; }
  const result = draw(setup, rngFromSeed(seed));
  if (!result.ok) { showFailure(result); return; }
  draft.seed = seed; persist();
  showLinks(result, true);
}

function showFailure(r) {
  $("fail-head").textContent = r.headline ?? "No draw is possible.";
  $("fail-detail").textContent = r.detail ?? r.message;
  const list = $("relax-list");
  list.replaceChildren();
  const ids = r.relax?.ids ?? [];
  $("fail-relax-intro").textContent = !ids.length ? "" : r.relax.kind === "any-one-of"
    ? (ids.length === 1 ? "Relax this rule and the draw works:" : "Relax any one of these rules and the draw works:")
    : `Relax these ${ids.length} rules together and the draw works:`;
  ids.forEach((id, k) => {
    const li = document.createElement("li");
    const span = document.createElement("span"); span.textContent = r.relax.labels[k];
    const b = document.createElement("button");
    b.type = "button"; b.className = "btn btn--ghost btn--small";
    b.textContent = id === NO_SWAPS ? "Turn off" : "Remove rule";
    b.setAttribute("aria-label", `${id === NO_SWAPS ? "Turn off" : "Remove rule"}: ${r.relax.labels[k]}`);
    b.addEventListener("click", () => {
      if (id === NO_SWAPS) { draft.noSwaps = false; f.noSwaps.checked = false; }
      else { draft.rules.splice(id, 1); }
      // removing by index shifts later ids, so re-run the check from scratch
      invalidateDraw(); persist(); renderRules();
      $("rule-status").textContent = "Rule relaxed. Press Draw names to try again.";
      $("draw-btn").focus();
    });
    li.append(span, b);
    list.append(li);
  });
  $("fail-box").hidden = false;
  $("fail-box").scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

// =====================================================================
// Links (organizer)
// =====================================================================
function metaFor() { return { title: cleanText(draft.title), budget: cleanText(draft.budget), note: cleanText(draft.note) }; }

function showLinks(result, animate) {
  const meta = metaFor();
  const list = $("link-list");
  const frag = document.createDocumentFragment();
  result.pairs.forEach(({ from, to }, i) => {
    const hash = encodeLink({ ...meta, giver: from, receiver: to });
    const url = pageUrl(hash);
    const li = document.createElement("li");
    li.className = "link-row"; li.style.setProperty("--i", String(i));
    const nm = document.createElement("span"); nm.className = "link-name"; nm.textContent = from;
    const btns = document.createElement("span"); btns.className = "link-btns";
    const copy = document.createElement("button");
    copy.type = "button"; copy.className = "btn btn--small"; copy.textContent = "Copy link";
    copy.setAttribute("aria-label", `Copy the private link for ${from}`);
    copy.addEventListener("click", () => copyUrl(url, from));
    btns.append(copy);
    if (navigator.share) {
      const sh = document.createElement("button");
      sh.type = "button"; sh.className = "btn btn--ghost btn--small"; sh.textContent = "Share";
      sh.setAttribute("aria-label", `Share the private link for ${from}`);
      sh.addEventListener("click", async () => {
        try { await navigator.share({ title: meta.title || gift.name, text: `${from}, your Gift Draw link`, url }); }
        catch (err) { if (!(err && err.name === "AbortError")) copyUrl(url, from); }
      });
      btns.append(sh);
    }
    li.append(nm, btns);
    frag.append(li);
  });
  list.replaceChildren(frag);
  list.classList.toggle("enter", animate);
  $("links-eyebrow").textContent = meta.title || config.seriesName;
  $("links-lede").textContent = `${result.pairs.length} people drawn. Each link below shows one person the name they drew, and nothing else.`;
  $("link-status").textContent = "";
  $("link-fallback").hidden = true;
  show("links", $("links-h"));
  const sh = $("shuffle");
  sh.classList.remove("is-shuffling"); void sh.offsetWidth;
  if (animate) sh.classList.add("is-shuffling");
}

async function copyUrl(url, who) {
  const status = $("link-status");
  try {
    await navigator.clipboard.writeText(url);
    status.textContent = `Copied the link for ${who}. Send it only to ${who}.`;
    $("link-fallback").hidden = true;
  } catch {
    const fb = $("link-fallback");
    fb.value = url; fb.hidden = false; fb.focus(); fb.select();
    status.textContent = `Copy the link for ${who} from the box below.`;
  }
}

$("back-edit").addEventListener("click", () => show("setup", $("app-title")));
$("draw-again").addEventListener("click", () => { readFromFields(); runDraw(randomSeed()); });
$("saved-show").addEventListener("click", () => {
  const setup = currentSetup();
  const r = draw(setup, rngFromSeed(draft.seed));
  if (r.ok) showLinks(r, false); else { $("saved-panel").hidden = true; }
});

// =====================================================================
// Receiver
// =====================================================================
let rvData = null;
function showReceiver(data) {
  rvData = data;
  $("rv-title").textContent = data.title || config.seriesName;
  $("hi-h").textContent = `Hello, ${data.giver}`;
  $("rv-lede").textContent = "Someone has drawn your name in a gift exchange. Your pairing is wrapped up below. Make sure nobody is looking over your shoulder, then open it.";
  $("rv-care").textContent = `This link is for ${data.giver}. If you are not ${data.giver}, please close this page without opening the box. Keep who you drew a secret until the gifts are opened.`;
  setRevealed(false, false);
  show("reveal", $("hi-h"));
}
function setRevealed(on, announce = true) {
  $("box-stage").classList.toggle("is-open", on);
  $("reveal-card").hidden = !on;
  $("reveal-btn").textContent = on ? "Hide it again" : "Reveal who I drew";
  $("reveal-btn").setAttribute("aria-expanded", String(on));
  if (on) {
    $("reveal-name").textContent = rvData.receiver;
    const facts = $("reveal-facts");
    facts.replaceChildren();
    for (const [k, v] of [["Budget", rvData.budget], ["Note", rvData.note]]) {
      if (!v) continue;
      const dt = document.createElement("dt"); dt.textContent = k;
      const dd = document.createElement("dd"); dd.textContent = v;
      facts.append(dt, dd);
    }
    confettiBurst($("box-stage"), { count: 28, colors: ["var(--accent)", "#C99A2E", "#B3202A", "#2F6B2F"] });
    $("reveal-name").focus({ preventScroll: true });
  } else {
    $("reveal-name").textContent = "";
    $("reveal-facts").replaceChildren();
  }
  $("reveal-status").textContent = announce ? (on ? `You drew ${rvData.receiver}.` : "Hidden again.") : "";
}
$("reveal-btn").addEventListener("click", () => setRevealed(!$("box-stage").classList.contains("is-open")));

// =====================================================================
// Router: #gd1=... is a private link; anything else is the organizer page
// =====================================================================
function route() {
  const h = location.hash.replace(/^#/, "");
  if (h.startsWith(PREFIX) || /^gd\d+=/.test(h)) {
    const r = decodeLink(h);
    if (r.ok) showReceiver(r.data);
    else { $("err-msg").textContent = r.error; show("error", $("err-h")); }
    return;
  }
  rvData = null;
  show("setup");
}
addEventListener("hashchange", route);
hydrate();
route();
