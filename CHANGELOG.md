# Changelog — 3D Matrix Evolution

## Next version
- **Safer regions follow your country, not your continent** (owner 2026-12-04). The automatic country codes are now: your country (the one in your browser language, e.g. English (Ireland) → .ie); its neighbouring countries that speak your language or one its speakers read (Germany → Austria, Switzerland, Belgium, Luxembourg; Czechia → Slovakia); the mother country for a few languages (Brazil → Portugal, Ireland → UK); and .eu only when your country is in the EU. A browser language without a country (plain "Portuguese", "Spanish (Latin America)") uses the country of your computer's time zone when that country speaks it, otherwise a fixed list. Before, every country on your continent that spoke your language was added, and every EU language added .eu. New list `data/country-geo.js` (borders from GeoNames, CC BY 4.0; time zones from the IANA tz database) — lists release 2026.12.04-3. Your own added and removed TLDs are kept.
- **Suspicious-domains list now blocks every listed host** (lists release 2026.12.04-2, Shared_Extension_Utilities 6e9fe4a). The list was made from the rating table, which leaves out hosts that are already rated elsewhere — so 22 hosts were rated but never blocked: the 15 free dynamic-DNS services (duckdns.org, ddns.net, hopto.org, zapto.org, …), file-sharing hosts (transfer.sh, sendspace.com, bayfiles.com, paste.ee, glitch.me) and two test hosts. They are blocked now (3P scripts, frames, WebSocket/WebTransport, data sent). Owner decision: 9 big website hosts that many normal sites use (github.io, raw.githubusercontent.com, pages.dev, vercel.app, netlify.app, web.app, onrender.com, surge.sh, sourceforge.net) stay rated only, never blocked. 3341 → 3363 domains.

## 1.0.15 (prototype, zipped 2026-12-04)
- **Store description shortened to 127 characters** (the Chrome Web Store refused 135; its limit is 132): "See every
  company a website secretly loads and block it with one click. Five levels, your own rules, phishing shields built in."
  tools/test-matrix.mjs now checks the limit. (Fixed in place: 1.0.15 was refused by the store, never published.)
- **What the colours mean: a hover again** (owner 2026-12-04, too little room for it to open below the matrix). The line
  "What the colours mean (i)" opens the explanation ABOVE itself, over the matrix, on hover or keyboard focus — on top of
  every cell and fold arrow.
- **No horizontal scrollbar in the popup** any more: room is kept for the vertical scrollbar that appears when the
  popup is taller than Chrome allows (e.g. with the colour explanation open).

## 1.0.14 (prototype, zipped 2026-12-04)
- **Never runs with an old service worker** (owner 2026-12-04): the popup and My rules compare the manifest version on disk with the
  version the service worker started with, and reloads the extension when they differ (`ui/stale-worker.js`). That
  happens when an unpacked folder is overwritten with a new version without pressing reload on chrome://extensions.
- **Safer regions line explains its click** (owner 2026-12-04): right behind "Safer regions — N TLDs" it says "(click to
  show whitelisted Top Level Domains)" ("… to hide …" when open) — the arrow sits far to the right.
- **3P is lit from the start** (owner 2026-12-04): the `1P | 3P` switch, the host column header and the empty-matrix
  text follow the popup's own choice, so 3P shows lit even before (or without) the service worker's answer.
- **Yellow name texts shortened** (owner 2026-12-04): "another extension blocked some of these requests" — no example
  extension named (hover text and colour explanation).

## 1.0.13 (prototype, zipped 2026-12-04)
- **One info line under the matrix** (owner 2026-12-04) instead of the yellow legend line: "Click to show what the colours
  mean" with the same small "i" as Safe Surfing Sentinel. A click opens, below the line (never over the matrix), what
  the cell looks mean in two aligned columns — a second click closes it; it is closed whenever the popup opens — each with a sample of the matrix's own colour: faded red (blocked by the rules of
  this level, or by a protection) · faded green (allowed by the rules of this level) · bright red / bright green (blocked
  / allowed by your rule — it overrules the level) · no colour (the level does not decide — allowed) · dashed outline
  (temporary rule, not saved yet) · yellow name (another extension blocked some of its requests). Corrected from the
  draft: "your rule" covers a click and My rules; the temporary mark is dashed, not dotted.

