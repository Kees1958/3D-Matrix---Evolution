# Third-party components — 3D Matrix Evolution

Copyright (C) 2026 Kees1958 and co-authors.

3D Matrix Evolution is distributed under the **GNU General Public License v3** (`LICENSE.txt`, the unmodified
licence text). It contains, or is derived from, the components below. Each keeps its own licence; the notices here
satisfy their attribution requirements.

| Component | Where in this extension | Licence |
|---|---|---|
| **3P Matrix Lite - test 6.1.0** (prototype this one evolved from) | everything not listed below | same authors as this extension (Kees1958 and co-authors) |
| **3P Matrix 5.2.0 / 3P-Matrix-lite** | levels, site lock, startup level, safer regions (`core/tld-engine.js`, `core/safer-regions.js`, `data/country-data.js`, `data/tld-constants.js`), `data/builtin-domains.js` (built-in whitelist, with uBlock Stripped Dynamic's corrections), `ui/status-line.js` | same authors as this extension (Kees1958 and co-authors) |
| **Safe Surfing Sentinel 2.0.0** | the Mild protections: `data/protection-data.js` (patterns, local-network data, messaging-bot channels), `data/protections.js` (names, descriptions), `core/protection-rules.js` (rule shapes) | same authors as this extension (Kees1958 and co-authors) |
| **uBlock Stripped Dynamic** | light/dark style-guide method and the matrix status colours (`ui/theme.css`) | same authors as this extension (Kees1958 and co-authors) |
| **DownloadSentinel** | `lib/psl/PublicSuffixList.js`, `lib/psl/LazyJson.js` (Public Suffix List lookup) | same authors as this extension (Kees1958 and co-authors) |
| **Public Suffix List** (Mozilla Foundation and contributors) | `lib/psl/PublicSuffixList.default.js` (PSL snapshot) | MPL 2.0 — https://publicsuffix.org/ — full text: https://mozilla.org/MPL/2.0/ |
| **HaGeZi DNS blocklists** — "The World's Most Abused TLDs" | `data/spam-tlds.js` — auto-added safer-region TLDs on this list are left out | GPLv3 — https://github.com/hagezi/dns-blocklists |
| **HaGeZi DNS blocklists** — "DynDNS" + "Badware Hoster", merged with **Kees1958 "Suspicious websites"** (same author as this extension) | `data/scam-host-list.js` (copied from Shared_Extension_Utilities) — "Block exfiltrating (phishing) data to suspicious domains" | HaGeZi: GPLv3 — https://github.com/hagezi/dns-blocklists · Kees1958: same authors as this extension |
| **GeoNames** country information (land neighbours) | `data/country-geo.js` (built in Shared_Extension_Utilities) — the safer regions' neighbouring countries | CC BY 4.0 — data by GeoNames, https://www.geonames.org (https://creativecommons.org/licenses/by/4.0/) |
| **IANA tz database** (time-zone names → country) | `data/country-geo.js` — the safer regions' country for a language without one | Public domain — https://www.iana.org/time-zones |
