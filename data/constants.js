// ── data/constants.js ─────────────────────────────────────────────────────────
// THE single source of truth for every enum, switch, limit and magic number of 3D Matrix Evolution.
// No other module types a number, a storage key, a priority or a resource-type list.
//
// Sections: identity · levels · request columns · matrix rules · DNR priorities and ids · storage ·
//           caps (guards) · safer regions · CDN · popup timings.
// ─────────────────────────────────────────────────────────────────────────────

import { AUTO_TLD_MODE } from "./tld-constants.js";

// ── Identity ─────────────────────────────────────────────────────────────────
export const EXT_NAME   = "3D Matrix Evolution";
export const LOG_PREFIX = "[3DME]";                    // console prefix of every log line

// ── Levels (slider) ──────────────────────────────────────────────────────────
// Owner 2026-12-04: five levels, as in 3P Matrix — Mild (2) is new; Smart, High and Strict moved up one.
// 1 Off: nothing blocked · 2 Mild: the protections only (PROTECTION_LEVELS, core/protection-rules.js), no 3P block.
// From 3 the level also blocks third parties, as its content mode says (3P-code: scripts + frames · 3P-all: every
// type): 3 Smart: except safer-region TLDs and the built-in whitelist · 4 High: except hosts with "cdn" in the name ·
// 5 Strict: everything. The protections stay on at 3–5 (cumulative). Matrix clicks beat the level at EVERY level.
export const LEVEL = Object.freeze({ OFF: 1, MILD: 2, SMART: 3, HIGH: 4, STRICT: 5 });
export const LEVEL_MIN = LEVEL.OFF;
export const LEVEL_MAX = LEVEL.STRICT;
export const DEFAULT_STARTUP_LEVEL = LEVEL.OFF;      // owner 2026-12-03: start at level 1 (was Smart)
// One entry per level, index = level − 1. icon = file stem in ICON_DIR. The popup's level colours are CSS tokens
// (ui/theme.css --level-1 … --level-5, one value per theme), selected by the root's data-level attribute.
export const LEVEL_INFO = Object.freeze([
  Object.freeze({ level: LEVEL.OFF,    name: "Off (allow all)",   short: "Off",    icon: "icon_0" }),
  Object.freeze({ level: LEVEL.MILD,   name: "Mild protection",   short: "Mild",   icon: "icon_1" }),
  Object.freeze({ level: LEVEL.SMART,  name: "Smart protection",  short: "Smart",  icon: "icon_2" }),
  Object.freeze({ level: LEVEL.HIGH,   name: "High protection",   short: "High",   icon: "icon_3" }),
  Object.freeze({ level: LEVEL.STRICT, name: "Strict protection", short: "Strict", icon: "icon_4" })
]);
export const SAFER_REGIONS_LEVELS  = Object.freeze([LEVEL.SMART]);              // safer-region TLDs allowed
// The built-in whitelist (owner 2026-12-04): applied at levels 2 and 3, never at 4 or 5 — to the level's own 3P block
// AND to the protections (one fact, one constant; level 2 has no 3P block of its own).
export const WHITELIST_LEVELS      = Object.freeze([LEVEL.MILD, LEVEL.SMART]);
export const CDN_EXEMPT_LEVELS     = Object.freeze([LEVEL.HIGH]);               // "cdn" hosts allowed
export const LEVEL_BLOCK_LEVELS    = Object.freeze([LEVEL.SMART, LEVEL.HIGH, LEVEL.STRICT]);   // the level blocks 3P
// Owner 2026-12-04 (1.0.10): level 1 is always OFF — nothing is blocked: no level rule, no protection and no matrix
// rule, not even a rule for every level (ANY_LEVEL = these levels). A rule for level 1 itself cannot be made
// (core/matrix-model.js isRuleLevel).
export const RULE_LEVELS           = Object.freeze([LEVEL.MILD, LEVEL.SMART, LEVEL.HIGH, LEVEL.STRICT]);
// The protections (owner 2026-12-04: from Mild, cumulative); the built-in whitelist applies to them at WHITELIST_LEVELS.
export const PROTECTION_LEVELS           = Object.freeze([LEVEL.MILD, LEVEL.SMART, LEVEL.HIGH, LEVEL.STRICT]);
export const ICON_SIZES   = Object.freeze([16, 32, 48, 128]);
export const ICON_DIR     = "icons";
export const ICON_UI_SIZE = 32;                         // icon shown inside the popup (one of ICON_SIZES)