- **Data lists now come from Shared_Extension_Utilities** (owner 2026-12-04), where the lists of all four extensions are made.
  `tools/sync-shared-lists.mjs` copies them (replaces `sync-lists-from-3pm.mjs`); `--check` fails on a hand-edited or unused
  copy. The local-network patterns and the messaging-bot channels are no longer kept as own copies in
  `data/protection-data.js`; they come from the shared `network-data.js` and `messaging-bot-channels.js`.
- **Fixed by that:** 3D Matrix's own copy of the local-network patterns missed two IPv6 ranges (fc00::/7 unique local,
  fe80::/10 link-local), so pages could reach those addresses. They are blocked now, as in 3P Matrix and SSS.
- **Protections hover: the built-in whitelist is the last bullet** (owner 2026-12-04), and it is shown only at the levels
  where it is applied (2 and 3). At levels 4 and 5 the list no longer mentions the whitelist.
- **No Web Bundle column** (owner 2026-12-04): Web Bundles are always blocked by a protection, so the column only cost
  room; the host column is wider now. Their requests are counted under Other ("Pings, CSP reports, Web Bundles and other
  requests"). A rule for Web Bundles is refused with a clear message (`bundle` / `webbundle` in My rules or an imported
  file) — never turned into an Other rule, which would cover far more. A saved rule for the old column is dropped.
- **New `1P | 3P` switch**, left of the content-mode switch (owner 2026-12-04). 3P is the default every time the popup
  opens (the matrix as before). 1P lists only the site's own hosts — its domain and its subdomains (header "FIRST PARTY
  (SUB)DOMAINS"; in 3P "THIRD PARTIES ACTIVE"). The levels never block them; only your rules for this site do. A
  first-party rule always counts for this site and one level: never Everywhere, never every level (`*` is refused in
  My rules, with the reason), never a column header (no rule for "every host of this site").
- **`3P-code | 3P-all` is now `CODE | ALL`, and generic** (owner 2026-12-04): it applies to first- and third-party rules
  alike (in 1P too), so a first-party image rule acts only when the level is set to ALL.
- **Matrix bar** (owner 2026-12-04): the site the clicks make rules for is shown large and bold at the left — without
  "clicks:" and without the level (the slider shows it; the hover text says both). The `1P | 3P` switch starts where the
  Image column starts. The switches have the same height, text and corners as the buttons (Save, Revert, Reload page,
  My rules).

## 1.0.12 (prototype, zipped 2026-12-04)
- **Web Bundles second** (owner 2026-12-04): "Block Web Bundles (bundled resources that hide code)" is the second
  protection, because it applies on every site, also to the site's own Web Bundles (checked: the rule has no
  third-party condition, in 3D Matrix, SSS and 3P Matrix alike). Its description now says so: "Blocks Web Bundle
  (.wbn) files on every site, also from the site itself — …".

## 1.0.11 (prototype, zipped 2026-12-04)
- **One whitelist setting** (owner 2026-12-04: the built-in whitelist is applied at levels 2 and 3 — to the level's
  3P block and to the protections — never at 4 or 5): the two separate settings became one (WHITELIST_LEVELS). No
  change in what is blocked: level 2 has no 3P block of its own, level 3 already used the whitelist.

