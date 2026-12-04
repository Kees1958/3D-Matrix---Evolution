// ── core/temp-store.js ────────────────────────────────────────────────────────
// The temporary matrix changes (uMatrix's "temporary rules"), kept in chrome.storage.session: they survive a
// service-worker restart and vanish with the browser session, exactly like the session DNR rules built from them.
//
// Public interface:
//   loadEdits()        — Promise<edits[]> (validated)
//   saveEdits(edits)   — Promise<edits[]> (validated, written)
//
// Guards: validated on every read and write (core/matrix-model.js normalizeEdits); a failed read is an empty
// list, never a crash; access level TRUSTED_CONTEXTS keeps it out of content scripts.
// ─────────────────────────────────────────────────────────────────────────────

import { SESSION_KEY_TEMP, SESSION_ACCESS_LEVEL, LOG_PREFIX } from "../data/constants.js";
import { normalizeEdits } from "./matrix-model.js";

let _accessSet = null;                          // one setAccessLevel per service-worker life
function ensureAccess() {
  if (!_accessSet) {
    _accessSet = chrome.storage.session.setAccessLevel({ accessLevel: SESSION_ACCESS_LEVEL })
      .catch((e) => { console.warn(LOG_PREFIX, "storage.session access level:", e); _accessSet = null; });
  }
  return _accessSet;
}

export async function loadEdits() {
  await ensureAccess();
  try { return normalizeEdits((await chrome.storage.session.get(SESSION_KEY_TEMP))[SESSION_KEY_TEMP]); }
  catch (e) { console.error(LOG_PREFIX, "loading temporary rules failed:", e); return []; }
}

export async function saveEdits(edits) {
  await ensureAccess();
  const clean = normalizeEdits(edits);
  await chrome.storage.session.set({ [SESSION_KEY_TEMP]: clean });
  return clean;
}