// ── Request columns (matrix) ─────────────────────────────────────────────────
// Column key → header rows (owner 2026-12-03: two rows, both bright, "StyleSheet / Font", "WebSocket / Transport" — no column wider than COL_W), hover text and the Chrome resource types it covers (DNR and webRequest use the
// same type names). Every type a 3P request can have belongs to exactly ONE column. main_frame is never a column.
export const COLUMN = Object.freeze({
  IMAGE: "image", CSS: "css", SCRIPT: "script", FRAME: "frame",
  XHR: "xhr", SOCKET: "socket", OTHER: "other"
});
export const COLUMNS = Object.freeze([
  Object.freeze({ key: COLUMN.IMAGE,  label: Object.freeze(["Image", "Media"]),            title: "Images, audio, video and plugin objects", types: Object.freeze(["image", "media", "object"]) }),
  Object.freeze({ key: COLUMN.CSS,    label: Object.freeze(["StyleSheet", "Font"]),               title: "Stylesheets and web fonts",               types: Object.freeze(["stylesheet", "font"]) }),
  Object.freeze({ key: COLUMN.SCRIPT, label: Object.freeze(["Script"]),                    title: "Scripts",                                 types: Object.freeze(["script"]) }),
  Object.freeze({ key: COLUMN.FRAME,  label: Object.freeze(["Frame"]),                     title: "Frames (embedded pages)",                 types: Object.freeze(["sub_frame"]) }),
  Object.freeze({ key: COLUMN.XHR,    label: Object.freeze(["XHR", "Fetch"]),              title: "XMLHttpRequest and fetch()",              types: Object.freeze(["xmlhttprequest"]) }),
  Object.freeze({ key: COLUMN.SOCKET, label: Object.freeze(["WebSocket", "Transport"]),    title: "WebSocket and WebTransport connections", types: Object.freeze(["websocket", "webtransport"]) }),
  Object.freeze({ key: COLUMN.OTHER,  label: Object.freeze(["Other"]),                     title: "Pings, CSP reports, Web Bundles and other requests", types: Object.freeze(["ping", "csp_report", "webbundle", "other"]) })
]);
// Owner 2026-12-04 (next version): no Web Bundle column. Web Bundles are always blocked by a protection (its own DNR
// rule), so a column only cost width; their requests are counted under Other. A rule for them is refused (never
// turned into an Other rule — that would cover far more than it says): these type names get RULE_TYPE_RETIRED.
export const RETIRED_RULE_TYPES = Object.freeze(["bundle", "webbundle"]);
export const COLUMN_KEYS = Object.freeze(COLUMNS.map((c) => c.key));
export const COLUMN_BY_KEY = Object.freeze(Object.fromEntries(COLUMNS.map((c) => [c.key, c])));
export const COLUMN_OF_TYPE = Object.freeze(Object.fromEntries(COLUMNS.flatMap((c) => c.types.map((t) => [t, c.key]))));
export const ALL_SUBRESOURCE_TYPES = Object.freeze(COLUMNS.flatMap((c) => c.types));
export const CODE_COLUMNS = Object.freeze([COLUMN.SCRIPT, COLUMN.FRAME]);      // third-party CODE (content mode 3P-code)
export const CODE_RESOURCE_TYPES = Object.freeze(CODE_COLUMNS.flatMap((k) => COLUMN_BY_KEY[k].types));
export const MAIN_FRAME_TYPE = "main_frame";

// ── Matrix view (popup switch "1P | 3P", owner 2026-12-04, next version) ────
// What the matrix lists: the page's third parties (default — every popup opens on it, never remembered) or its own
// site's hosts (the registered domain and its subdomains). The levels never block first parties, so in the 1P view
// only your rules (and a protection that covers first parties, such as Web Bundles) decide. A first-party rule:
//   · counts for this site only (never Everywhere), for one host (never a column header) and one level (never ANY_LEVEL)
//   · acts on the columns of the level's content mode, like any rule (owner 2026-12-04: CODE | ALL is generic, 1P and 3P)
export const MATRIX_VIEW = Object.freeze({ FIRST: "1p", THIRD: "3p" });
export const MATRIX_VIEW_LABEL = Object.freeze({ [MATRIX_VIEW.FIRST]: "1P", [MATRIX_VIEW.THIRD]: "3P" });
export const DEFAULT_MATRIX_VIEW = MATRIX_VIEW.THIRD;

