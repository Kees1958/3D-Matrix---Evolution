// ── background.js — 3D Matrix Evolution service worker (lifecycle + thin router) ──
// No business logic here: every branch validates its input and delegates to a core/ or data/ module.
//
// Lifecycle
//   install          → default state, compute safer regions, apply
//   update / reload  → load state, level = startupLevel, recompute safer regions, apply
//   browser startup  → level = startupLevel, apply (Chrome has already dropped the temporary rules)
//   every SW start   → recorder listeners (core/recorder.js) — registered synchronously, so events wake the worker
// Events
//   tabs.onUpdated / onActivated → per-tab toolbar icon in the level that applies to its page
//   runtime.onMessage            → popup actions (own extension pages only), each answered with a fresh model
//
// Every change runs through mutate(): load → change → save → apply, under withStateLock() so two messages can
// never interleave and lose an update.
// ─────────────────────────────────────────────────────────────────────────────

import { LOG_PREFIX, SCOPE_GLOBAL, ANY_LEVEL, MATRIX_ACTION, RULES_IMPORT_MAX_BYTES } from "./data/constants.js";
import { MSG, MSG_TYPES } from "./data/message-types.js";
import { defaultState, loadState, saveState, withStateLock, parseLevel, parseTheme, parseContentMode } from "./data/state-storage.js";
import { effectiveLevel, toggleLock, setLevel } from "./core/policy.js";
import { computeSaferRegions, editSaferRegions } from "./core/safer-regions.js";
import { applyAll } from "./core/apply-manager.js";
import { clickEdit, saveScope, revertScope, editsToReach, saveAll } from "./core/matrix-model.js";
import { parseRules, cleanRules } from "./core/rule-text.js";
import { loadEdits, saveEdits } from "./core/temp-store.js";
import { popupModel, rulesModel } from "./core/view-model.js";
import * as Recorder from "./core/recorder.js";
import * as Icon from "./core/icon.js";
import { parseHttpUrl, registeredDomain } from "./util/domain.js";

Recorder.start();                                             // every SW start, synchronously (wake-up events)

// ── Core helpers ─────────────────────────────────────────────────────────────
async function commit(state, edits) {
  const saved = await saveState(state);
  const savedEdits = await saveEdits(edits);
  await applyAll(saved, savedEdits);
  await Icon.setGlobalIcon(saved.level);
  await refreshActiveTabIcon(saved);
  return { state: saved, edits: savedEdits };
}

function mutate(change) {
  return withStateLock(async () => {
    const state = await loadState();
    let edits = await loadEdits();
    const next = await change(state, edits);
    if (Array.isArray(next)) edits = next;                       // a change may return new temporary edits
    return commit(state, edits);
  });
}

async function refreshTabIcon(state, tab) {
  const p = tab && parseHttpUrl(tab.url || "");
  if (tab) await Icon.setTabIcon(tab.id, p ? effectiveLevel(state, p.host) : state.level);
}

async function refreshActiveTabIcon(state) {
  try {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    await refreshTabIcon(state, tab);
  } catch { /* no window yet at browser start */ }
}

// ── Lifecycle ────────────────────────────────────────────────────────────────
chrome.runtime.onInstalled.addListener((details) => {
  withStateLock(async () => {
    const state = details.reason === "install" ? defaultState() : await loadState();
    state.level = state.startupLevel;
    state.prevLevel = state.startupLevel;
    state.safeZone.tlds = await computeSaferRegions(state.safeZone);
    return commit(state, await loadEdits());
  }).catch((e) => console.error(LOG_PREFIX, "onInstalled:", e));
});

chrome.runtime.onStartup.addListener(() => {
  withStateLock(async () => {
    const state = await loadState();
    state.level = state.startupLevel;
    state.prevLevel = state.startupLevel;
    return commit(state, []);                                   // a new browser session starts without temporary rules
  }).catch((e) => console.error(LOG_PREFIX, "onStartup:", e));
});

chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if (info.url || info.status) loadState().then((s) => refreshTabIcon(s, tab)).catch(() => { /* ignored */ });
});
chrome.tabs.onActivated.addListener(({ tabId }) => {
  Promise.all([loadState(), chrome.tabs.get(tabId)]).then(([s, tab]) => refreshTabIcon(s, tab)).catch(() => { /* tab gone */ });
});

// ── Message router ───────────────────────────────────────────────────────────
function siteOfMessage(msg) {
  const p = parseHttpUrl(msg.url || "");
  if (!p) throw new Error("not a web page");
  return registeredDomain(p.host);
}

// The scope a matrix message may use: Everywhere, or the site of the popup's own tab — nothing else.
function scopeOf(msg) {
  if (msg.scope === SCOPE_GLOBAL) return SCOPE_GLOBAL;
  const site = siteOfMessage(msg);
  if (msg.scope !== site) throw new Error("scope is not this site");
  return site;
}

async function modelFor(msg, current) {
  const { state, edits } = current || { state: await loadState(), edits: await loadEdits() };
  const recorded = await Recorder.getTab(msg.tabId);
  // workerVersion: the version THIS service worker was started with — the popup compares it with the manifest on disk
  // (ui/stale-worker.js) and reloads the extension when they differ (owner 2026-12-04)
  return { ...popupModel({ state, edits, tabUrl: msg.url, recorded, view: msg.view }),   // view validated there
           workerVersion: chrome.runtime.getManifest().version };
}

