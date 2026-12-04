// ── ui/theme.js — applies the popup's colour theme ────────────────────────────
// Auto (default) = no class: CSS color-scheme "light dark" follows the browser/OS. Light / Dark = a class on <html>
// (THEME_CLASS) whose rule in ui/popup.css forces that color-scheme. The choice is stored in the extension state;
// a localStorage mirror lets the popup paint in the right theme before the service worker has answered.
//
// Public interface:
//   applyTheme(theme)   — set the class (unknown value = Auto) and refresh the mirror
//   applyCachedTheme()  — at popup start, from the mirror (guarded: storage may be unavailable)
// ─────────────────────────────────────────────────────────────────────────────

import { THEME, THEME_CLASS, THEME_CACHE_KEY, DEFAULT_THEME } from "../data/constants.js";

export function applyTheme(theme) {
  const t = Object.values(THEME).includes(theme) ? theme : DEFAULT_THEME;
  const root = document.documentElement;
  for (const cls of Object.values(THEME_CLASS)) root.classList.toggle(cls, THEME_CLASS[t] === cls);
  try { localStorage.setItem(THEME_CACHE_KEY, t); } catch { /* storage unavailable: next start paints Auto first */ }
}

export function applyCachedTheme() {
  let cached = null;
  try { cached = localStorage.getItem(THEME_CACHE_KEY); } catch { /* ignored */ }
  applyTheme(cached);
}
