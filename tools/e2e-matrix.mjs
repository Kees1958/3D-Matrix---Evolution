#!/usr/bin/env node
// ── tools/e2e-matrix.mjs ──────────────────────────────────────────────────────
// Browser test: loads the extension unpacked in Chrome, serves a test page whose third parties are mapped to
// a local server, and checks what Chrome really blocks — levels, the content mode per level (3P-code | 3P-all),
// matrix clicks and sheet rules (site / Everywhere), temporary vs saved rules, revert, the lock — plus screenshots
// of the matrix (detached popup view) and the My rules sheet.
// Usage: NODE_PATH=<global node_modules> node tools/e2e-matrix.mjs [--chrome /path/to/chrome] [--shot out]
//        --shot out → out-light.png and out-dark.png · --shot-level N → screenshots at level N (default 2)
//        --shot-scale 2 → screenshots at twice the pixel density
// Exit:  0 = all pass · 1 = a case failed · 2 = could not run
// ─────────────────────────────────────────────────────────────────────────────

import { createRequire } from "node:module";
import { createServer } from "node:https";
import { createServer as createPlainServer } from "node:http";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { LEVEL, LEVEL_INFO, RULES_PAGE, DEFAULT_STARTUP_LEVEL, SOURCE, COLUMN, SCOPE_GLOBAL, ANY_COLUMN, ANY_LEVEL, MATRIX_ACTION, THEME, RULE_STATUS, CONTENT_MODE,
         MATRIX_VIEW, COLUMN_KEYS } from "../data/constants.js";
import { BUILTIN_BOTH } from "../data/builtin-domains.js";
import { WHITELIST_LEVELS, PROTECTION_LEVELS } from "../data/constants.js";
import { MSG } from "../data/message-types.js";
import { registeredDomain } from "../util/domain.js";
import { SPAM_TLDS } from "../data/spam-tlds.js";
import { MESSAGING_BOT_CHANNELS, EXFIL_METHODS } from "../data/protection-data.js";
import { SCAM_HOST_DOMAINS } from "../data/scam-host-list.js";
import { PROTECTIONS } from "../data/protections.js";

// ── Settings (one place) ─────────────────────────────────────────────────────
const EXIT = Object.freeze({ OK: 0, FAILED: 1, DID_NOT_RUN: 2 });
const HERE = dirname(fileURLToPath(import.meta.url));
const EXT_DIR = resolve(HERE, "..");
const PORT = 443;                                        // HTTPS on its default port: the Mild protections block plain
                                                         // HTTP and odd ports, so every test request uses neither
const CERT_DAYS = "2";
const HTTP_PORT = 80;                                    // a plain-HTTP page (an HTTPS page may not load http:// at all)
const PLAIN_PATH = "/plain";                                   // the throw-away self-signed certificate (openssl)
const ODD_PORT = 8081;                                   // not in USUAL_PORTS
const RAW_IP = "127.0.0.2";                              // a raw IP (loopback: not "local network", and it answers)
const LOCAL_NAME = "printer.local";                      // a local-network name
const BOT_HOST = MESSAGING_BOT_CHANNELS[0].requestDomains[0];   // Telegram's bot API
const YELLOW_HINT = "another extension";
const LEGEND_REQUIRED_LOOKS = Object.freeze(["lvl-block", "lvl-allow", "fill-block", "fill-allow", "temp"]);   // owner 2026-12-04                // words the yellow-name hover text must contain
const OTHER_EXT_BLOCK_PATH = "/beacon";                  // the request the stand-in second extension blocks (its own fetch)
const PAGE_HOST = "www.news.example";
const SITE = "news.example";
const TRACKER = "tracker.test";
const TRACKER_PIX = "pix.tracker.test";
const CDN_HOST = "staticcdn.vendor.test";
const FRAME_HOST = "widget.frame.test";
const BULLET = "• ";                                        // a bullet line of the protections hover
const WHITELIST_WORD = "whitelist";                         // the whitelist bullet names it
const [WHITELIST_HOST] = BUILTIN_BOTH;                   // a built-in whitelist host (green at level 2 only)
const VENDOR = "vendor.test";
const OWN_HOST = `static.${SITE}`;                          // a first-party subdomain the page loads from (1P view)
const OWN_IMG_KEY = `${OWN_HOST}/own.gif`;
const HOST_HEADER_SHOWN = Object.freeze({ "1p": "FIRST PARTY (SUB)DOMAINS", "3p": "THIRD PARTIES ACTIVE" });   // owner 2026-12-04
const PAGE_URL = `https://${PAGE_HOST}/`;
const HTTP_PAGE_URL = `http://${PAGE_HOST}/`;            // served by plainServer: one plain-HTTP third-party request
const PLAIN_KEY = `${TRACKER}${PLAIN_PATH}`;
// Mild protection probes (fetch(), so they never hold up "load"): what each one asks for, keyed as the blocked set is
const ABUSED_TLD = SPAM_TLDS.find((t) => !t.includes("."));   // a plain abused TLD from the list
const ABUSED_HOST = `ads.badsite.${ABUSED_TLD}`;
const SUSPICIOUS_HOST = `login.${SCAM_HOST_DOMAINS[0]}`;      // a host on the suspicious-domains list
const SEND = EXFIL_METHODS[0].toUpperCase();                  // a method that sends data (fetch wants upper case)
const PROBE = Object.freeze({
  ABUSED_SCRIPT: { url: `https://${ABUSED_HOST}/x.js`, key: `${ABUSED_HOST}/x.js`, script: true },
  ABUSED_WASM:   { url: `https://${ABUSED_HOST}/m.wasm`, key: `${ABUSED_HOST}/m.wasm` },
  ODD_PORT:      { url: `https://${TRACKER}:${ODD_PORT}/odd`, key: `${TRACKER}:${ODD_PORT}/odd` },
  RAW_IP:        { url: `https://${RAW_IP}/raw`, key: `${RAW_IP}/raw` },
  LOCAL_NAME:    { url: `https://${LOCAL_NAME}/dev`, key: `${LOCAL_NAME}/dev` },
  BOT:           { url: `https://${BOT_HOST}/bot1/sendMessage`, key: `${BOT_HOST}/bot1/sendMessage` },
  // 1.0.8 exfiltration blocks: data SENT is blocked, the same host read with GET is not
  EXFIL_TLD:     { url: `https://${ABUSED_HOST}/collect`, key: `${ABUSED_HOST}/collect`, method: SEND },
  READ_TLD:      { url: `https://${ABUSED_HOST}/data.json`, key: `${ABUSED_HOST}/data.json` },
  EXFIL_SUSP:    { url: `https://${SUSPICIOUS_HOST}/post.php`, key: `${SUSPICIOUS_HOST}/post.php`, method: SEND },
  READ_SUSP:     { url: `https://${SUSPICIOUS_HOST}/data.json`, key: `${SUSPICIOUS_HOST}/data.json` },
  SUSP_SCRIPT:   { url: `https://${SUSPICIOUS_HOST}/kit.js`, key: `${SUSPICIOUS_HOST}/kit.js`, script: true }
});
const RULES_SHOT_W = 1100;                          // My rules page screenshot
const RULES_SHOT_H = 760;
const SETTLE_MS = 600;                              // let late requests finish after "load"
const POPUP_W = 800;                                // = ui/popup.css --popup-w (Chrome's popup maximum)
const SHOT_H = 400;                                 // screenshot height (the popup grows with its rows)
const WORKER_WAIT_MS = 15000;
const BLOCKED_ERROR = "net::ERR_BLOCKED_BY_CLIENT";
const args = process.argv.slice(2);
const argOf = (name) => { const i = args.indexOf(`--${name}`); return i === -1 ? null : args[i + 1]; };
const CHROME = argOf("chrome") || "/usr/bin/google-chrome";
const SHOT = argOf("shot");
const SHOT_LEVEL = Number(argOf("shot-level")) || LEVEL.SMART;   // level shown in the screenshots
const SHOT_SCALE = Number(argOf("shot-scale")) || 1;             // screenshot pixel density (2 = sharp, for download)
const { ALLOW, BLOCK } = MATRIX_ACTION;

