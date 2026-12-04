// ── tools/bench-speedometer.mjs ───────────────────────────────────────────────
// Speedometer 3 in headless Chrome: no extension · this extension · this extension without its request recorder
// (core/recorder.js not started — a patched copy in a temporary folder). Variants run in rotation, ROUNDS times, so
// slow drift of the machine spreads over all of them. Prints each score and the mean per variant.
// Usage: NODE_PATH=<global node_modules> node tools/bench-speedometer.mjs --speedometer <checkout> [--rounds N]
//        [--iterations N] [--chrome /path/to/chrome] [--compare "<label>=<unpacked extension folder>"]
//        --compare adds one more variant (e.g. "3P Matrix 5.2.0=/path/to/3p-matrix-lite"); each extension runs at its
//        own install defaults.
// ─────────────────────────────────────────────────────────────────────────────

import { createRequire } from "node:module";
import { createServer } from "node:http";
import { mkdtempSync, rmSync, cpSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname, extname, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");

// ── Settings (single place) ──────────────────────────────────────────────────
const HERE = dirname(fileURLToPath(import.meta.url));
const EXT_DIR = resolve(HERE, "..");
const args = process.argv.slice(2);
const argOf = (name) => { const i = args.indexOf(`--${name}`); return i === -1 ? null : args[i + 1]; };
const SPEEDOMETER_DIR = argOf("speedometer");
const CHROME = argOf("chrome") || "/usr/bin/google-chrome";
const ROUNDS = Number(argOf("rounds")) || 3;                 // runs per variant
const ITERATIONS = Number(argOf("iterations")) || 5;         // Speedometer's own iterations per run (its default is 10)
const PORT = 8901;                                           // local static server for the Speedometer checkout
const RUN_TIMEOUT_MS = 15 * 60 * 1000;                       // one Speedometer run
const POLL_MS = 2000;
const START_WAIT_MS = 2000;                                  // extension service worker start-up
const VIEWPORT = Object.freeze({ width: 1280, height: 900 });
const COMPARE = argOf("compare");                            // "<label>=<folder>" or null
const COMPARE_SEPARATOR = "=";
const RECORDER_START = "Recorder.start();";                 // background.js line the "no recorder" variant drops
const MIME = Object.freeze({ ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2" });

if (!SPEEDOMETER_DIR || !existsSync(join(SPEEDOMETER_DIR, "index.html"))) {
  console.error("bench-speedometer: --speedometer <checkout of github.com/WebKit/Speedometer> is required");
  process.exit(2);
}

// ── Static server (no caching, like Speedometer's own dev server) ────────────
const root = resolve(SPEEDOMETER_DIR);
const server = createServer((req, res) => {
  const path = normalize(join(root, decodeURIComponent(new URL(req.url, "http://x").pathname)));
  const file = path.endsWith("/") ? join(path, "index.html") : path;
  if (!file.startsWith(root) || !existsSync(file)) { res.writeHead(404); res.end(); return; }   // guard: stay in root
  res.writeHead(200, { "content-type": MIME[extname(file)] || "application/octet-stream", "cache-control": "no-store" });
  res.end(readFileSync(file));
});

// ── Variants ─────────────────────────────────────────────────────────────────
const temps = [];
function noRecorderCopy() {
  const dir = mkdtempSync(join(tmpdir(), "3dme-bench-norec-"));
  temps.push(dir);
  cpSync(EXT_DIR, dir, { recursive: true });
  const bg = readFileSync(join(dir, "background.js"), "utf8");
  if (!bg.includes(RECORDER_START)) throw new Error(`background.js has no "${RECORDER_START}" line`);
  writeFileSync(join(dir, "background.js"), bg.replace(RECORDER_START, "/* recorder off for this benchmark */"));
  return dir;
}
const VARIANTS = [
  { name: "no extension", ext: null },
  { name: "3D Matrix", ext: EXT_DIR },
  { name: "3D Matrix, recorder off", ext: noRecorderCopy() },
  ...(COMPARE ? [compareVariant(COMPARE)] : [])
];
function compareVariant(spec) {
  const at = spec.indexOf(COMPARE_SEPARATOR);
  const name = spec.slice(0, at), dir = resolve(spec.slice(at + 1));
  if (at < 1 || !existsSync(join(dir, "manifest.json"))) throw new Error(`--compare "${spec}": expected "<label>=<extension folder>"`);
  return { name, ext: dir };
}

async function runOnce(ext) {
  const profile = mkdtempSync(join(tmpdir(), "3dme-bench-profile-"));
  const extArgs = ext ? [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`] : [];
  const ctx = await chromium.launchPersistentContext(profile, { executablePath: CHROME, headless: true, viewport: VIEWPORT,
    args: [...extArgs, "--no-first-run", "--no-proxy-server"] });
  try {
    await new Promise((r) => setTimeout(r, START_WAIT_MS));
    const page = await ctx.newPage();
    await page.goto(`http://localhost:${PORT}/index.html?startAutomatically=true&iterationCount=${ITERATIONS}`);
    const deadline = Date.now() + RUN_TIMEOUT_MS;
    while (Date.now() < deadline) {
      const score = await page.evaluate(() => document.getElementById("result-number")?.textContent || "");
      if (score) return score;
      await page.waitForTimeout(POLL_MS);
    }
    return "timeout";
  } finally {                                                // release browser and profile on every path
    await ctx.close().catch(() => {});
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

async function main() {
  await new Promise((r) => server.listen(PORT, r));
  const scores = new Map(VARIANTS.map((v) => [v.name, []]));
  try {
    for (let round = 0; round < ROUNDS; round++) {
      const order = VARIANTS.map((_, i) => VARIANTS[(i + round) % VARIANTS.length]);   // rotate the order
      for (const v of order) {
        const s = await runOnce(v.ext);
        console.log(`round ${round + 1}  ${v.name.padEnd(26)} ${s}`);
        scores.get(v.name).push(Number.parseFloat(s));
      }
    }
  } finally {
    server.close();
    for (const d of temps) rmSync(d, { recursive: true, force: true });
  }
  console.log("\nmean (Speedometer score, higher = faster)");
  const base = mean(scores.get(VARIANTS[0].name));
  for (const [name, list] of scores) {
    const m = mean(list);
    console.log(`  ${name.padEnd(26)} ${m.toFixed(2)}  (${list.map((x) => x.toFixed(2)).join(", ")})  ${((m / base - 1) * 100).toFixed(1)}%`);
  }
}
function mean(list) { const ok = list.filter(Number.isFinite); return ok.reduce((a, b) => a + b, 0) / (ok.length || 1); }

main().catch((e) => { console.error("bench-speedometer: failed —", e); process.exit(1); });
