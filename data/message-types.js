// ── data/message-types.js ─────────────────────────────────────────────────────
// Popup / My rules page → service worker. Popup messages carry { type, tabId, url } (the shown tab) and get
// { ok, data: popup model } back; RULES_* messages get { ok, data: rules model }. Failure: { ok: false, error }.
// ─────────────────────────────────────────────────────────────────────────────

export const MSG = Object.freeze({
  GET_POPUP:         "GET_POPUP",          // {}
  SET_LEVEL:         "SET_LEVEL",          // { level }
  SET_STARTUP_LEVEL: "SET_STARTUP_LEVEL",  // { level }
  SET_THEME:         "SET_THEME",          // { theme }
  SET_CONTENT_MODE:  "SET_CONTENT_MODE",   // { mode }      — CONTENT_MODE for the page's level (3P-code | 3P-all)
  TOGGLE_LOCK:       "TOGGLE_LOCK",        // {}
  SET_SAFE_ZONE:     "SET_SAFE_ZONE",      // { addTld? | removeTld? | restoreDefault? }
  MATRIX_CLICK:      "MATRIX_CLICK",       // { scope, dest, column, action }
  MATRIX_SAVE:       "MATRIX_SAVE",        // { scope }
  MATRIX_REVERT:     "MATRIX_REVERT",      // { scope }
  RULES_GET:         "RULES_GET",          // {}            — My rules page
  RULES_SET_TEMP:    "RULES_SET_TEMP",     // { rows }      — the edited spreadsheet (refused whole on any error)
  RULES_PARSE:       "RULES_PARSE",        // { text }      — an import file read into rows (nothing applied)
  RULES_COMMIT:      "RULES_COMMIT",       // {}            — every temporary change made permanent
  RULES_REVERT:      "RULES_REVERT"        // {}            — every temporary change dropped
});
export const MSG_TYPES = Object.freeze(new Set(Object.values(MSG)));
