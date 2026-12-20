// Optional local browser check (not run in CI): drives headless Chrome over the DevTools protocol.
// Usage: node --experimental-websocket scripts/browser-check.mjs [screenshotDir]
// Serves this folder on a temporary port, then checks layout at 320/375/414/768 px, the full
// draw -> link -> reveal path, an impossible draw, a tampered link, XSS text and reduced motion.
import http from "node:http";
import { readFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { spawn } from "node:child_process";

const CONFIG = JSON.parse(readFileSync("series-config.json", "utf8"));
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const shots = process.argv[2];
if (shots) mkdirSync(shots, { recursive: true });
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png" };
const root = process.cwd();
const server = http.createServer((req, res) => {
  const p = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
  const file = join(root, p === "/" ? "index.html" : p);
  if (!file.startsWith(root) || !existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "content-type": MIME[extname(file)] || "application/octet-stream" }); res.end(readFileSync(file));
}).listen(0);
const port = server.address().port, BASE = `http://localhost:${port}/`;

const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=9333", "--no-first-run", "--user-data-dir=" + join(process.env.TMPDIR || "/tmp", "gd-chrome-" + Date.now()), "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let tab;
for (let i = 0; i < 50 && !tab; i++) { try { tab = (await (await fetch("http://localhost:9333/json")).json()).find((t) => t.type === "page"); } catch { await sleep(200); } }
const ws = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } };
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => { const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails)); return r.result.result.value; };
const open = async (url) => { await send("Page.navigate", { url: "about:blank" }); await sleep(100); await send("Page.navigate", { url }); await sleep(700); };
const size = (w, h = 800) => send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 2, mobile: w < 600 });
const shot = async (name) => { if (!shots) return; await ev("window.scrollTo(0,0)"); await sleep(150); const r = await send("Page.captureScreenshot", { format: "png" }); writeFileSync(join(shots, name + ".png"), Buffer.from(r.result.data, "base64")); };
await send("Page.enable"); await send("Runtime.enable");

let fails = 0;
const check = (ok, msg) => { console.log((ok ? "ok   " : "FAIL ") + msg); if (!ok) fails++; };

const FILL = (names, extra = "") => `(() => { const n = document.getElementById("in-names"); n.value = ${JSON.stringify(names)}; n.dispatchEvent(new Event("input", {bubbles:true})); ${extra} })()`;
const ADDRULE = (a, type, b) => `(() => { const s=(id,v)=>{const e=document.getElementById(id); e.value=v;}; s("rule-a",${JSON.stringify(a)}); s("rule-type","${type}"); s("rule-b",${JSON.stringify(b)}); document.getElementById("add-rule").click(); })()`;
const NOHSCROLL = `document.documentElement.scrollWidth <= window.innerWidth`;
const SMALLTAPS = `[...document.querySelectorAll("button, a.btn, select, input:not([type=checkbox]):not([hidden]), textarea, .tap-row")].filter(e => e.offsetParent && e.getBoundingClientRect().height < 43.5 && e.getBoundingClientRect().height > 0).map(e => e.id || e.className || e.tagName)`;

// ---------- layout at four widths ----------
for (const w of [320, 375, 414, 768]) {
  await size(w);
  await open(BASE);
  await ev("localStorage.clear()");
  await open(BASE);
  check(await ev(NOHSCROLL), `${w}px: setup view, no horizontal scroll`);
  check((await ev(SMALLTAPS)).length === 0, `${w}px: setup view, tap targets >= 44px ${JSON.stringify(await ev(SMALLTAPS))}`);
  await ev(FILL("Alexandra\nBartholomew\nCharlotte\nDominique\nEvangeline\nFitzgerald"));
  await ev(ADDRULE("Alexandra", "couple", "Bartholomew")); await ev(ADDRULE("Charlotte", "oneway", "Dominique"));
  await ev(`document.getElementById("in-noswaps").click()`);
  check(await ev(NOHSCROLL), `${w}px: setup view with rules, no horizontal scroll`);
  await shot(`setup-${w}`);
  await ev(`document.getElementById("draw-btn").click()`); await sleep(1600);
  check(await ev(`document.querySelectorAll("#link-list .link-row").length`) === 6, `${w}px: six link rows`);
  check(await ev(NOHSCROLL), `${w}px: links view, no horizontal scroll`);
  check((await ev(SMALLTAPS)).length === 0, `${w}px: links view, tap targets ${JSON.stringify(await ev(SMALLTAPS))}`);
  await shot(`links-${w}`);
}

// ---------- footer, badge, hub link ----------
check(await ev(`document.querySelector(".site-footer").textContent.includes(${JSON.stringify(CONFIG.disclaimer)})`), "footer shows the disclaimer constant");
check(await ev(`!!document.querySelector(".site-footer a[href*='opensource.org']") && document.querySelector(".badge").textContent === "Gift 3" && [...document.querySelectorAll(".site-footer a")].some(a => a.textContent === "All the gifts")`), "footer: MIT link, 'Gift 3' badge, hub link");