// ── Content mode (popup switch "3P-code | 3P-all", owner 2026-12-03) ───────
// Set PER LEVEL: what that level and your matrix rules act on while a page is at that level.
//   code: only the code columns (Script, Frame). The levels block 3P code only; your rules on other columns are kept
//         but have no effect, and a row rule covers only the code types; the other columns are allowed (Chrome's default).
//   all:  every column. The levels block every 3P request type (with the same exemptions: safer regions, "cdn" hosts,
//         built-in whitelist); your rules act on every column.
export const CONTENT_MODE = Object.freeze({ CODE: "code", ALL: "all" });
export const CONTENT_MODE_COLUMNS = Object.freeze({
  [CONTENT_MODE.CODE]: CODE_COLUMNS,
  [CONTENT_MODE.ALL]:  COLUMN_KEYS
});
// Owner 2026-12-04: the switch sits right after 1P | 3P, so its buttons say only CODE | ALL (the "3P" is already there)
export const CONTENT_MODE_LABEL = Object.freeze({ [CONTENT_MODE.CODE]: "CODE", [CONTENT_MODE.ALL]: "ALL" });
// Defaults per level (owner 2026-12-03: Smart and High 3P-code, Strict 3P-all; Off and Mild: 3P-all, so your clicks
// work on every column while the level blocks no third party). The popup switch changes the mode of the page's level.
// The protections do not follow the content mode: they always act on the request types they name.
export const DEFAULT_CONTENT_MODES = Object.freeze({
  [LEVEL.OFF]:    CONTENT_MODE.ALL,
  [LEVEL.MILD]:   CONTENT_MODE.ALL,
  [LEVEL.SMART]:  CONTENT_MODE.CODE,
  [LEVEL.HIGH]:   CONTENT_MODE.CODE,
  [LEVEL.STRICT]: CONTENT_MODE.ALL
});
export const CONTENT_MODE_FALLBACK = CONTENT_MODE.CODE;  // guard: an unknown mode value acts as this

// ── Matrix rules ─────────────────────────────────────────────────────────────
// rule = { level, scope, dest, column, action }   — the third dimension: 3D Matrix Evolution
//   level  a LEVEL value (the rule counts only while that level applies to the page) or ANY_LEVEL (every level)
//   scope  SCOPE_GLOBAL ("Everywhere") or a registered domain (the site the rule counts on)
//   dest   a third-party host (registered domain or one of its subdomains), or ANY_DEST (column header click)
//   column a COLUMN value, or ANY_COLUMN (domain-name click: the whole row)
// A rule with dest ANY_DEST AND column ANY_COLUMN does not exist (it would cover every 3P request).
export const ANY_LEVEL    = "*";
export const SCOPE_GLOBAL = "*";
export const ANY_DEST     = "*";
export const ANY_COLUMN   = "*";
export const MATRIX_ACTION = Object.freeze({ ALLOW: "allow", BLOCK: "block" });
// Where a cell's colour comes from (popup hover text and styling) — ordered from most to least specific.
export const SOURCE = Object.freeze({
  SITE_RULE: "site", GLOBAL_RULE: "global", PROTECTION: "protection",
  SAFER: "safer", WHITELIST: "whitelist", CDN: "cdn", LEVEL: "level", DEFAULT: "default"
});

// ── Rule text (My rules page, core/rule-text.js) ─────────────────────────────
// Text form (import / export file), one rule per line:  <level> <site> <destination> <type> <action>
//   level = 1–5 or ANY_LEVEL · site = SCOPE_GLOBAL or a site · destination = ANY_DEST or a host · type = a COLUMN key,
//   an alias below, or ANY_COLUMN · action = a MATRIX_ACTION value. RULE_COMMENT lines and blank lines are ignored.
export const RULE_COMMENT = "#";
export const RULE_FIELDS = 5;
// Other names accepted for a column (Chrome's resource-type names and uMatrix's) — written back as the column key.
export const RULE_TYPE_ALIASES = Object.freeze({
  media: COLUMN.IMAGE, object: COLUMN.IMAGE,
  stylesheet: COLUMN.CSS, font: COLUMN.CSS,
  sub_frame: COLUMN.FRAME,
  xmlhttprequest: COLUMN.XHR, fetch: COLUMN.XHR,
  websocket: COLUMN.SOCKET, webtransport: COLUMN.SOCKET,
  ping: COLUMN.OTHER, csp_report: COLUMN.OTHER
});
// Status of a row in the rules spreadsheet (core/view-model.js rulesModel) — owner 2026-12-03: three states only.
//   saved = permanent · temp = in force until Commit / Revert / browser restart · deleted = a saved rule removed until Commit
export const RULE_STATUS = Object.freeze({ SAVED: "saved", TEMP: "temp", DELETED: "deleted" });
export const RULES_EXPORT_FILE = "3d-matrix-evolution-rules.txt";
export const RULES_IMPORT_MAX_BYTES = 1024 * 1024;   // guard: a rules file larger than this is refused