let failed = 0;
function ok(name, cond, info) {
  if (cond) console.log(`ok   ${name}`);
  else { failed++; console.error(`FAIL ${name}`, info === undefined ? "" : JSON.stringify(info)); }
}

// ── Test server: every host maps here (Chrome --host-resolver-rules) ─────────
const PAGE_HTML = `<!doctype html><title>test</title>
<script src="https://${TRACKER}/t.js"></script>
<script src="https://${CDN_HOST}/lib.js"></script>
<script src="https://${WHITELIST_HOST}/wl.js"></script>
<img src="https://${TRACKER_PIX}/p.gif">
<img src="https://${OWN_HOST}/own.gif">
<iframe src="https://${FRAME_HOST}/frame.html"></iframe>
<script>fetch("https://${TRACKER}/api").catch(() => {}); fetch("https://${TRACKER}${OTHER_EXT_BLOCK_PATH}").catch(() => {});</script>
<script>${Object.values(PROBE).map((p) => `fetch(${JSON.stringify(p.url)}, { mode: "no-cors"${p.method ? `, method: ${JSON.stringify(p.method)}, body: "user=a&pass=b"` : ""} }).catch(() => {});`).join(" ")}</script>
${Object.values(PROBE).filter((p) => p.script).map((p) => `<script async src="${p.url}"></script>`).join("\n")}`;
// A throw-away self-signed certificate (Chrome runs with --ignore-certificate-errors); the folder is removed at the end.
const certDir = mkdtempSync(join(tmpdir(), "3dme-e2e-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-subj", "/CN=localhost", "-days", CERT_DAYS,
  "-keyout", join(certDir, "key.pem"), "-out", join(certDir, "cert.pem")], { stdio: "ignore" });
const server = createServer({ key: readFileSync(join(certDir, "key.pem")), cert: readFileSync(join(certDir, "cert.pem")) }, (req, res) => {
  const type = req.url.endsWith(".js") ? "text/javascript" : req.url.endsWith(".gif") ? "image/gif" : "text/html";
  res.writeHead(200, { "content-type": type, "access-control-allow-origin": "*", "cache-control": "no-store" });
  res.end(req.url === "/" ? PAGE_HTML : req.url.endsWith(".js") ? "/* ok */" : "ok");
});

const HTTP_PAGE_HTML = `<!doctype html><title>plain</title><script>fetch("http://${TRACKER}${PLAIN_PATH}", { mode: "no-cors" }).catch(() => {});</script>`;
const plainServer = createPlainServer((req, res) => {
  res.writeHead(200, { "content-type": "text/html", "cache-control": "no-store" });
  res.end(req.url === "/" ? HTTP_PAGE_HTML : "ok");
});