async function rulesFor(current, errors) {
  const { state, edits } = current || { state: await loadState(), edits: await loadEdits() };
  return { ...rulesModel({ state, edits, errors }), workerVersion: chrome.runtime.getManifest().version };   // ui/stale-worker.js
}

const HANDLERS = Object.freeze({
  [MSG.RULES_GET]: () => rulesFor(),
  [MSG.RULES_SET_TEMP]: async (msg) => {
    const { rules, errors } = cleanRules(msg.rows);
    if (errors.length) return rulesFor(null, errors);                     // refused whole: nothing half-applied
    return rulesFor(await mutate((s) => editsToReach(s.matrixRules, rules)));
  },
  [MSG.RULES_PARSE]: async (msg) => {
    const text = typeof msg.text === "string" ? msg.text : "";
    if (text.length > RULES_IMPORT_MAX_BYTES) throw new Error("rules file too large");          // guard
    return parseRules(text);                                                // pure: rows for the page, nothing applied
  },
  [MSG.RULES_COMMIT]: async () => rulesFor(await mutate((s, edits) => {
    const out = saveAll(s.matrixRules, edits);
    s.matrixRules = out.permanent;
    return out.edits;
  })),
  [MSG.RULES_REVERT]: async () => rulesFor(await mutate(() => [])),
  [MSG.GET_POPUP]: (msg) => modelFor(msg),
  [MSG.SET_LEVEL]: async (msg) => {
    const level = parseLevel(msg.level);
    if (level === null) throw new Error("bad level");
    return modelFor(msg, await mutate((s) => { setLevel(s, level); }));
  },
  [MSG.SET_STARTUP_LEVEL]: async (msg) => {
    const level = parseLevel(msg.level);
    if (level === null) throw new Error("bad level");
    return modelFor(msg, await mutate((s) => { s.startupLevel = level; }));
  },
  [MSG.SET_THEME]: async (msg) => {
    const theme = parseTheme(msg.theme);
    if (theme === null) throw new Error("bad theme");
    return modelFor(msg, await mutate((s) => { s.theme = theme; }));
  },
  [MSG.SET_CONTENT_MODE]: async (msg) => {
    const mode = parseContentMode(msg.mode);
    if (mode === null) throw new Error("bad content mode");
    return modelFor(msg, await mutate((s) => {                                  // rules rebuilt by commit()
      const p = parseHttpUrl(msg.url || "");
      s.contentModes[p ? effectiveLevel(s, p.host) : s.level] = mode;           // the mode of the page's level
    }));
  },
  [MSG.TOGGLE_LOCK]: async (msg) => {
    const site = siteOfMessage(msg);
    return modelFor(msg, await mutate((s) => { toggleLock(s, site); }));
  },
  [MSG.SET_SAFE_ZONE]: async (msg) => {
    const edit = { restoreDefault: msg.restoreDefault === true,
                   addTld: typeof msg.addTld === "string" ? msg.addTld : undefined,
                   removeTld: typeof msg.removeTld === "string" ? msg.removeTld : undefined };
    return modelFor(msg, await mutate((s) => editSaferRegions(s.safeZone, edit)));
  },
  [MSG.MATRIX_CLICK]: async (msg) => {
    const scope = scopeOf(msg);
    if (!Object.values(MATRIX_ACTION).includes(msg.action)) throw new Error("bad action");
    return modelFor(msg, await mutate((s, edits) => {
      // 3D: a site click counts at the page's level now; an Everywhere click at every level (owner 2026-12-03)
      const level = scope === SCOPE_GLOBAL ? ANY_LEVEL : effectiveLevel(s, parseHttpUrl(msg.url).host);
      return clickEdit(s.matrixRules, edits, { level, scope, dest: msg.dest, column: msg.column }, msg.action);
    }));
  },
  [MSG.MATRIX_SAVE]: async (msg) => {
    const scope = scopeOf(msg);
    return modelFor(msg, await mutate((s, edits) => {
      const out = saveScope(s.matrixRules, edits, scope);
      s.matrixRules = out.permanent;
      return out.edits;
    }));
  },
  [MSG.MATRIX_REVERT]: async (msg) => {
    const scope = scopeOf(msg);
    return modelFor(msg, await mutate((s, edits) => revertScope(edits, scope)));
  }
});

// Guard: only this extension's own pages (popup, or popup.html opened in a tab) may send — never a web page;
// unknown types are refused.
const OWN_PAGE_PREFIX = chrome.runtime.getURL("");
function isTrustedSender(sender) {
  return !!sender && sender.id === chrome.runtime.id && typeof sender.url === "string" && sender.url.startsWith(OWN_PAGE_PREFIX);
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!isTrustedSender(sender) || !msg || !MSG_TYPES.has(msg.type)) return false;
  HANDLERS[msg.type](msg)
    .then((data) => sendResponse({ ok: true, data }))
    .catch((e) => { console.warn(LOG_PREFIX, msg.type, e); sendResponse({ ok: false, error: e.message || String(e) }); });
  return true;                                                    // async response
});
