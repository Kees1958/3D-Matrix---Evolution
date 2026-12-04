// ── core/apply-manager.js ─────────────────────────────────────────────────────
// The ONE place that pushes rules into Chrome: dynamic rules (levels + permanent matrix) and session rules
// (the temporary band). Everything it applies comes from the pure builder (core/rule-builder.js).
//
// Public interface:
//   applyAll(state, edits) — Promise<{ dynamic, session }> rule counts
//
// Guards:
//   - Serialized + coalescing: one apply at a time; while one runs only the LATEST request waits.
//   - Regex check: every regexFilter is checked with isRegexSupported() (cached) — one refused regex would
//     otherwise fail the whole atomic update and leave the user without rules.
//   - Dirty check: a set equal to what Chrome already holds is not written again (canonical key, kept in memory;
//     unknown after a service-worker restart → compared with Chrome's own get*Rules()). A failed write forgets
//     the key, so the next apply always writes.
// ─────────────────────────────────────────────────────────────────────────────

import { CDN_HOST_REGEX, LOG_PREFIX } from "../data/constants.js";
import { buildDynamicRules, buildSessionRules, collectRegexes } from "./rule-builder.js";

const _regexOk = new Map();                   // regex → boolean (service-worker life)
let _dynamicKey = null;
let _sessionKey = null;

async function isRegexOk(regex) {
  if (_regexOk.has(regex)) return _regexOk.get(regex);
  let ok = false;
  try {
    const res = await chrome.declarativeNetRequest.isRegexSupported({ regex, isCaseSensitive: false });
    ok = !!(res && res.isSupported);
    if (!ok) console.warn(LOG_PREFIX, "regex refused by DNR:", res && res.reason, regex);
  } catch (e) { console.warn(LOG_PREFIX, "isRegexSupported failed:", e); }
  _regexOk.set(regex, ok);
  return ok;
}

async function dropRefusedRegexes(rules) {
  const bad = new Set();
  for (const rx of collectRegexes(rules)) if (!(await isRegexOk(rx))) bad.add(rx);
  return bad.size ? rules.filter((r) => !bad.has(r.condition.regexFilter)) : rules;
}

function canonical(v) {
  if (Array.isArray(v)) return v.map(canonical);
  if (v && typeof v === "object") return Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonical(v[k])]));
  return v;
}
function keyOf(rules) { return JSON.stringify([...rules].sort((a, b) => a.id - b.id).map(canonical)); }

// One code path for both sets: get/update = the Chrome calls, lastKey/setKey = that set's remembered key.
async function write(rules, get, update, lastKey, setKey) {
  const key = keyOf(rules);
  if (key === lastKey) return rules.length;
  setKey(null);                                               // guard: unknown until the write succeeded
  const existing = await get();
  if (keyOf(existing) !== key) await update({ removeRuleIds: existing.map((r) => r.id), addRules: rules });
  setKey(key);
  return rules.length;
}

async function runOnce({ state, edits }) {
  const opts = { cdnRegexSupported: await isRegexOk(CDN_HOST_REGEX) };
  const out = { dynamic: 0, session: 0 };
  const dnr = chrome.declarativeNetRequest;
  try {
    out.dynamic = await write(await dropRefusedRegexes(buildDynamicRules(state, opts)),
      () => dnr.getDynamicRules(), (u) => dnr.updateDynamicRules(u), _dynamicKey, (k) => { _dynamicKey = k; });
  } catch (e) { console.error(LOG_PREFIX, "dynamic rules not applied:", e); }
  try {
    out.session = await write(await dropRefusedRegexes(buildSessionRules(state, edits, opts)),
      () => dnr.getSessionRules(), (u) => dnr.updateSessionRules(u), _sessionKey, (k) => { _sessionKey = k; });
  } catch (e) { console.error(LOG_PREFIX, "session rules not applied:", e); }
  return out;
}

// ── Serialized, coalescing apply ─────────────────────────────────────────────
let _running = null;
let _pending = null;
let _waiters = [];

function drain() {
  if (!_pending) return;
  const next = _pending, mine = _waiters;
  _pending = null; _waiters = [];                             // release: owned by this run now
  applyAll(next.state, next.edits).then((res) => mine.forEach((w) => w(res)));
}

export function applyAll(state, edits) {
  if (!_running) {
    _running = runOnce({ state, edits }).finally(() => { _running = null; drain(); });
    return _running;
  }
  _pending = { state, edits };                                 // newer request replaces an older pending one
  return new Promise((resolve) => _waiters.push(resolve));
}
