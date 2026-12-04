// ── data/state-storage.js ─────────────────────────────────────────────────────
// State schema, defaults, validation and chrome.storage.local access. THE only module that reads or
// writes the persistent state key.
//
// Public interface:
//   defaultState()        — a fresh default state
//   normalizeState(raw)   — a NEW validated state from any input (never mutates raw)
//   loadState()           — Promise<state> (normalized private copy)
//   saveState(state)      — Promise<state> (normalizes, writes, returns what was written)
//   withStateLock(fn)     — serializes read-modify-write cycles
//   parseLevel(v)         — LEVEL_MIN … LEVEL_MAX, or null
//   isValidTld(t)
//
// State shape:
//   schema          STATE_SCHEMA_VERSION
//   level           current global level · prevLevel: level before the last slider move (lock restores it)
//   startupLevel    level applied at every browser start
//   siteLocks       { [registeredDomain]: level } · siteLocksOrder: insertion order (FIFO eviction)
//   safeZone        { manualTlds[], excludedTlds[], tlds[] } — safer regions (level 3, Smart)
//   matrixRules     permanent matrix rules [{ scope, dest, column, action }] (core/matrix-model.js validates)
//   theme           THEME value (popup colour scheme; auto = follow the browser)
//   contentModes    { [level]: CONTENT_MODE } — what each level and your rules act on (core/content-mode.js)
//
// Guards: an in-memory snapshot (filled by the first load, replaced by every save, dropped by any outside
// change); every field falls back to its default on bad data; siteLocks/siteLocksOrder are rebuilt together.
// ─────────────────────────────────────────────────────────────────────────────

import { STORAGE_KEY_STATE, STATE_SCHEMA_VERSION, STATE_V1_LEVEL_MAP, LEVEL_MIN, LEVEL_MAX, DEFAULT_STARTUP_LEVEL,
         SITE_LOCKS_CAP, MANUAL_TLDS_CAP, SAFE_ZONE_TLDS_CAP, LOG_PREFIX, THEME, DEFAULT_THEME,
         CONTENT_MODE, DEFAULT_CONTENT_MODES } from "./constants.js";
import { BASE_TLDS } from "./tld-constants.js";
import { isValidHost } from "../util/domain.js";
import { normalizeRules } from "../core/matrix-model.js";

const TLD_RE = /^[a-z0-9-]{2,63}$|^xn--[a-z0-9-]{1,59}$/;

export function isValidTld(t) { return typeof t === "string" && TLD_RE.test(t); }

function clampLevel(v, fallback) {
  const n = Number(v);
  return Number.isInteger(n) && n >= LEVEL_MIN && n <= LEVEL_MAX ? n : fallback;
}
export function parseLevel(v) { return clampLevel(v, null); }
export function parseTheme(v) { return Object.values(THEME).includes(v) ? v : null; }
export function parseContentMode(v) { return Object.values(CONTENT_MODE).includes(v) ? v : null; }

export function defaultState() {
  return {
    schema: STATE_SCHEMA_VERSION,
    level: DEFAULT_STARTUP_LEVEL,
    prevLevel: DEFAULT_STARTUP_LEVEL,
    startupLevel: DEFAULT_STARTUP_LEVEL,
    siteLocks: {},
    siteLocksOrder: [],
    safeZone: { manualTlds: [], excludedTlds: [], tlds: BASE_TLDS.slice() },
    matrixRules: [],
    theme: DEFAULT_THEME,
    contentModes: { ...DEFAULT_CONTENT_MODES }
  };
}

function cleanTldList(list, cap) {
  const out = [];
  for (const t of Array.isArray(list) ? list : []) {
    if (isValidTld(t) && !out.includes(t)) out.push(t);
    if (out.length >= cap) break;
  }
  return out;
}

