// ── core/recorder.js ──────────────────────────────────────────────────────────
// Always-on recorder (uMatrix way): which hosts each tab contacted, per matrix column, so the popup's grid is
// filled the moment it opens. Records every sub-resource request, blocked or not, and separately how many failed
// as "blocked by client" (by ANY extension — 3D Matrix or another, e.g. uBD; the view model tells them apart).
// The popup model leaves the page's own (first-party) hosts out when it reads.
//
// Public interface:
//   start()               — register the listeners (once, at service-worker start) and restore the snapshots
//   getTab(tabId)         — Promise<{ pageHost, hosts: [{ host, counts, blocked, ours }] }> — each { column: n }:
//                           blocked = failed "blocked by client" and matching none of our protection patterns ·
//                           ours = failed so AND matching one (core/protection-rules.js requestProtection)
//
// Lifecycle per tab:  main_frame request → fresh bucket for the new page · sub-resource → host/column count ·
//                     request failed blocked-by-client → host/column blocked count ·
//                     tab closed → bucket and snapshot released.
// Guards / bounded state:
//   buckets capped at RECORDER_TABS_MAX (oldest dropped with its snapshot), hosts per tab at RECORDER_HOSTS_PER_TAB;
//   snapshots in chrome.storage.session (one key per tab), written debounced (RECORDER_FLUSH_MS), one timer;
//   restored once per service-worker life (ready promise) and MERGED with anything recorded meanwhile.
// ─────────────────────────────────────────────────────────────────────────────

import { COLUMN_OF_TYPE, MAIN_FRAME_TYPE, RECORDER_TABS_MAX, RECORDER_HOSTS_PER_TAB, RECORDER_FLUSH_MS, RECORDER_BLOCKED_BY_CLIENT,
         SESSION_KEY_RECORDER_PREFIX, SESSION_ACCESS_LEVEL, LOG_PREFIX } from "../data/constants.js";
import { requestProtection } from "./protection-rules.js";
import { hostOfUrl } from "../util/domain.js";

const _tabs = new Map();          // tabId → { pageHost, hosts: Map<host, { counts, blocked, ours }> } (each { column: n })
const _dirty = new Set();         // tabIds whose snapshot must be written
let _flushTimer = null;
let _ready = null;                // Promise: snapshots restored

const keyOf = (tabId) => SESSION_KEY_RECORDER_PREFIX + tabId;
const isTabId = (id) => Number.isInteger(id) && id >= 0;

function newBucket(pageHost) { return { pageHost, hosts: new Map() }; }

function dropTab(tabId) {
  _tabs.delete(tabId);
  _dirty.delete(tabId);
  chrome.storage.session.remove(keyOf(tabId)).catch(() => { /* already gone */ });
}

function bucketFor(tabId) {
  let b = _tabs.get(tabId);
  if (!b) {
    if (_tabs.size >= RECORDER_TABS_MAX) dropTab(_tabs.keys().next().value);   // guard: oldest tab out
    b = newBucket("");
    _tabs.set(tabId, b);
  }
  return b;
}

function scheduleFlush(tabId) {
  _dirty.add(tabId);
  if (_flushTimer) return;
  _flushTimer = setTimeout(flush, RECORDER_FLUSH_MS);
}

function flush() {
  _flushTimer = null;                                           // release: the next change arms a new timer
  const out = {};
  for (const id of _dirty) {
    const b = _tabs.get(id);
    if (b) out[keyOf(id)] = { pageHost: b.pageHost, hosts: [...b.hosts].map(([host, h]) => [host, h.counts, h.blocked, h.ours]) };
  }
  _dirty.clear();
  if (Object.keys(out).length) chrome.storage.session.set(out).catch((e) => console.warn(LOG_PREFIX, "recorder snapshot:", e));
}

