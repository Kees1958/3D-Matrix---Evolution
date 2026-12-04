// ── core/icon.js ──────────────────────────────────────────────────────────────
// Toolbar icon in the colour of the level that applies: the global level, and per tab the level of the page it
// shows (a locked site shows its lock level). No badge text.
//
// Public interface:
//   setGlobalIcon(level)          — Promise<void>
//   setTabIcon(tabId, level)      — Promise<void> (Chrome resets a per-tab icon on navigation; callers re-set it)
// Guards: an unknown level or a closed tab is ignored, never thrown — and never reported as "Unchecked
// runtime.lastError" (see setIconQuietly).
// ─────────────────────────────────────────────────────────────────────────────

import { LEVEL_INFO, LEVEL_MIN, ICON_SIZES, ICON_DIR } from "../data/constants.js";

function pathFor(level) {
  const info = LEVEL_INFO[level - LEVEL_MIN];
  return info ? Object.fromEntries(ICON_SIZES.map((s) => [String(s), `/${ICON_DIR}/${info.icon}_${s}.png`])) : null;
}

// setIcon with `path` loads the images first and then reports a failure (e.g. "No tab with id: N" when the tab
// closed meanwhile) through the callback route: a .catch() on the promise does not see it, and Chrome lists it as
// "Unchecked runtime.lastError" on the extensions page. Reading lastError in a callback checks it. Always resolves.
function setIconQuietly(details) {
  return new Promise((resolve) => {
    try {
      chrome.action.setIcon(details, () => { void chrome.runtime.lastError; resolve(); });   // read = checked
    } catch { resolve(); }                                       // guard: bad details throw synchronously
  });
}

export async function setGlobalIcon(level) {
  const path = pathFor(level);
  if (path) await setIconQuietly({ path });
}

export async function setTabIcon(tabId, level) {
  const path = pathFor(level);
  if (path && Number.isInteger(tabId) && tabId >= 0) await setIconQuietly({ tabId, path });
}
