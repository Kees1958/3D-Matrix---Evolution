// ── tools/check-lasterror.mjs ─────────────────────────────────────────────────
// Regression check for "Unchecked runtime.lastError" in the service worker (what Chrome lists on the extensions
// page under Errors). Loads the extension in real Chrome, opens and closes tabs fast — the per-tab toolbar icon is
// then set for tabs that are already gone (core/icon.js) — and listens to the worker's log over the DevTools
// protocol. Passes when no such message appears.
// Usage: NODE_PATH=<global node_modules> node tools/check-lasterror.mjs [--chrome /path/to/chrome]
// ─────────────────────────────────────────────────────────────────────────────

import { createRequire } from "node:module";
import { EXT_NAME } from "../data/constants.js";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");

// ── Settings (single place) ──────────────────────────────────────────────────
const HERE = dirname(fileURLToPath(import.meta.url));
const EXT_DIR = resolve(HERE, "..");
const EXT_WORKER = "/background.js";                      // = manifest background.service_worker
const argOf = (name) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : null; };
const CHROME = argOf("chrome") || "/usr/bin/google-chrome";
const DEBUG_PORT = 9334;                                  // DevTools port of the Chrome started here
const START_WAIT_MS = 3000;                               // Chrome + extension start-up
const ROUNDS = 25;                                        // tabs opened and closed at once
const SETTLE_MS = 1500;                                   // late errors arrive after the calls
const TAB_URL = "data:text/html,<p>x</p>";                // no network needed; onUpdated still fires
const NEEDLE = "Unchecked runtime.lastError";
const EXIT_WAIT_MS = 5000;                                // Chrome must be gone before its profile is removed
const RM_RETRIES = 5, RM_RETRY_MS = 200;

// ── Run ──────────────────────────────────────────────────────────────────────
const profile = mkdtempSync(join(tmpdir(), "3dme-lasterr-"));
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${profile}`,
  `--disable-extensions-except=${EXT_DIR}`, `--load-extension=${EXT_DIR}`, "--no-first-run", "about:blank"],
  { stdio: "ignore", detached: true });                    // own process group: stopped as a whole below
let browser = null;
let failed = true;
try {
  await new Promise((r) => setTimeout(r, START_WAIT_MS));
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${DEBUG_PORT}`);
  const cdp = await browser.newBrowserCDPSession();
  const { targetInfos } = await cdp.send("Target.getTargets");
  // our worker: the extension service worker at EXT_WORKER whose manifest name is EXT_NAME
  const candidates = targetInfos.filter((t) => t.type === "service_worker" && t.url.endsWith(EXT_WORKER));
  const logs = [];
  let ours = null;
  let msgId = 1;
  cdp.on("Target.receivedMessageFromTarget", (e) => {
    const m = JSON.parse(e.message);
    if (m.method === "Log.entryAdded") logs.push({ session: e.sessionId, text: m.params.entry.text });
    if (m.method === "Runtime.consoleAPICalled") logs.push({ session: e.sessionId, text: m.params.args.map((a) => a.value ?? a.description).join(" ") });
    if (m.result?.result?.value === true) ours = e.sessionId;
  });
  const sendTo = (sessionId, method, params = {}) =>
    cdp.send("Target.sendMessageToTarget", { sessionId, message: JSON.stringify({ id: msgId++, method, params }) });
  for (const t of candidates) {
    const { sessionId } = await cdp.send("Target.attachToTarget", { targetId: t.targetId, flatten: false });
    await sendTo(sessionId, "Runtime.enable");
    await sendTo(sessionId, "Log.enable");
    await sendTo(sessionId, "Runtime.evaluate", { expression: `chrome.runtime.getManifest().name === ${JSON.stringify(EXT_NAME)}` });
  }
  await new Promise((r) => setTimeout(r, SETTLE_MS));
  if (!ours) throw new Error(`${EXT_NAME}'s service worker not found`);
  // open and close tabs at once: the icon update for each tab arrives after it is gone
  await sendTo(ours, "Runtime.evaluate", { awaitPromise: true, expression: `(async () => {
    for (let i = 0; i < ${ROUNDS}; i++) {
      const t = await chrome.tabs.create({ url: ${JSON.stringify(TAB_URL)}, active: i % 2 === 0 });
      chrome.tabs.remove(t.id).catch(() => {});
    }
  })()` });
  await new Promise((r) => setTimeout(r, SETTLE_MS));
  const hits = logs.filter((l) => l.session === ours && l.text.includes(NEEDLE));
  failed = hits.length > 0;
  console.log(failed ? `check-lasterror: FAIL (${hits.length})\n  ${hits.map((h) => h.text).join("\n  ")}` : `check-lasterror: PASS (${ROUNDS} tabs opened and closed, no "${NEEDLE}")`);
} catch (e) {
  console.log("check-lasterror: ERROR", e.message.split("\n")[0]);
} finally {                                                // release browser, process and profile on every path
  if (browser) await browser.close().catch(() => {});
  const exited = once(chrome, "exit");
  try { process.kill(-chrome.pid); } catch { chrome.kill(); }   // Chrome and its helper processes
  await Promise.race([exited, new Promise((r) => setTimeout(r, EXIT_WAIT_MS))]);
  try { rmSync(profile, { recursive: true, force: true, maxRetries: RM_RETRIES, retryDelay: RM_RETRY_MS }); }
  catch (e) { console.log(`check-lasterror: could not remove ${profile} (${e.code})`); }   // best effort
}
process.exit(failed ? 1 : 0);