function onBeforeRequest(d) {
  if (!isTabId(d.tabId)) return;
  if (d.type === MAIN_FRAME_TYPE) {
    _tabs.delete(d.tabId);                                      // re-insert = newest
    if (_tabs.size >= RECORDER_TABS_MAX) dropTab(_tabs.keys().next().value);
    _tabs.set(d.tabId, newBucket(hostOfUrl(d.url)));
    scheduleFlush(d.tabId);
    return;
  }
  const column = COLUMN_OF_TYPE[d.type];
  const host = column && hostOfUrl(d.url);
  if (!host) return;
  const b = bucketFor(d.tabId);
  let h = b.hosts.get(host);
  if (!h) {
    if (b.hosts.size >= RECORDER_HOSTS_PER_TAB) b.hosts.delete(b.hosts.keys().next().value);   // guard
    h = { counts: {}, blocked: {}, ours: {} };
    b.hosts.set(host, h);
  }
  h.counts[column] = (h.counts[column] || 0) + 1;
  scheduleFlush(d.tabId);
}

// A sub-resource an extension blocked: counted for the host already recorded by onBeforeRequest (same page only).
function onErrorOccurred(d) {
  if (!isTabId(d.tabId) || d.error !== RECORDER_BLOCKED_BY_CLIENT || d.type === MAIN_FRAME_TYPE) return;
  const column = COLUMN_OF_TYPE[d.type];
  const b = _tabs.get(d.tabId);
  const h = column && b?.hosts.get(hostOfUrl(d.url));
  if (!h) return;
  const into = requestProtection(d.url, d.type, b.pageHost, d.method) ? h.ours : h.blocked;   // our protection's pattern, or not
  into[column] = (into[column] || 0) + 1;
  scheduleFlush(d.tabId);
}

function onTabRemoved(tabId) { dropTab(tabId); }

function mergeCounts(into, from) {
  if (!from || typeof from !== "object") return;                // guard: older snapshot without this part
  for (const [c, n] of Object.entries(from)) if (Number.isInteger(n)) into[c] = (into[c] || 0) + n;
}

async function restore() {
  try {
    await chrome.storage.session.setAccessLevel({ accessLevel: SESSION_ACCESS_LEVEL });
    const all = await chrome.storage.session.get(null);
    for (const [key, snap] of Object.entries(all)) {
      if (!key.startsWith(SESSION_KEY_RECORDER_PREFIX) || !snap || !Array.isArray(snap.hosts)) continue;
      const tabId = Number(key.slice(SESSION_KEY_RECORDER_PREFIX.length));
      if (!isTabId(tabId)) continue;
      const live = _tabs.get(tabId);                            // recorded since this SW started: newer page wins
      if (live && live.pageHost && live.pageHost !== snap.pageHost) continue;
      const b = live || newBucket(snap.pageHost || "");
      if (!b.pageHost) b.pageHost = snap.pageHost || "";
      for (const [host, counts, blocked, ours] of snap.hosts.slice(0, RECORDER_HOSTS_PER_TAB)) {
        if (typeof host !== "string" || !counts || typeof counts !== "object") continue;
        const mine = b.hosts.get(host) || { counts: {}, blocked: {}, ours: {} };
        mergeCounts(mine.counts, counts);
        mergeCounts(mine.blocked, blocked);
        mergeCounts(mine.ours, ours);
        if (b.hosts.size < RECORDER_HOSTS_PER_TAB || b.hosts.has(host)) b.hosts.set(host, mine);
      }
      _tabs.set(tabId, b);
    }
  } catch (e) { console.warn(LOG_PREFIX, "recorder restore failed:", e); }
}

export function start() {
  if (_ready) return _ready;
  chrome.webRequest.onBeforeRequest.addListener(onBeforeRequest, { urls: ["<all_urls>"] });
  chrome.webRequest.onErrorOccurred.addListener(onErrorOccurred, { urls: ["<all_urls>"] });
  chrome.tabs.onRemoved.addListener(onTabRemoved);
  _ready = restore();
  return _ready;
}

export async function getTab(tabId) {
  await (_ready || start());
  const b = _tabs.get(tabId);
  if (!b) return { pageHost: "", hosts: [] };
  return { pageHost: b.pageHost, hosts: [...b.hosts].map(([host, h]) => ({ host, counts: { ...h.counts }, blocked: { ...h.blocked }, ours: { ...h.ours } })) };
}