// Schema 1 (four levels) → 2 (five): every stored level number through STATE_V1_LEVEL_MAP — the global, previous and
// startup level, the site locks, each rule's level (ANY_LEVEL stays) and the per-level content modes. Returns a copy.
function migrateV1(r) {
  const map = (v) => (Object.prototype.hasOwnProperty.call(STATE_V1_LEVEL_MAP, v) ? STATE_V1_LEVEL_MAP[v] : v);
  const out = { ...r, level: map(r.level), prevLevel: map(r.prevLevel), startupLevel: map(r.startupLevel) };
  if (r.siteLocks && typeof r.siteLocks === "object") {
    out.siteLocks = Object.fromEntries(Object.entries(r.siteLocks).map(([site, lvl]) => [site, map(lvl)]));
  }
  if (Array.isArray(r.matrixRules)) {
    out.matrixRules = r.matrixRules.map((rule) => (rule && typeof rule === "object" ? { ...rule, level: map(rule.level) } : rule));
  }
  if (r.contentModes && typeof r.contentModes === "object") {
    out.contentModes = Object.fromEntries(Object.entries(r.contentModes).map(([lvl, mode]) => [String(map(Number(lvl))), mode]));
  }
  return out;
}

export function normalizeState(raw) {
  const given = (raw && typeof raw === "object") ? raw : {};
  const r = given.schema === 1 ? migrateV1(given) : given;
  const s = defaultState();
  s.level        = clampLevel(r.level, s.level);
  s.prevLevel    = clampLevel(r.prevLevel, s.level);
  s.startupLevel = clampLevel(r.startupLevel, s.startupLevel);

  const locks = (r.siteLocks && typeof r.siteLocks === "object") ? r.siteLocks : {};
  const order = Array.isArray(r.siteLocksOrder) ? r.siteLocksOrder : Object.keys(locks);
  for (const site of order) {
    if (!isValidHost(site) || Object.prototype.hasOwnProperty.call(s.siteLocks, site)) continue;
    const lvl = clampLevel(locks[site], null);
    if (lvl === null) continue;
    s.siteLocks[site] = lvl;
    s.siteLocksOrder.push(site);
  }
  while (s.siteLocksOrder.length > SITE_LOCKS_CAP) delete s.siteLocks[s.siteLocksOrder.shift()];

  const z = (r.safeZone && typeof r.safeZone === "object") ? r.safeZone : {};
  s.safeZone.manualTlds   = cleanTldList(z.manualTlds, MANUAL_TLDS_CAP);
  s.safeZone.excludedTlds = cleanTldList(z.excludedTlds, SAFE_ZONE_TLDS_CAP);
  if (Array.isArray(z.tlds)) s.safeZone.tlds = cleanTldList(z.tlds, SAFE_ZONE_TLDS_CAP);

  s.matrixRules = normalizeRules(r.matrixRules);
  s.theme = parseTheme(r.theme) || s.theme;
  const modes = (r.contentModes && typeof r.contentModes === "object") ? r.contentModes : {};
  for (let l = LEVEL_MIN; l <= LEVEL_MAX; l++) s.contentModes[l] = parseContentMode(modes[l]) || s.contentModes[l];
  return s;
}

export { migrateV1 as migrateStateV1 };                    // for tools/test-matrix.mjs

// ── Snapshot + storage access ────────────────────────────────────────────────
let _snapshot = null;                    // normalized state as last read/written, or null = unknown
let _generation = 0;                     // bumped by every write and outside change

function onStorageChanged(changes, area) {
  if (area === "local" && changes[STORAGE_KEY_STATE]) { _snapshot = null; _generation++; }   // only DROP, never apply
}
chrome.storage.onChanged.addListener(onStorageChanged);

export async function loadState() {
  if (_snapshot) return structuredClone(_snapshot);
  const gen = _generation;
  try {
    const stored = await chrome.storage.local.get(STORAGE_KEY_STATE);
    const clean = normalizeState(stored[STORAGE_KEY_STATE]);
    if (gen === _generation) _snapshot = clean;
    return structuredClone(clean);
  } catch (e) {
    console.error(LOG_PREFIX, "loadState failed — using defaults:", e);
    return defaultState();                                   // never cached: the next call retries
  }
}

export async function saveState(state) {
  const clean = normalizeState(state);
  _generation++;
  _snapshot = null;                                          // guard: unknown until the write succeeded
  await chrome.storage.local.set({ [STORAGE_KEY_STATE]: clean });
  _snapshot = clean;
  return structuredClone(clean);
}

let _lockTail = Promise.resolve();
export function withStateLock(fn) {
  const run = _lockTail.then(fn, fn);
  _lockTail = run.catch(() => { /* a failed cycle never blocks the next one */ });
  return run;
}