// ---------- full path: draw, copy, open as receiver, reveal ----------
await size(375, 800); await open(BASE); await ev("localStorage.clear()"); await open(BASE);
await ev(`(() => { const t = document.getElementById("in-title"); t.value = "Family swap"; t.dispatchEvent(new Event("input")); const b = document.getElementById("in-budget"); b.value = "About 25"; b.dispatchEvent(new Event("input")); })()`);
await ev(FILL("Ana\nBo\nCy"));
await ev(`document.getElementById("draw-btn").click()`); await sleep(300);
const rows = await ev(`[...document.querySelectorAll(".link-name")].map(e => e.textContent)`);
check(JSON.stringify(rows) === '["Ana","Bo","Cy"]', "three people listed in order");
const urls = {};
for (const nm of rows) {
  await ev(`[...document.querySelectorAll("#link-list button")].find(b => b.getAttribute("aria-label") === "Copy the private link for ${nm}").click()`); await sleep(250);
  urls[nm] = await ev(`document.getElementById("link-fallback").hidden ? "" : document.getElementById("link-fallback").value`);
}
check(Object.values(urls).every((u) => u.includes("#gd1=")), "each person gets a #gd1 link (clipboard fallback input used in headless)");
const received = {};
for (const nm of rows) {
  await open(urls[nm]);
  check(await ev(`!document.getElementById("view-reveal").hidden && document.getElementById("share-block").hidden`), `${nm}: receiver view shown, share block hidden`);
  check(await ev(`document.getElementById("reveal-name").textContent === ""`), `${nm}: name hidden before reveal`);
  if (nm === "Ana") await shot("receiver-before-375");
  await ev(`document.getElementById("reveal-btn").click()`); await sleep(1200);
  received[nm] = await ev(`document.getElementById("reveal-name").textContent`);
  if (nm === "Ana") await shot("receiver-after-375");
  check(await ev(`document.getElementById("reveal-facts").textContent.includes("About 25")`), `${nm}: budget shown after reveal`);
  check(await ev(NOHSCROLL), `${nm}: receiver view, no horizontal scroll`);
  await ev(`document.getElementById("reveal-btn").click()`);
  check(await ev(`document.getElementById("reveal-name").textContent === "" && document.getElementById("reveal-card").hidden`), `${nm}: hide it again works`);
}
check(new Set(Object.values(received)).size === 3 && Object.entries(received).every(([a, b]) => a !== b), `a valid 3-person draw came through the links: ${JSON.stringify(received)}`);

// ---------- saved draw comes back after reload ----------
await open(BASE);
check(await ev(`!document.getElementById("saved-panel").hidden`), "saved-draw panel shown after reload");
await ev(`document.getElementById("saved-show").click()`); await sleep(300);
check(await ev(`document.querySelectorAll("#link-list .link-row").length`) === 3, "'Show my links again' rebuilds three rows");

// ---------- impossible draw names the rule and the fix works ----------
await open(BASE); await ev("localStorage.clear()"); await open(BASE);
await ev(FILL("Ana\nBo\nCy")); await ev(ADDRULE("Ana", "couple", "Bo"));
await ev(`document.getElementById("draw-btn").click()`); await sleep(400);
check(await ev(`!document.getElementById("fail-box").hidden && document.getElementById("fail-detail").textContent.includes("Ana and Bo can only draw from Cy")`), "3 people + couple: failure explains who is stuck");
check(await ev(`document.getElementById("relax-list").textContent.includes("Ana and Bo (a couple): neither draws the other")`), "failure names the couple rule to relax");
await shot("failure-375");
await ev(`document.querySelector("#relax-list button").click()`); await sleep(200);
await ev(`document.getElementById("draw-btn").click()`); await sleep(400);
check(await ev(`document.querySelectorAll("#link-list .link-row").length`) === 3, "after removing the named rule the draw succeeds");

// ---------- tampered and foreign links ----------
await open(BASE + "#gd1=AAAAAAAAAAAA");
check(await ev(`!document.getElementById("view-error").hidden`), "tampered link shows the error view");
await open(BASE + "#gd1=" + urls.Ana.split("#gd1=")[1].slice(0, -4));
check(await ev(`!document.getElementById("view-error").hidden`), "truncated link shows the error view");

// ---------- XSS ----------
await open(BASE); await ev("localStorage.clear()"); await open(BASE);
await ev(FILL(`<img src=x onerror=__x=1>\n<script>__x=2</script>\nZoe`));
await ev(`document.getElementById("draw-btn").click()`); await sleep(300);
const xssUrl = await (async () => { await ev(`document.querySelector("#link-list button").click()`); await sleep(200); return ev(`document.getElementById("link-fallback").value`); })();
await open(xssUrl); await ev(`document.getElementById("reveal-btn").click()`); await sleep(300);
check(await ev(`window.__x === undefined && !document.querySelector("#view-reveal img")`), "script-like names are inert text");

// ---------- reduced motion ----------
await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
await size(375, 800); await open(BASE);
check(await ev(`document.getAnimations().filter(a => a.playState === "running").length`) === 0, "reduced motion: no running animations on the setup view");
await open(xssUrl); await ev(`document.getElementById("reveal-btn").click()`); await sleep(300);
check(await ev(`document.getAnimations().filter(a => a.playState === "running").length === 0 && !document.querySelector(".fx-confetti-piece")`), "reduced motion: receiver reveal is static, no confetti");
await shot("receiver-reduced-375");
await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });

// ---------- no third-party requests ----------
await open(BASE);
check(await ev(`performance.getEntriesByType("resource").every(r => r.name.startsWith(location.origin))`), "all resources are same-origin");

console.log(fails ? `${fails} check(s) FAILED` : "all browser checks passed");
ws.close(); chrome.kill(); server.close(); process.exit(fails ? 1 : 0);