// ── DNR priorities (higher wins) ─────────────────────────────────────────────
// Level band (< MATRIX_BASE): protection blocks > safer-region allow > whitelist / cdn allow > level block —
// a protection is never lifted by a level's allow; the built-in whitelist exempts from it by exclusion instead
// (WHITELIST_LEVELS, core/protection-rules.js).
// Matrix band: MATRIX_BASE + scope (site rules above every global rule) + host depth + column bonus + level bonus —
// so a site rule beats a global one, a subdomain beats its parent, a cell beats its row, a level-number rule beats
// the same rule for ANY_LEVEL (last tie-breaker), and every matrix rule beats every level rule (whitelist included).
// Temporary band: when temporary rules exist, the WHOLE effective rule set is mirrored into session rules at
// TEMP_BAND_BASE + its own priority, above a reset allow at TEMP_BAND_BASE that shadows every dynamic rule.
export const PRIORITY = Object.freeze({
  LEVEL_BLOCK:   100,
  BUILTIN_ALLOW: 110,
  CDN_ALLOW:     110,
  SAFER_ALLOW:   120,
  PROTECTION_BLOCK: 130,
  MATRIX_BASE:   1000,
  MATRIX_SITE_SCOPE_STEP: 200,          // added for a site-scoped rule
  MATRIX_DEPTH_STEP: 4,                 // per host label below the registered domain (registered domain = depth 1)
  MATRIX_COLUMN_BONUS: 2,               // a cell / column rule over a row rule at the same host
  MATRIX_LEVEL_BONUS: 1,                // a rule for one level over the same rule for every level
  TEMP_BAND_BASE: 10000,
  TEMP_RESET_ALLOW: 0,                   // the reset allow sits exactly at TEMP_BAND_BASE
  // Level 1 (Off): allowAllRequests for the page's whole frame tree — above every rule of this extension, the temporary
  // band included. Ported from 3P Matrix 4.4.5 (PRIORITY.ALLOW_ALL_REQUESTS, same value; C21 — proven there against
  // nested frames that a page-scoped rule missed).
  ALLOW_ALL_REQUESTS: 600000
});
export const MATRIX_DEPTH_MAX = 40;      // guard: depth × DEPTH_STEP + COLUMN_BONUS + LEVEL_BONUS must stay below SITE_SCOPE_STEP

// ── DNR rule ids ─────────────────────────────────────────────────────────────
// Level rules: LEVEL_GROUP_STRIDE × group index + local id (group 0 = global, group L = sites locked at L).
export const LEVEL_GROUP_STRIDE = 10;
export const LEVEL_RULE_ID = Object.freeze({ BLOCK: 1, SAFER_ALLOW: 2, CDN_ALLOW: 3, BUILTIN_BOTH: 4, BUILTIN_SCRIPT: 5, BUILTIN_FRAME: 6,
                                             ALLOW_ALL: 7 });   // level 1 (Off): allowAllRequests (1.0.10)
// Protection rules: PROTECTION_RULE_ID_BASE + PROTECTION_GROUP_STRIDE × group index + PROTECTION_RULE_ID.* (groups as
// for the level rules: 0 = global, L = sites locked at L — at most LEVEL_MAX + 1 groups, so the band ends below 999).
export const PROTECTION_RULE_ID_BASE = 100;
export const PROTECTION_GROUP_STRIDE = 20;
export const TEMP_RESET_RULE_ID = 999;   // session only; between the level ids and MATRIX_RULE_ID_BASE
export const MATRIX_RULE_ID_BASE = 1000;
export const MATRIX_RULES_MAX = 4000;    // guard: permanent rules, and the effective set; fits Chrome's 5000 session rules