## 1.0.10 (prototype, zipped 2026-12-04)
- **Level 1 is completely off** (owner 2026-12-04): no matrix rule counts there, not even a rule for every level (*),
  which now means levels 2–5. A rule for level 1 cannot be made (popup clicks, My rules, import); saved level-1 rules
  are dropped when the settings are read. At level 1 the popup still lists the requests but takes no clicks, and its
  3P-code / 3P-all switch is hidden. Checks: unit tests (no rule in force, every cell allowed, no blocking rule and no
  session rule for Chrome, level-1 rules refused) and the browser test (an all-levels block does not count at level 1;
  nothing blocked; no clicks).
  Safety net ported from 3P Matrix (principle C21, reuse a proven solution): at level 1 one allowAllRequests rule on
  the page, above every other rule of this extension (priority 600000, as 3P Matrix) — the global level for every
  page except locked sites, a lock at level 1 for its own sites. It covers the page's whole frame tree. It only
  overrides this extension's own rules; another extension's block still wins (Chrome's matching).
- **Hover text fixed** (owner 2026-12-04): "The built-in whitelist is exempt at this level" read as if the whitelist
  did not apply.
- **Simple English** (owner 2026-12-04: texts that non-native speakers also understand) for the level notes, the
  hover texts and the legend: short sentences, common words. The whitelist line (owner's wording): "The built-in whitelist
  is applied to prevent website breakage." (levels 2 and 3) / "The built-in whitelist is not applied." (4 and 5).

## 1.0.9 (prototype, zipped 2026-12-04)
- **Abused TLDs and suspicious domains: the same four blocks, two rows each** (owner 2026-12-04, to be the same in 3P
  Matrix and Safe Surfing Sentinel, where the rows are switches): "Block 3P scripts and frames from …" and "Block 3P
  WebSocket and WebTransport from …" — new: WebSocket and WebTransport from suspicious domains. On at levels 2–5;
  Web Bundles are blocked always (any site).
- **No WebAssembly rule any more** (owner 2026-12-04): Chrome only recognises a WebAssembly file by its name (.wasm),
  so a renamed file got through, and WebAssembly is always loaded by a script, which the script blocks already stop.
  "Block 3P scripts, WebAssembly and frames from abused TLDs" is now "Block 3P scripts and frames from abused TLDs".
- Order: local network · plain HTTP · raw IPs or odd ports · Web Bundles · abused TLDs (scripts and frames ·
  WebSocket and WebTransport) · suspicious domains (the same two) · data sent to abused TLDs · to suspicious domains
  · to messaging bots.

## 1.0.8 (prototype, zipped 2026-12-04)
- **Three new protections (owner 2026-12-04), on from level 2 like the others.** The suspicious-domains list is Safe
  Surfing Sentinel 2.0's / 3P Matrix's (HaGeZi DynDNS + HaGeZi Badware Hoster + Kees1958 "Suspicious websites", 2775
  domains; new file data/scam-host-list.js, copied unchanged).
  - **Block 3P scripts and frames from suspicious domains**
  - **Block exfiltrating (phishing) data to abused TLDs**
  - **Block exfiltrating (phishing) data to suspicious domains**
  The two exfiltration blocks stop a third-party request that SENDS data (POST, PUT, PATCH: form posts in frames, uploads, beacons). Reading
  from those sites (GET) is left to the level. Built-in whitelist exempt at levels 2 and 3, your matrix rules win.
  Not covered: a form the top page itself submits to another site (to Chrome that is a page load, never "third party").
  The recorder counts these blocks as our own (no yellow name); a script or frame cell from a suspicious domain shows
  the protection on hover. Checks: unit tests (rules, methods, ids, levels, whitelist, popup colour = Chrome's decision
  for a suspicious host) and the browser test (script and POST blocked, GET from the same hosts not).
- **Protections in a logical order** (owner 2026-12-04, to be the same in 3P Matrix and SSS) in the level note's and
  the slider's hover text: first what a page loads, then the data it sends out (exfiltrating), each from generic to
  specific. Loading: local network (first, owner) · plain HTTP · raw IPs or odd ports · Web Bundles · abused TLDs (scripts, WebAssembly, frames) · abused TLDs
  (WebSocket, WebTransport) · suspicious domains (scripts, frames). Sending: data to abused TLDs · to suspicious
  domains · to messaging bots. Built-in whitelist: exempt from all of them at levels 2 and 3, not at 4 and 5.

## 1.0.7 (prototype, zipped 2026-12-04; re-zipped the same day with the fix below)
- **Fixed (owner 2026-12-04): the built-in whitelist exempts from the protections at levels 2 and 3 only** (was 2–4).
  At High and Strict a whitelisted host gets the protections like any other host. The level's own whitelist
  (allowed third parties) stays at Smart; Mild blocks no third party by itself.
- **My rules opens in its own popup window** (RULES_WINDOW 1160 × 820), like 3P Matrix's Show Matrix panel; a second
  click brings that window to the front instead of opening another (found by its address, no stored window id).
- **Slider hover:** each level's dot, number and name share one hover text: name, what the level does (in that level's
  content mode) and, from Mild, the protections. On a locked site the ticks keep their hover text (aria-disabled
  instead of disabled, which hides it) and say how to unlock.
- New tool tools/bench-speedometer.mjs (Speedometer 3: no extension · 3D Matrix · 3D Matrix without the recorder).
  First series (5 rounds): 16.64 · 15.98 · 15.96 — the recorder costs nothing measurable; the gap to no extension is
  within the run-to-run spread (15.0–17.7).
  Second series with 3P Matrix 5.2.0 (6 rounds): no extension 15.43 · 3D Matrix 14.65 · 3D Matrix without recorder
  14.37 · 3P Matrix 14.92 — all within the spread (13.5–16.4); no measurable difference between the two extensions.

## 1.0.6 (prototype, zipped 2026-12-04)
- **Five levels, as 3P Matrix (owner 2026-12-04): new level 2 "Mild"** (light blue); Smart, High and Strict move to 3,
  4 and 5. Mild runs Safe Surfing Sentinel 2.0's "On every site" firewall protections and blocks no third party by
  itself: local network · 3P raw IPs or odd ports · 3P plain HTTP · 3P scripts, WebAssembly and frames from abused TLDs
  · 3P WebSocket and WebTransport from abused TLDs · Web Bundles · data to messaging bots. They stay on at Smart, High
  and Strict. The built-in whitelist exempts at levels 2–4 (as the requested host; for the messaging-bot block as the
  page). SSS's extra protections for domains on the abused-TLD list are left out for now. Your matrix rules still win.
- Popup: a cell blocked by a protection shows the level's red tint and names the protection on hover — also in a
  column 3P-code leaves out (protections do not follow the content mode). Requests our protections block are no
  longer counted as "blocked by another extension" (no false yellow names).
- Stored settings are migrated once (schema 2): a level saved as 2, 3 or 4 (Smart, High, Strict) becomes 3, 4 or 5 —
  global, startup and previous level, site locks, rule levels, content modes. Exported rule files from before 1.0.6
  use the old numbers.
- The lock behind the site name is back at its old size (36 px).
- Tests: the end-to-end test now serves HTTPS on port 443 (plain HTTP and odd ports are blocked from Mild on) plus one
  plain-HTTP page, and checks every protection in real Chrome; the unit test compares popup colours with the DNR
  rules including the protections, and checks the request check and the level migration.
- The lock (per-site level) sits right behind the site name in the popup header — it applies to that site.
- "prototype" removed from the popup and My rules headers (more room).
- **Theme switch: sun · moon** instead of Auto · Light · Dark (more room for the site name). A new install follows the
  system and shows the matching icon selected; clicking an icon keeps that theme; clicking the selected icon of a
  kept theme follows the system again. The popup follows a system switch live while on Auto. Checked in the e2e test.
- **Fix: "Unchecked runtime.lastError: No tab with id" on the extensions page.** The per-tab toolbar icon was set
  for a tab that had just closed; Chrome reports that failure through the callback route, which the promise's
  .catch() never sees. core/icon.js now uses the callback and reads the error. New check
  tools/check-lasterror.mjs opens and closes 25 tabs in real Chrome and fails on any such message (13 with the old
  code, 0 now).

## 1.0.5 (prototype, zipped 2026-12-04)
- Legend line under the matrix explaining the yellow name (another extension blocked some of its requests that 3D
  Matrix allows; cell colours show 3D Matrix's own decision) — shown only while a yellow name is on screen.
- Hover text: the yellow explanation now shows when hovering the name (the click halves covered the cell's own hover
  text). The e2e test checks both in the rendered popup.

## 1.0.4 (prototype, zipped 2026-12-03)
- **One colour per cell, like uMatrix** (owner: the old look was too complex): a cell shows what really happens —
  strong green / red when your rule decides (cell, row, column or parent domain; site or Everywhere alike), soft
  green / red when the level decides, grey when nobody does; dashed = temporary. A domain name or column header is
  strong when you set a rule on it. Gone: the rule rectangle, the corner triangles, the site-vs-Everywhere difference
  in the look. Contrast pairs and the forced-colors look (allowed = outlined, blocked = solid) updated.
- Default startup level is 1 (Off); was 2 (Smart). Only for a new install — a set startup level is kept.
- **Yellow domain name = blocked by another extension:** the recorder also counts requests that failed "blocked by
  client"; where 3D Matrix itself allows them, another extension (e.g. uBD) blocked them, and the host's name gets a
  yellow background (hover text says so). A domain row turns yellow when it or one of its subdomains has such requests.
  New colour token --tint-external, contrast-checked in both themes. The e2e test loads a stand-in second blocker.

## 1.0.3 (prototype, zipped 2026-12-03)
- **Content mode per level — popup switch `3P-code | 3P-all`** (replaces the `site | Everywhere` switch): 3P-code =
  the level and your rules act on Script and Frame only; 3P-all = on every column (the level then blocks every 3P
  type, with the same exceptions). Defaults: Off 3P-all · Smart 3P-code · High 3P-code · Strict 3P-all. The switch
  changes the mode of the page's level. In 3P-code the other columns are grey, show counts only and are allowed.
- An all-levels rule follows the mode of the page's level: Chrome gets one rule per mode (core/rule-builder.js).
- **Built-in whitelist at Smart only** (was Smart and High).
- **Popup clicks always make a rule for this site at the page's level**; Everywhere / all-levels rules are made on
  My rules (Save / Revert in the popup act on this site). The matrix bar says `clicks: site · level N`.
- My rules: a rule with no effect in its level's mode is shown in grey (hover text says why).

## 1.0.2 (prototype, zipped 2026-12-03)
- New extension, evolved from 3P Matrix Lite - test 6.1.0 (its history below).
- **Third dimension — Level:** every rule has a level (1–4) or `*` (every level); a level rule beats the same rule
  for `*`. Rules for one level reach Chrome only on pages that have that level (global level or a lock).
- **Popup:** a site click writes a rule for the current level, an Everywhere click for all levels; the scope switch
  says so (`news.example · level 2 | Everywhere · all levels`); hover text names the rule's level.
- **My rules is a spreadsheet:** Level · Site · Third party · Type · Action · Status, sort by header, filter row,
  add/delete rows, Apply (refused whole on a wrong row, row marked) / Discard / Commit / Revert, Import (rows added,
  applied only on Apply) / Export (`level site third-party type action`). Status: saved · temp · deleted; a row
  changed but not applied gets a level-colour bar. Narrow columns: Level (number only, filter "–" = all levels),
  Type (fits "WebSocket / Transport"), Action and Status (plain text, no outline). core/rule-text.js cleanRule() is
  the one check for sheet rows and import lines.
- **New icon:** a 3 × 3 matrix of straight cells in the level colour (was a brick wall); generated by
  tools/make-icons.py (pixel-exact at 16/32/48/128).
- Licences: uBlock Origin Lite and uMatrix/uMatrixNG rows removed — no code from either (ideas only); the
  style-guide method and status colours are credited to uBlock Stripped Dynamic (own work).
- Colour token added: --error-tint (row to fix), contrast-checked in both themes.

# History — 3P Matrix Lite - test

## 6.1.0 (prototype, not zipped yet)
- New: **My rules** page (uMatrix style, popup button "My rules", also the extension's options page): permanent rules
  left, temporary rules (what is in force) right and editable. Apply turns the text into temporary changes — refused
  whole with the wrong lines listed by number; Commit makes every change permanent; Revert drops them; Import adds a
  rules file; Export downloads the permanent rules. Same rules as the matrix clicks, both ways, at every level.
  Line format: `site destination type action` (`*` = Everywhere / every third party / every type; Chrome's and
  uMatrix's type names accepted). core/rule-text.js is the one definition of the syntax.
- Theme: a three-way switch Auto · Light · Dark, spaced away from the startup level.
- Level colours: 1 Off green, 2 Smart yellow, 3 High orange, 4 Strict red — level 3 no longer rust/red in light mode
  (orange fill, black text, like yellow).
- Colour tokens moved to ui/theme.css, shared by the popup and My rules (tools/check-contrast.mjs reads it).

## 6.0.0 (prototype, zipped 2026-12-03)
- New extension from 3P Matrix 5.2.0: kept the level slider, site lock, startup level, safer regions and the
  built-in whitelist; dropped every protection (firewall extras, download, scam, tamper), the options page,
  the badge and all backward-compatibility code. Minimum Chrome 155.
- Levels renumbered: 1 Off, 2 Smart, 3 High, 4 Strict (old Mild level dropped; Strict ignores the whitelist
  and yields to matrix allows).
- New: the popup is a uMatrix-style matrix — eight request-type columns, half-cell allow/block clicks, row and
  column clicks, foldable subdomains, site | Everywhere scope switch, temporary rules with Save and Revert.
- New: light and dark theme (Auto follows the browser, Light/Dark choice in the popup), WCAG AA in both themes
  computed by tools/check-contrast.mjs (STYLE_GUIDE.md); background = the level's own verdict;
  whole fill = your Everywhere rule, rectangle = your site rule (count inside), triangle = decided by your rule
  elsewhere, dashed = temporary.
- Popup 800 px wide; two-row headers.
- New: always-on request recorder; site scope and locks via DNR topDomains (replaces the 3PM tab band).
