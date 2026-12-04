# 3D Matrix Evolution (1.0.15, prototype)

Third-party firewall in three dimensions — **level × site × request type**. Evolved from 3P Matrix Lite - test
6.1.0 (3P Matrix 5.2.0's levels and locks + a uMatrix-style matrix). Chrome 155 or later; no backward-compatibility
code. Licences: [LICENSE.txt](LICENSE.txt) (GPLv3) and [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).
Privacy policy: [PRIVACY.md](PRIVACY.md) — no data collected, nothing leaves your browser. The release zip holds the
extension only (with the two licence files); README, CHANGELOG, STYLE_GUIDE, PRIVACY and tools/ stay on GitHub.

Load unpacked: `chrome://extensions` → Developer mode → Load unpacked → this folder.

## Decisions (owner, 2026-12-03)
- **3D: every rule has a Level** — 1–5, or `*` for every level. A rule for one level wins over the same rule for `*`
  (last tie-breaker: site > Everywhere, subdomain > domain, cell > row/column still come first).
- **Popup clicks** always write a rule for **this site at the page's level** (shown as `clicks: news.example ·
  level 2`). Rules for every site (`*`) or every level (`*`) are made on My rules.
- **Content mode per level — `CODE | ALL`** (was `3P-code | 3P-all`; generic since 1.0.13: first- and third-party rules alike) (popup switch, changes the page's level): 3P-code = the level
  and your rules act on Script and Frame only (other columns grey, not clickable, allowed); 3P-all = on every
  column. Defaults: Off 3P-all · Smart 3P-code · High 3P-code · Strict 3P-all. My rules shows a rule with no effect
  in its level's mode in grey.
- **My rules opens in its own popup window** (1160 × 820, like 3P Matrix's Show Matrix panel); clicking My rules
  again brings that window to the front. From chrome://extensions it still opens as a tab (options page).
- **Slider hover:** a level's dot, number and name share one hover text — the level's name, what it does (in that
  level's content mode) and, from Mild, the protections; on a locked site it also says how to unlock.
- **My rules is a spreadsheet:** Level · Site · Third party · Type · Action · Status — drop-downs and fields, header
  click sorts, a filter row narrows; + Add rule, × deletes; Apply (refused whole when a row is wrong, row marked) /
  Discard edits / Commit / Revert / Import / Export (text file `level site third-party type action`). Status:
  saved · temp · deleted (plain text); a row changed but not applied has a level-colour bar; × deletes.
  Narrow Level (number only, filter "–" = all), Type, Action and Status columns.
- **Only third parties.** No first-party row; a global rule never touches a site's own content.
- **Five levels** (owner 2026-12-04, as 3P Matrix): 1 Off · 2 Mild (the protections below, no third-party block) ·
  3 Smart (3P blocked; safer regions + built-in whitelist allowed) · 4 High (3P blocked; "cdn" hosts allowed) ·
  5 Strict (all 3P blocked). From Smart the level blocks what its content mode covers; the built-in whitelist
  allows third parties at Smart only. Startup level (default 1 Off) and the per-site lock as in 3PM.
- **Protections (Mild, and still on at Smart, High and Strict)** — first what a page loads, then the data it sends
  out, each from generic to specific (the same order, names and descriptions as 3P Matrix's level 2 and SSS's
  "On every site"): local network · Web Bundles (every site, also the site itself; no column of their own) · 3P plain HTTP · 3P raw IPs or odd ports · 3P scripts and
  frames from abused TLDs · 3P WebSocket and WebTransport from abused TLDs · the same two from suspicious domains ·
  data sent to abused TLDs · data sent to suspicious domains · data to messaging bots. Suspicious domains = SSS's list
  (data/scam-host-list.js). "Data sent" = third-party POST, PUT and PATCH requests; a form the top page itself
  submits is not covered. No WebAssembly rule (1.0.9): Chrome only sees a .wasm file by its name.
  The built-in whitelist exempts at levels 2 and 3, not at High or Strict: as the requested host, except for the messaging-bot
  block, where it exempts a whitelisted site's own pages (discord.com, slack.com and telegram.org are on the
  whitelist). SSS's extra protections for domains on the abused-TLD list are not included (owner: later, maybe).
  Your own matrix rules still win over a protection. The level note's hover text lists them.
- **Matrix = the popup** (toolbar icon). Columns: Image/Media · StyleSheet/Font · Script · Frame · XHR/Fetch ·
  WebSocket/Transport · Other — every column clickable. No Web Bundle column (1.0.13): Web Bundles are always
  blocked by a protection; their requests are counted under Other, and a rule for them is refused.
- **`1P | 3P` switch** (1.0.13, left of `CODE | ALL`, starting where the Image column starts): 3P (the default,
  every time the popup opens) lists the third parties; 1P lists the site's own hosts (its domain and subdomains). The
  levels never block first parties; a first-party rule counts for this site and one level only (never Everywhere,
  never every level, never a column header). The site the clicks make rules for is shown, large and bold, at the left.
- **Clicks:** top half of a cell allows, bottom half blocks, the same half again clears. Domain name = whole row,
  column header = that type from every third party. Subdomains fold out with ▼ (folded by default).
- A site rule beats an Everywhere rule.
- **Temporary and permanent rules** as in uMatrix: clicks are temporary (dashed outline) until 🔒 Save; ↺ Revert
  drops them; a browser restart drops them too.
- **Matrix clicks count at every level** and beat the level and the built-in whitelist.
- **Recorder always on** (uMatrix way), so the grid is filled when the popup opens. It lists every request the
  page tries, blocked or not. A **yellow domain name** = another extension blocked some of its requests
  that 3D Matrix allows (a legend line under the matrix says so while one is shown).
- **Cell look — one colour per cell** (1.0.4, like uMatrix): strong green / red = your rule decides (on the cell,
  its row, column or a parent domain; a domain name or header is strong when you set a rule on it); soft green /
  red = the level decides; grey = nobody decides (allowed); dashed = temporary. Which rule or level decided, and
  at which level a rule counts: the hover text and My rules.
- **Light and dark theme**: sun · moon switch in the popup header. A new install follows the system; click an icon
  to keep that theme, click the selected one again to follow the system — see STYLE_GUIDE.md.
- **Header:** the lock sits right behind the site name at its old size (it locks that site's level); no
  "prototype" tag.
- **Level colours:** 1 Off green, 2 Mild light blue (as 3P Matrix), 3 Smart yellow, 4 High orange, 5 Strict red.
- **Icon:** a 3 × 3 matrix of straight cells in the level colour (no longer a wall).
- **Popup 800 px wide** (Chrome's maximum); headers on two rows: Image/Media, StyleSheet/Font, XHR/Fetch,
  WebSocket/Transport (Web/Bundle until 1.0.12).

## How it works
| Module | Role |
|---|---|
| `data/constants.js` | every enum, limit, priority, id and storage key (single source) |
| `core/matrix-model.js` | rule validation, temporary overlay, click / save / revert semantics (pure) |
| `core/rule-builder.js` | DNR rules: level rules + permanent matrix → dynamic; temporary band → session (pure) |
| `core/matrix-decide.js` | the cell colour — walks the rules in DNR priority order (pure) |
| `core/view-model.js` | popup model (pure) |
| `core/apply-manager.js` | the one writer of DNR rules (coalesced, dirty-checked, regex-guarded) |
| `core/recorder.js` | per-tab request recorder (bounded, snapshot in storage.session) |
| `core/temp-store.js` | temporary edits in storage.session |
| `core/policy.js` | effective level, lock, level groups |
| `data/protections.js` · `data/protection-data.js` | the Mild protections: names, whitelist handling · patterns (the local-network and messaging-bot data come from the shared lists) |
| `data/spam-tlds.js`, `scam-host-list.js`, `builtin-domains.js`, `network-data.js`, `messaging-bot-channels.js`, `country-data.js`, `tld-constants.js`, `lib/psl/PublicSuffixList.default.js` | COPIED from [Shared_Extension_Utilities](https://github.com/Kees1958/Shared_Extension_Utilities) by `tools/sync-shared-lists.mjs` (map: `tools/shared-lists.json`) — never edited here; `node tools/sync-shared-lists.mjs --check` before every release |
| `core/protection-rules.js` | the protections as DNR rules, and the popup's checks (cell, single request) (pure) |
| `core/content-mode.js` | content mode per level (3P-code / 3P-all): columns in force, resource types (pure) |
| `ui/theme.js` | theme class on `<html>` (Auto / Light / Dark) |
| `ui/theme.css` | every colour token, both themes (popup + My rules) |
| `core/rule-text.js` | what a rule may contain as entered (sheet rows + import file): clean, parse, format |
| `ui/rules.*` | My rules spreadsheet |

Priorities: level band (100–120) < protections (130) < matrix band (1000 + 200 for a site rule + 4 per host depth + 2 for a cell over
a row + 1 for a level rule over `*`). A rule for one level is only given to Chrome for the pages that have that level
now (global level, or the sites locked at it); every level or lock change rebuilds the rules. While temporary changes exist, the whole effective set is mirrored into session rules at +10000 over a
reset allow, so Chrome decides from the session set alone; with none left the session set is empty.
Locks and site rules use DNR `topDomains` (Chrome 141+), so frames inside a page follow the page's rules — no
per-tab band as in 3PM.

## Checks
- `node tools/test-safer-region-rules.mjs` — the safer-region country rules against the owner's examples (the same
  file in 3P Matrix and Safe Surfing Sentinel).
- `node tools/test-matrix.mjs` — click semantics, and the popup colour equals the DNR decision for every level ×
  page × host × type, with and without temporary changes.
- `python3 tools/make-icons.py` — redraws the toolbar icons (3 × 3 matrix in the level colour; needs Pillow).
- `NODE_PATH=<global node_modules> node tools/check-lasterror.mjs` — real Chrome: opens and closes tabs fast and fails
  on any "Unchecked runtime.lastError" from the service worker (what the extensions page lists under Errors).
- `NODE_PATH=<global node_modules> node tools/bench-speedometer.mjs --speedometer <Speedometer checkout> [--rounds N]
  [--iterations N]` — Speedometer 3 in headless Chrome: no extension · this extension · this extension without its
  request recorder, in rotation.
- `node tools/check-contrast.mjs [--markdown]` — every colour pair in both themes against WCAG AA + headroom.
- `NODE_PATH=<global node_modules> node tools/e2e-matrix.mjs [--shot base]` — real Chrome: levels, site and
  Everywhere rules, 3P-code vs 3P-all, save, revert, lock, and screenshots of the matrix in light and dark.

## Known limits (prototype)
- Chrome's "third party" for a column-header rule is judged against the frame making the request; cell and row
  rules are judged against the top page (as uMatrix).
- No settings backup/restore yet (rules can be exported/imported on My rules).