async function main() {
  let chromium;
  try { ({ chromium } = createRequire(import.meta.url)("playwright")); }
  catch { console.error("e2e-matrix: DID NOT RUN — playwright not found (set NODE_PATH)"); process.exit(EXIT.DID_NOT_RUN); }
  await new Promise((r) => server.listen(PORT, r));
  await new Promise((r) => plainServer.listen(HTTP_PORT, r));
  const profile = mkdtempSync(join(tmpdir(), "3dme-e2e-"));
  // A second extension (a stand-in for uBD): one static rule blocking the tracker's fetch (OTHER_EXT_BLOCK_PATH).
  const otherExt = mkdtempSync(join(tmpdir(), "3dme-e2e-other-"));
  writeFileSync(join(otherExt, "manifest.json"), JSON.stringify({ manifest_version: 3, name: "other blocker", version: "1",
    permissions: ["declarativeNetRequest"], declarative_net_request: { rule_resources: [{ id: "r", enabled: true, path: "rules.json" }] } }));
  writeFileSync(join(otherExt, "rules.json"), JSON.stringify([{ id: 1, priority: 1, action: { type: "block" },
    condition: { urlFilter: `||${TRACKER}${OTHER_EXT_BLOCK_PATH}`, resourceTypes: ["xmlhttprequest"] } }]));
  const ctx = await chromium.launchPersistentContext(profile, {
    executablePath: CHROME, headless: true, deviceScaleFactor: SHOT_SCALE, ignoreHTTPSErrors: true,
    args: [`--disable-extensions-except=${EXT_DIR},${otherExt}`, `--load-extension=${EXT_DIR},${otherExt}`,
           `--host-resolver-rules=MAP * 127.0.0.1`, "--ignore-certificate-errors", "--no-proxy-server", "--no-first-run"]
  });
  try {
    const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent("serviceworker", { timeout: WORKER_WAIT_MS });
    const extId = new URL(sw.url()).host;
    await new Promise((r) => setTimeout(r, SETTLE_MS));                 // onInstalled apply

    const page = await ctx.newPage();
    async function loadAndCollect(url = PAGE_URL) {
      const blocked = new Set();
      const onFail = (r) => { if ((r.failure() || {}).errorText === BLOCKED_ERROR) blocked.add(new URL(r.url()).host + new URL(r.url()).pathname); };
      page.on("requestfailed", onFail);
      await page.goto(url, { waitUntil: "load" });
      await page.waitForTimeout(SETTLE_MS);
      page.off("requestfailed", onFail);
      return blocked;
    }
    await page.goto(PAGE_URL, { waitUntil: "load" });
    const tabIdOfPage = await sw.evaluate(async (u) => (await chrome.tabs.query({})).find((t) => (t.url || "").startsWith(u))?.id, PAGE_URL);

    const ctl = await ctx.newPage();                                    // own extension page: sends the popup's messages
    await ctl.goto(`chrome-extension://${extId}/ui/popup.html?tabId=${tabIdOfPage}`);

    const sendT = (type, extra = {}) => ctl.evaluate(([t, e, id, url]) => chrome.runtime.sendMessage({ type: t, tabId: id, url, ...e }), [type, extra, tabIdOfPage, PAGE_URL]);

    // Level 1 (default startup level): the level blocks nothing
    let res = await sendT(MSG.GET_POPUP);
    ok("default: startup level and level are 1", res.ok && res.data.startupLevel === DEFAULT_STARTUP_LEVEL && res.data.level === DEFAULT_STARTUP_LEVEL, res.data && [res.data.startupLevel, res.data.level]);
    let b = await loadAndCollect();
    ok("Off: nothing blocked by 3D Matrix (only the other extension's fetch)", b.size === 1 && b.has(`${TRACKER}${OTHER_EXT_BLOCK_PATH}`), [...b]);

    ok("Off: no protection probe blocked", Object.values(PROBE).every((p) => !b.has(p.key)), [...b]);
    ok("Off: plain-HTTP third party loads (on an HTTP page)", !(await loadAndCollect(HTTP_PAGE_URL)).has(PLAIN_KEY));

    // Mild: the protections, no third-party block by the level
    await sendT(MSG.SET_LEVEL, { level: LEVEL.MILD });
    b = await loadAndCollect();
    ok("Mild: 3P script from tracker loads (no level block)", !b.has(`${TRACKER}/t.js`), [...b]);
    ok("Mild: 3P script from an abused TLD blocked", b.has(PROBE.ABUSED_SCRIPT.key), [...b]);
    ok("Mild: a .wasm fetch from an abused TLD is not blocked (no WebAssembly rule, 1.0.9)", !b.has(PROBE.ABUSED_WASM.key), [...b]);
    ok("Mild: odd port blocked", b.has(PROBE.ODD_PORT.key), [...b]);
    ok("Mild: raw IP blocked", b.has(PROBE.RAW_IP.key), [...b]);
    ok("Mild: local-network name blocked", b.has(PROBE.LOCAL_NAME.key), [...b]);
    ok("Mild: messaging-bot call blocked", b.has(PROBE.BOT.key), [...b]);
    ok("Mild: data posted to an abused TLD blocked", b.has(PROBE.EXFIL_TLD.key), [...b]);
    ok("Mild: data posted to a suspicious domain blocked", b.has(PROBE.EXFIL_SUSP.key), [...b]);
    ok("Mild: GET from the abused TLD not blocked", !b.has(PROBE.READ_TLD.key), [...b]);
    ok("Mild: GET from the suspicious domain not blocked", !b.has(PROBE.READ_SUSP.key), [...b]);
    ok("Mild: 3P script from a suspicious domain blocked", b.has(PROBE.SUSP_SCRIPT.key), [...b]);
    res = await sendT(MSG.GET_POPUP);
    {
      const rowsMild = res.ok ? res.data.matrix.rows : [];
      const abusedRow = rowsMild.find((r) => r.host === registeredDomain(ABUSED_HOST));
      ok("Mild popup: the abused-TLD script cell shows the protection", !!abusedRow &&
         abusedRow.cells[COLUMN.SCRIPT].source === SOURCE.PROTECTION && abusedRow.cells[COLUMN.SCRIPT].action === BLOCK, abusedRow && abusedRow.cells[COLUMN.SCRIPT]);
      const ours = rowsMild.filter((r) => [registeredDomain(ABUSED_HOST), registeredDomain(BOT_HOST), registeredDomain(LOCAL_NAME)].includes(r.host));
      ok("Mild popup: our own protection blocks are not marked yellow", ours.length > 0 && ours.every((r) => !r.blockedElsewhere),
         ours.map((r) => [r.host, r.blockedElsewhere]));
    }
    ok("Mild: plain-HTTP third party blocked (on an HTTP page)", (await loadAndCollect(HTTP_PAGE_URL)).has(PLAIN_KEY));

    // Smart
    await sendT(MSG.SET_LEVEL, { level: LEVEL.SMART });
    b = await loadAndCollect();
    ok("Smart: 3P script from tracker blocked", b.has(`${TRACKER}/t.js`), [...b]);
    ok("Smart: 3P script from a cdn host blocked (no cdn exception at Smart)", b.has(`${CDN_HOST}/lib.js`), [...b]);
    ok("Smart: 3P frame blocked", b.has(`${FRAME_HOST}/frame.html`), [...b]);
    ok("Smart: image and fetch allowed", !b.has(`${TRACKER_PIX}/p.gif`) && !b.has(`${TRACKER}/api`), [...b]);
    ok("Smart: built-in whitelist script allowed", !b.has(`${WHITELIST_HOST}/wl.js`), [...b]);
    ok("Smart: the other extension blocked the tracker's fetch", b.has(`${TRACKER}${OTHER_EXT_BLOCK_PATH}`), [...b]);

    res = await sendT(MSG.GET_POPUP);
    const rows = res.ok ? res.data.matrix.rows : [];
    const tr = rows.find((r) => r.host === TRACKER);
    ok("popup: tracker row with its subdomain folded under it", !!tr && tr.children.some((c) => c.host === TRACKER_PIX), rows.map((r) => r.host));
    ok("popup: tracker script cell red from the level", tr && tr.cells[COLUMN.SCRIPT].action === BLOCK && tr.cells[COLUMN.SCRIPT].count > 0, tr && tr.cells[COLUMN.SCRIPT]);
    ok("popup: first-party host not listed", !rows.some((r) => r.host === SITE));
    ok("popup: tracker marked yellow — another extension blocked what 3D Matrix allows", !!tr && tr.blockedElsewhere === true, tr && tr.blockedElsewhere);
    const fr = rows.find((r) => r.host === FRAME_HOST || r.children.some((c) => c.host === FRAME_HOST));   // its domain row
    ok("popup: a host blocked by 3D Matrix itself is not marked", !!fr && fr.blockedElsewhere === false, fr && fr.blockedElsewhere);
    {                                                                 // rendered popup: hover text on the click halves + legend
      const view = await ctx.newPage();
      await view.goto(`chrome-extension://${extId}/ui/popup.html?tabId=${tabIdOfPage}`);
      await view.waitForTimeout(SETTLE_MS);
      const cell = view.locator("td.host-cell.ext-blocked", { hasText: TRACKER }).first();
      const halfTitle = await cell.locator(".half.bottom").getAttribute("title");
      ok("popup: hovering the yellow name explains it", !!halfTitle && halfTitle.includes(YELLOW_HINT), halfTitle);
      // Owner 2026-12-04: one info line; a click opens what the cell looks mean in two aligned columns below it (a second
      // click closes it) — at least the owner's five (faded red/green, bright red/green, the temporary mark), each with a
      // sample of the matrix's own class
      const tip = view.locator("#mxLegendTip");
      ok("info line: shown, the explanation closed until clicked", await view.locator("#mxLegendBtn").isVisible() && !(await tip.isVisible()));
      await view.locator("#mxLegendBtn").hover();
      ok("info line: hovering alone does not open it", !(await tip.isVisible()));
      await view.locator("#mxLegendBtn").click();
      const terms = await view.locator("#mxLegendRows dt").allTextContents();
      const defs = await view.locator("#mxLegendRows dd").allTextContents();
      const looks = await view.locator("#mxLegendRows dt .legend-swatch").evaluateAll((els) => els.map((e) => [...e.classList]).flat());
      ok("info line: a click shows each look with its meaning", await tip.isVisible() && terms.length === defs.length &&
         terms.length === (await view.locator("#mxLegendRows dt .legend-swatch").count()) && defs.every((d) => d.length > 0), { terms, defs });
      ok("info line: the owner's five looks are explained", LEGEND_REQUIRED_LOOKS.every((c) => looks.includes(c)), looks);
      const lefts = await view.locator("#mxLegendRows dd").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().left)));
      ok("info line: the meanings start in one column (aligned)", new Set(lefts).size === 1, lefts);
      const inside = await view.evaluate(() => { const r = document.getElementById("mxLegendTip").getBoundingClientRect();
        return r.left >= 0 && r.top >= 0 && r.right <= innerWidth; });
      ok("info line: the explanation stays inside the popup", inside);
      const mxBottom = await view.evaluate(() => document.getElementById("mxBody").getBoundingClientRect().bottom);
      const tipTop = await view.evaluate(() => document.getElementById("mxLegendTip").getBoundingClientRect().top);
      ok("info line: the explanation opens below the matrix (never covers it)", tipTop >= mxBottom, { tipTop, mxBottom });
      if (SHOT) await view.screenshot({ path: `${SHOT}-legend.png`, fullPage: true });
      await view.locator("#mxLegendBtn").click();
      ok("info line: a second click closes it", !(await tip.isVisible()) && (await view.locator("#mxLegendBtn").getAttribute("aria-expanded")) === "false");
      // Theme switch (sun · moon): Auto shows the system's icon; click = fix it; click the fixed one again = Auto
      await view.emulateMedia({ colorScheme: "light" });
      await view.waitForTimeout(SETTLE_MS);
      const themeNow = async () => (await sendT(MSG.GET_POPUP)).data.theme;
      const sun = view.locator(`#themeSwitch [data-theme="${THEME.LIGHT}"]`);
      const moon = view.locator(`#themeSwitch [data-theme="${THEME.DARK}"]`);
      ok("theme: two icons only", await view.locator("#themeSwitch button").count() === 2);
      ok("theme: a new install follows the system (sun shown selected)", await themeNow() === THEME.AUTO && await sun.getAttribute("aria-pressed") === "true");
      await sun.click(); await view.waitForTimeout(SETTLE_MS);
      ok("theme: clicking the sun keeps Light", await themeNow() === THEME.LIGHT);
      await sun.click(); await view.waitForTimeout(SETTLE_MS);
      ok("theme: clicking it again follows the system", await themeNow() === THEME.AUTO);
      await moon.click(); await view.waitForTimeout(SETTLE_MS);
      ok("theme: clicking the moon keeps Dark", await themeNow() === THEME.DARK && await moon.getAttribute("aria-pressed") === "true");
      await sendT(MSG.SET_THEME, { theme: THEME.AUTO });
      // Slider hover (dot, number and name share it): level name and what the level does
      const tickTitles = await view.locator("#tickRow .tick").evaluateAll((ts) => ts.map((t) => t.title));
      ok("slider: every level has a hover text naming it and what it does", tickTitles.length === LEVEL_INFO.length &&
         LEVEL_INFO.every((info, i) => tickTitles[i].includes(info.name) && tickTitles[i].split("\n").length > 1), tickTitles);
      // 1P | 3P switch left of 3P-code | 3P-all; 3P by default; 1P hides the mode switch and the header halves
      const viewBtn = (v) => view.locator(`#viewSwitch .seg-btn[data-view="${v}"]`);
      ok("1P/3P switch: 3P pressed when the popup opens", await viewBtn(MATRIX_VIEW.THIRD).getAttribute("aria-pressed") === "true");
      const ALIGN_TOLERANCE_PX = 1;                                     // sub-pixel rounding
      const switchOffset = () => view.evaluate(() => document.getElementById("viewSwitch").getBoundingClientRect().left -
        document.querySelector("#mxHead th:nth-child(2)").getBoundingClientRect().left);
      ok("1P/3P switch: starts where the Image column starts", Math.abs(await switchOffset()) <= ALIGN_TOLERANCE_PX, await switchOffset());
      const barFits = () => view.evaluate(() => {
        const bar = document.querySelector(".mx-bar").getBoundingClientRect();
        const mode = document.getElementById("modeSwitch").getBoundingClientRect();
        const acts = document.querySelector(".mx-actions").getBoundingClientRect();
        const oneLine = [...document.querySelectorAll(".mx-actions .action-btn")].every((b) => b.scrollHeight <= b.clientHeight);
        return { fits: acts.right <= bar.right && mode.right <= acts.left && oneLine, mode: mode.right, acts: acts.left, right: acts.right, bar: bar.right };
      });
      ok("matrix bar: switches and buttons on one line, nothing overlaps", (await barFits()).fits, await barFits());
      ok("1P/3P switch: left of the 3P-code/3P-all switch",
         await view.evaluate(() => document.getElementById("viewSwitch").nextElementSibling === document.getElementById("modeSwitch")));
      const shownHeader = async () => (await view.locator("#mxHead th.host-col").innerText()).trim();   // as displayed (capitals)
      ok("3P: host column header", await shownHeader() === HOST_HEADER_SHOWN[MATRIX_VIEW.THIRD], await shownHeader());
      await viewBtn(MATRIX_VIEW.FIRST).click(); await view.waitForTimeout(SETTLE_MS);
      ok("1P: header, the CODE | ALL switch stays (generic), no header halves",
         await shownHeader() === HOST_HEADER_SHOWN[MATRIX_VIEW.FIRST] && await view.locator("#modeSwitch").isVisible() &&
         await view.locator("#mxHead .half").count() === 0);
      await viewBtn(MATRIX_VIEW.THIRD).click(); await view.waitForTimeout(SETTLE_MS);
      ok("3P again: the mode switch is back", await view.locator("#modeSwitch").isVisible());
      ok("1P/3P switch: still aligned with the Image column", Math.abs(await switchOffset()) <= ALIGN_TOLERANCE_PX, await switchOffset());
      ok("slider: Mild's hover lists the protections", (tickTitles[LEVEL.MILD - LEVEL_INFO[0].level] || "").includes(PROTECTIONS[0].label));
      // Owner 2026-12-04: the whitelist is the LAST protection bullet, and only at the levels where it is applied
      const tickOf = (lvl) => (tickTitles[lvl - LEVEL_INFO[0].level] || "").split("\n");
      for (const lvl of PROTECTION_LEVELS) {
        const bullets = tickOf(lvl).filter((l) => l.startsWith(BULLET));
        const wl = bullets.filter((l) => l.includes(WHITELIST_WORD));
        ok(`slider: level ${lvl}'s protections ${WHITELIST_LEVELS.includes(lvl) ? "end with" : "do not mention"} the whitelist`,
           WHITELIST_LEVELS.includes(lvl) ? wl.length === 1 && bullets[bullets.length - 1] === wl[0] : wl.length === 0, bullets);
      }
      await view.close();
      // My rules: its own popup window; a second click brings that window back instead of opening another
      const rulesUrl = `chrome-extension://${extId}/${RULES_PAGE}`;
      const rulesWindows = async () => (await sw.evaluate(async () => (await chrome.windows.getAll({ populate: true }))
        .map((w) => ({ type: w.type, urls: (w.tabs || []).map((t) => t.url || "") })))).filter((w) => w.urls.some((u) => u.startsWith(rulesUrl)));
      for (let click = 0; click < 2; click++) {
        const v = await ctx.newPage();                                    // the popup closes itself after the click
        await v.goto(`chrome-extension://${extId}/ui/popup.html?tabId=${tabIdOfPage}`);
        await v.waitForTimeout(SETTLE_MS);
        await v.locator("#rulesBtn").click().catch(() => {});
        await new Promise((r) => setTimeout(r, SETTLE_MS));
        if (!v.isClosed()) await v.close();
      }
      const rw = await rulesWindows();
      ok("My rules: one popup window, also after a second click", rw.length === 1 && rw[0].type === "popup", rw);
      for (const p of ctx.pages()) if (p.url().startsWith(rulesUrl)) await p.close();
    }

    // Site-scoped allow (temporary)
    res = await sendT(MSG.MATRIX_CLICK, { scope: SITE, dest: TRACKER, column: COLUMN.SCRIPT, action: ALLOW });
    ok("click: temporary change counted for the site", res.ok && res.data.matrix.tempCount.site === 1, res);
    b = await loadAndCollect();
    ok("site allow: tracker script loads", !b.has(`${TRACKER}/t.js`), [...b]);

    // Global row block (temporary). Level 2 is 3P-code by default: the row covers code only
    res = await sendT(MSG.MATRIX_CLICK, { scope: SCOPE_GLOBAL, dest: TRACKER, column: ANY_COLUMN, action: BLOCK });
    ok("3P-code is Smart's default", res.ok && res.data.contentMode === CONTENT_MODE.CODE && res.data.matrix.inForce[COLUMN.IMAGE] === false, res.data && res.data.contentMode);
    b = await loadAndCollect();
    ok("3P-code: the row block leaves image and fetch alone", !b.has(`${TRACKER_PIX}/p.gif`) && !b.has(`${TRACKER}/api`), [...b]);
    // switch level 2 to 3P-all: the row now covers every type, and the level blocks every type
    res = await sendT(MSG.SET_CONTENT_MODE, { mode: CONTENT_MODE.ALL });
    ok("3P-all set for Smart", res.ok && res.data.contentMode === CONTENT_MODE.ALL && res.data.matrix.inForce[COLUMN.IMAGE] === true, res.data && res.data.contentMode);
    b = await loadAndCollect();
    ok("global row block: subdomain image blocked", b.has(`${TRACKER_PIX}/p.gif`), [...b]);
    ok("global row block: fetch blocked", b.has(`${TRACKER}/api`), [...b]);
    ok("site cell beats global row: script still loads", !b.has(`${TRACKER}/t.js`), [...b]);
    await sendT(MSG.SET_CONTENT_MODE, { mode: CONTENT_MODE.CODE });                 // back to the default

    // Save the site scope, revert Everywhere
    res = await sendT(MSG.MATRIX_SAVE, { scope: SITE });
    ok("save: site count 0, Everywhere count 1", res.ok && res.data.matrix.tempCount.site === 0 && res.data.matrix.tempCount.global === 1, res.data && res.data.matrix.tempCount);
    res = await sendT(MSG.MATRIX_REVERT, { scope: SCOPE_GLOBAL });
    ok("revert: no temporary change left", res.ok && res.data.matrix.tempCount.global === 0);
    const session = await sw.evaluate(() => chrome.declarativeNetRequest.getSessionRules());
    ok("no temporary change → no session rules", session.length === 0, session.length);
    b = await loadAndCollect();
    ok("after revert: image back", !b.has(`${TRACKER_PIX}/p.gif`), [...b]);
    ok("saved site allow still holds", !b.has(`${TRACKER}/t.js`), [...b]);

    // 1P | 3P view (owner 2026-12-04): the site's own hosts; the levels never block them; a 1P rule counts for this
    // site at the page's level only, and acts on every column whatever the content mode (Smart is 3P-code here)
    ok("3P view (default): no first-party row", !(await sendT(MSG.GET_POPUP)).data.matrix.rows.some((r) => r.host === SITE));
    res = await sendT(MSG.GET_POPUP, { view: MATRIX_VIEW.FIRST });
    {
      const m1 = res.ok ? res.data.matrix : null;
      const own = m1 && m1.rows.length === 1 ? m1.rows[0] : null;
      ok("1P view: only this site, its subdomains under it", !!own && own.host === SITE && own.children.some((c) => c.host === OWN_HOST),
         m1 && m1.rows.map((r) => r.host));
      ok("1P view: no column-header rules; CODE (Smart's default) leaves the image column alone", !!m1 && m1.columnRules === null &&
         m1.inForce[COLUMN.SCRIPT] && !m1.inForce[COLUMN.IMAGE], m1 && m1.inForce);
      ok("1P view: the level does not block the site's own image", !!own && own.cells[COLUMN.IMAGE].action === ALLOW && own.cells[COLUMN.IMAGE].level === null,
         own && own.cells[COLUMN.IMAGE]);
    }
    b = await loadAndCollect();
    ok("1P: the site's own image loads without a rule", !b.has(OWN_IMG_KEY), [...b]);
    await sendT(MSG.SET_CONTENT_MODE, { mode: CONTENT_MODE.ALL });   // CODE | ALL is generic: ALL lets the 1P image rule act
    res = await sendT(MSG.MATRIX_CLICK, { scope: SITE, dest: OWN_HOST, column: COLUMN.IMAGE, action: BLOCK, view: MATRIX_VIEW.FIRST });
    {
      const ch = res.ok ? res.data.matrix.rows[0].children.find((c) => c.host === OWN_HOST) : null;
      ok("1P click: a rule for this site at the page's level (never every level)", !!ch && ch.cells[COLUMN.IMAGE].action === BLOCK &&
         ch.cells[COLUMN.IMAGE].ruleLevel === LEVEL.SMART, ch && ch.cells[COLUMN.IMAGE]);
    }
    b = await loadAndCollect();
    ok("1P rule (ALL): the site's own image blocked", b.has(OWN_IMG_KEY), [...b]);
    await sendT(MSG.SET_CONTENT_MODE, { mode: CONTENT_MODE.CODE });
    b = await loadAndCollect();
    ok("1P rule (CODE): no effect on images, as for third parties", !b.has(OWN_IMG_KEY), [...b]);
    await sendT(MSG.MATRIX_REVERT, { scope: SITE });
    b = await loadAndCollect();
    ok("1P rule reverted: the image loads again", !b.has(OWN_IMG_KEY), [...b]);

    // 3D: the site allow was clicked at level 2, so it counts at level 2 only
    res = await sendT(MSG.SET_LEVEL, { level: LEVEL.HIGH });
    b = await loadAndCollect();
    ok("High: cdn host script allowed", !b.has(`${CDN_HOST}/lib.js`), [...b]);
    ok("High: the built-in whitelist no longer counts", b.has(`${WHITELIST_HOST}/wl.js`), [...b]);
    ok("3D: the Smart site allow does not count at High", b.has(`${TRACKER}/t.js`), [...b]);
    res = await sendT(MSG.SET_LEVEL, { level: LEVEL.STRICT });
    b = await loadAndCollect();
    ok("Strict: cdn host script blocked", b.has(`${CDN_HOST}/lib.js`), [...b]);
    ok("Strict (3P-all by default): the level blocks the 3P image and fetch too", b.has(`${TRACKER_PIX}/p.gif`) && b.has(`${TRACKER}/api`), [...b]);
    ok("Strict: tracker script blocked (no rule for Strict yet)", b.has(`${TRACKER}/t.js`), [...b]);
    res = await sendT(MSG.MATRIX_CLICK, { scope: SITE, dest: TRACKER, column: COLUMN.SCRIPT, action: ALLOW });
    const own4 = res.ok && res.data.matrix.rows.find((r) => r.host === TRACKER).cells[COLUMN.SCRIPT];
    ok("3D: a click at Strict writes a Strict site rule", !!own4 && own4.ownLevel.site === LEVEL.STRICT && res.data.matrix.clickLevel.site === LEVEL.STRICT, own4);
    b = await loadAndCollect();
    ok("Strict: the Strict allow beats the strict level", !b.has(`${TRACKER}/t.js`), [...b]);
    res = await sendT(MSG.MATRIX_CLICK, { scope: SCOPE_GLOBAL, dest: TRACKER_PIX, column: COLUMN.IMAGE, action: BLOCK });
    const g = res.ok && res.data.matrix.rows.find((r) => r.host === TRACKER).children.find((c) => c.host === TRACKER_PIX).cells[COLUMN.IMAGE];
    ok("3D: an Everywhere click is for all levels", !!g && g.ownLevel.global === ANY_LEVEL, g);
    res = await sendT(MSG.SET_LEVEL, { level: LEVEL.OFF });
    b = await loadAndCollect();
    // Owner 2026-12-04 (1.0.10): level 1 is completely off — not even an all-levels rule counts there
    ok("Off: the all-levels block does not count at level 1", !b.has(`${TRACKER_PIX}/p.gif`), [...b]);
    ok("Off: nothing blocked by 3D Matrix at all (only the other extension's fetch)", b.size === 1 && b.has(`${TRACKER}${OTHER_EXT_BLOCK_PATH}`), [...b]);
    res = await sendT(MSG.GET_POPUP);
    ok("Off: the popup takes no clicks at level 1", res.ok && res.data.matrix.rulesOn === false && res.data.matrix.clickLevel.site === null &&
       Object.values(res.data.matrix.inForce).every((v) => v === false), res.data && res.data.matrix && [res.data.matrix.rulesOn, res.data.matrix.clickLevel]);
    await sendT(MSG.MATRIX_REVERT, { scope: SCOPE_GLOBAL });
    await sendT(MSG.SET_LEVEL, { level: LEVEL.HIGH });
    res = await sendT(MSG.SET_LEVEL, { level: LEVEL.STRICT });

    // Lock: pin level 4 to the site, global goes back to the previous level (3)
    res = await sendT(MSG.TOGGLE_LOCK);
    ok("lock: site locked at Strict, global back to High", res.ok && res.data.lockedLevel === LEVEL.STRICT && res.data.globalLevel === LEVEL.HIGH, res.data && [res.data.lockedLevel, res.data.globalLevel]);
    {                                                                 // locked: the slider still explains itself
      const v = await ctx.newPage();
      await v.goto(`chrome-extension://${extId}/ui/popup.html?tabId=${tabIdOfPage}`);
      await v.waitForTimeout(SETTLE_MS);
      const t = await v.locator("#tickRow .tick").first().evaluate((b) => ({ dis: b.getAttribute("aria-disabled"), title: b.title, disabled: b.disabled }));
      ok("lock: slider ticks keep their hover text and say how to unlock", t.dis === "true" && !t.disabled && t.title.includes("unlock"), t);
      await v.close();
    }
    b = await loadAndCollect();
    ok("lock: cdn script still blocked on the locked site", b.has(`${CDN_HOST}/lib.js`), [...b]);
    ok("lock at Strict: the Strict site rule still counts", !b.has(`${TRACKER}/t.js`), [...b]);

    // My rules page: typed rules work like clicks; a wrong line refuses the whole text; commit makes them permanent
    await sendT(MSG.TOGGLE_LOCK);                                      // unlock again, global level 3
    const rulesPage = await ctx.newPage();
    await rulesPage.goto(`chrome-extension://${extId}/ui/rules.html`);
    const rulesMsg = (type, extra = {}) => rulesPage.evaluate(([t, e]) => chrome.runtime.sendMessage({ type: t, ...e }), [type, extra]);
    let rr = await rulesMsg(MSG.RULES_GET);
    const asRows = (list) => list.map((r) => ({ level: String(r.level), site: r.scope, dest: r.dest, type: r.column, action: r.action }));
    const current = asRows(rr.data.rows);
    const added = { level: ANY_LEVEL, site: SCOPE_GLOBAL, dest: CDN_HOST, type: COLUMN.SCRIPT, action: BLOCK };
    rr = await rulesMsg(MSG.RULES_SET_TEMP, { rows: [...current, added, { ...added, dest: "" }] });
    ok("sheet: a wrong row refuses the whole sheet, row number given", rr.ok && rr.data.errors.length === 1 && rr.data.errors[0].row === current.length + 1, rr.data && rr.data.errors);
    rr = await rulesMsg(MSG.RULES_SET_TEMP, { rows: [...current, added] });
    ok("sheet: the new row is a temporary rule (status temp)", rr.ok && rr.data.rows.some((r) => r.dest === CDN_HOST && r.status === RULE_STATUS.TEMP), rr.data && rr.data.rows);
    b = await loadAndCollect();
    ok("sheet rule: cdn script blocked although High allows it", b.has(`${CDN_HOST}/lib.js`), [...b]);
    res = await sendT(MSG.GET_POPUP);
    const vendorRow = res.data.matrix.rows.find((r) => r.host === VENDOR);
    const cdnCell = vendorRow && vendorRow.children.find((c) => c.host === CDN_HOST);
    ok("sheet rule shows in the popup matrix (Everywhere fill on the cell)", !!cdnCell && cdnCell.cells[COLUMN.SCRIPT].own.global === BLOCK, cdnCell && cdnCell.cells[COLUMN.SCRIPT]);
    rr = await rulesMsg(MSG.RULES_COMMIT);
    const dyn = await sw.evaluate(() => chrome.declarativeNetRequest.getDynamicRules());
    ok("commit: all saved, no temporary change, no session rules", rr.ok && rr.data.tempCount === 0 && rr.data.rows.every((r) => r.status === RULE_STATUS.SAVED) &&
       (await sw.evaluate(() => chrome.declarativeNetRequest.getSessionRules())).length === 0 && dyn.some((r) => (r.condition.requestDomains || []).includes(CDN_HOST)));
    const parsed = await rulesMsg(MSG.RULES_PARSE, { text: rr.data.permanentText });
    ok("export text reads back as the same rules", parsed.ok && parsed.data.rules.length === rr.data.rows.length && !parsed.data.errors.length, parsed.data);
    // delete one saved row and add one: the sheet shows deleted + temp (kept for the screenshot, reverted after)
    const committed = rr.data.rows;
    const [first, ...rest] = asRows(committed);
    rr = await rulesMsg(MSG.RULES_SET_TEMP, { rows: [...rest, { ...added, dest: TRACKER_PIX, type: COLUMN.IMAGE, level: String(LEVEL.HIGH) }] });
    ok("sheet: a deleted saved row shows as deleted, a new row as temp", rr.ok && rr.data.removed.length === 1 && rr.data.removed[0].dest === first.dest &&
       rr.data.rows.some((r) => r.dest === TRACKER_PIX && r.status === RULE_STATUS.TEMP), rr.data && [rr.data.removed, rr.data.rows]);
    if (SHOT) {
      for (const theme of [THEME.LIGHT, THEME.DARK]) {
        await sendT(MSG.SET_THEME, { theme });
        await rulesPage.setViewportSize({ width: RULES_SHOT_W, height: RULES_SHOT_H });
        await rulesPage.reload();
        await rulesPage.waitForTimeout(SETTLE_MS);
        await rulesPage.screenshot({ path: `${SHOT}-rules-${theme}.png` });
      }
    }
    await rulesMsg(MSG.RULES_REVERT);
    await rulesMsg(MSG.RULES_SET_TEMP, { rows: asRows(committed).filter((r) => r.dest !== CDN_HOST) });
    await rulesMsg(MSG.RULES_COMMIT);                                  // leave the screenshot scenario as before
    await rulesPage.close();
    await sendT(MSG.TOGGLE_LOCK);                                      // lock again: the screenshot section unlocks

    // Screenshot of the detached popup view
    if (SHOT) {
      await sendT(MSG.TOGGLE_LOCK);
      await sendT(MSG.SET_LEVEL, { level: SHOT_LEVEL });
      await sendT(MSG.MATRIX_CLICK, { scope: SCOPE_GLOBAL, dest: TRACKER_PIX, column: COLUMN.IMAGE, action: BLOCK });
      await sendT(MSG.MATRIX_CLICK, { scope: SITE, dest: VENDOR, column: ANY_COLUMN, action: BLOCK });
      await loadAndCollect();
      for (const theme of [THEME.LIGHT, THEME.DARK]) {
        await sendT(MSG.SET_THEME, { theme });
        const view = await ctx.newPage();
        await view.setViewportSize({ width: POPUP_W, height: SHOT_H });
        await view.goto(`chrome-extension://${extId}/ui/popup.html?tabId=${tabIdOfPage}`);
        await view.waitForTimeout(SETTLE_MS);
        await view.locator("tr", { hasText: TRACKER }).locator(".fold").first().click();   // unfold the tracker subdomains
        await view.waitForTimeout(SETTLE_MS);
        await view.screenshot({ path: `${SHOT}-${theme}.png` });
        await view.close();
      }
      {                                                               // the 1P view (owner 2026-12-04), light theme
        await sendT(MSG.SET_THEME, { theme: THEME.LIGHT });
        const view = await ctx.newPage();
        await view.setViewportSize({ width: POPUP_W, height: SHOT_H });
        await view.goto(`chrome-extension://${extId}/ui/popup.html?tabId=${tabIdOfPage}`);
        await view.waitForTimeout(SETTLE_MS);
        await view.locator(`#viewSwitch .seg-btn[data-view="${MATRIX_VIEW.FIRST}"]`).click();
        await view.waitForTimeout(SETTLE_MS);
        await view.locator("tr", { hasText: SITE }).locator(".fold").first().click();       // unfold the site's subdomains
        await view.waitForTimeout(SETTLE_MS);
        await view.screenshot({ path: `${SHOT}-1p.png` });
        await view.close();
      }
      await sendT(MSG.SET_THEME, { theme: THEME.AUTO });
      console.log(`screenshots: ${SHOT}-light.png, ${SHOT}-dark.png, ${SHOT}-1p.png`);
    }
  } finally {
    await ctx.close();
    server.close();
    plainServer.close();
    rmSync(profile, { recursive: true, force: true });               // release the temporary profile
    rmSync(certDir, { recursive: true, force: true });               // …and the throw-away certificate
    rmSync(otherExt, { recursive: true, force: true });              // …and the stand-in extension
  }
  console.log(failed ? `e2e-matrix: ${failed} FAILED` : "e2e-matrix: ALL PASS");
  process.exit(failed ? EXIT.FAILED : EXIT.OK);
}

main().catch((e) => {
  console.error("e2e-matrix: DID NOT RUN —", e);
  server.close();
  plainServer.close();
  rmSync(certDir, { recursive: true, force: true });
  process.exit(EXIT.DID_NOT_RUN);
});