// ── Storage ──────────────────────────────────────────────────────────────────
export const STORAGE_KEY_STATE = "state";            // chrome.storage.local — settings + permanent matrix rules
export const STATE_SCHEMA_VERSION = 2;               // 1.0.2: first shape · 1.0.6: five levels (Mild added as 2)
// Schema 1 → 2: a stored level number moves up where Mild was inserted (1 Off stays; 2 Smart, 3 High, 4 Strict → 3, 4, 5).
export const STATE_V1_LEVEL_MAP = Object.freeze({ 1: 1, 2: 3, 3: 4, 4: 5 });
export const SESSION_KEY_TEMP = "matrixTemp";        // chrome.storage.session — temporary rule edits
export const SESSION_KEY_RECORDER_PREFIX = "rec:";   // chrome.storage.session — one recorder snapshot per tab
export const SESSION_ACCESS_LEVEL = "TRUSTED_CONTEXTS";   // storage.session stays out of content scripts

// ── Caps (guards on every growing structure) ─────────────────────────────────
export const SITE_LOCKS_CAP = 500;                   // locked sites (FIFO eviction of the oldest)
export const RECORDER_TABS_MAX = 100;                // tabs recorded at once (oldest dropped)
export const RECORDER_HOSTS_PER_TAB = 400;           // hosts recorded per tab (oldest dropped)
export const RECORDER_BLOCKED_BY_CLIENT = "net::ERR_BLOCKED_BY_CLIENT";   // webRequest error: an extension blocked it
export const RECORDER_FLUSH_MS = 1000;               // debounce of the recorder's storage.session snapshot
export const HOST_MAX_LENGTH = 253;

// ── Safer regions (level 3, Smart) ──────────────────────────────────────────────
export const MANUAL_TLDS_CAP = 100;                  // hand-added safer-region TLDs
export const SAFE_ZONE_TLDS_CAP = 300;               // guard for the DNR condition size
export const SAFER_REGIONS_AUTO_MODE = AUTO_TLD_MODE.CONTINENT;
export const SAFER_REGIONS_SKIP_ABUSED_TLDS = true;  // auto-added TLDs on the abused-TLD list are left out

// ── CDN allow (level 4, High) ──────────────────────────────────────────────────
export const CDN_HOST_MARKER = "cdn";                                           // substring of the HOST name
export const CDN_HOST_REGEX  = "^[a-z][a-z0-9+.-]*://[^/]*" + CDN_HOST_MARKER + "[^/]*(/|$)";
export const CDN_URL_FILTER_FALLBACK = "*" + CDN_HOST_MARKER + "*";             // if this Chrome refuses the regex

// ── Theme ────────────────────────────────────────────────────────────────────
// Auto follows the browser/OS (prefers-color-scheme); Light/Dark force one. Applied as a class on <html>
// (ui/theme.js): no class = auto (CSS color-scheme "light dark"), THEME_CLASS = forced.
export const THEME = Object.freeze({ AUTO: "auto", LIGHT: "light", DARK: "dark" });
export const DEFAULT_THEME = THEME.AUTO;
export const THEME_CLASS = Object.freeze({ [THEME.LIGHT]: "light", [THEME.DARK]: "dark" });
export const THEME_LABEL = Object.freeze({ [THEME.AUTO]: "Auto", [THEME.LIGHT]: "Light", [THEME.DARK]: "Dark" });
// Popup theme switch (owner 2026-12-04): only sun (Light) and moon (Dark). A new install follows the system (AUTO)
// and shows the matching icon as selected; clicking an icon fixes that theme; clicking the selected one of a fixed
// theme goes back to following the system.
export const THEME_SWITCH = Object.freeze([THEME.LIGHT, THEME.DARK]);
export const PREFERS_DARK_QUERY = "(prefers-color-scheme: dark)";
export const THEME_CACHE_KEY = "3dme-theme";          // localStorage mirror: first paint in the right theme

// ── Popup ────────────────────────────────────────────────────────────────────
export const STATUS_CLEAR_MS = 6000;                 // a status line clears itself after this
// My rules opens in its own popup window (owner 2026-12-04, like 3P Matrix's Show Matrix panel); a second click
// brings that window to the front. Size: the sheet (rules.css --page-max-w 1100px) plus the window frame.
export const RULES_PAGE = "ui/rules.html";
export const RULES_WINDOW = Object.freeze({ width: 1160, height: 820 });
export const POPUP_REFRESH_MS = 1000;                // the open popup re-reads the matrix (live counts while a page loads)
export const SAFER_OPEN_DEFAULT = false;             // safer-regions editor starts folded (room for the matrix)
