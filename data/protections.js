// ── data/protections.js ───────────────────────────────────────────────────────
// The level-2 ("Mild") protections — the ONE list the DNR builder (core/protection-rules.js), the popup's colours
// (core/matrix-decide.js) and its texts read. Owner 2026-12-04: Safe Surfing Sentinel 2.0's "On every site" firewall
// protections, on from level 2 and at every level above it (PROTECTION_LEVELS); the built-in whitelist exempts from
// them at WHITELIST_LEVELS (levels 2 and 3). The extra protections SSS gives domains on the abused-TLD list
// are not part of this (owner 2026-12-04: "leave that for the time being").
// 1.0.8/1.0.9 (owner 2026-12-04), protections of 3D Matrix's own: 3P scripts and frames · WebSocket and WebTransport
// from the suspicious-domains list (data/scam-host-list.js), after the abused-TLD blocks; and, after SSS's messaging-bot block, data SENT (POST,
// PUT, PATCH — data/protection-data.js EXFIL_METHODS) to a third party on an abused TLD or on that list.
//
// Fields
//   key          stable id (rule ids and texts refer to it — never rename)
//   label        the short name — exactly as in SSS 2.0's popup for the protections that come from SSS
//   description  one sentence (hover text)
//   whitelist    how the built-in whitelist exempts at WHITELIST_LEVELS:
//                REQUEST — a request TO a whitelisted host is not blocked
//                PAGE    — a whitelisted SITE's own pages are not covered (used where the blocked hosts are themselves on
//                          the whitelist: discord.com, slack.com, telegram.org — a request exemption would switch it off)
//                NONE    — never exempt (local-network targets are never on the whitelist)
// ─────────────────────────────────────────────────────────────────────────────

export const WHITELIST_EXEMPT = Object.freeze({ REQUEST: "request", PAGE: "page", NONE: "none" });

export const PROTECTION_KEY = Object.freeze({
  LOCAL_NETWORK:   "blockLocalNetwork",
  SUSPICIOUS_3P:   "blockSuspicious3p",
  HTTP_3P:         "block3pHttp",
  ABUSED_TLD_CODE: "blockAbusedTlds",
  ABUSED_TLD_LIVE: "blockAbusedTldsLive",
  SUSPICIOUS_CODE: "blockSuspiciousDomains",
  SUSPICIOUS_LIVE: "blockSuspiciousDomainsLive",
  WEB_BUNDLES:     "blockWebBundles",
  EXFIL_BOTS:      "blockExfilMessagingBots",
  EXFIL_ABUSED_TLD: "blockExfilAbusedTlds",
  EXFIL_SUSPICIOUS: "blockExfilSuspiciousDomains"
});

// Display order (owner 2026-12-04; the same in 3P Matrix and Safe Surfing Sentinel): what a page LOADS first, then
// the data it SENDS (exfiltrating), each from generic to specific.
//   Loading:  your local network (owner: first) · Web Bundles (owner: second — every site, also the site itself) ·
//             every 3P request by connection (plain HTTP) · by address (raw IP, odd port) · by list, abused TLDs (broad) before suspicious
//             domains (narrower), each as two rows — scripts and frames · WebSocket and WebTransport (owner 1.0.9:
//             two rows, as 3P Matrix's switches)
//   Sending:  data sent to abused TLDs · to suspicious domains · to messaging-bot endpoints (most specific)
export const PROTECTIONS = Object.freeze([
  { key: PROTECTION_KEY.LOCAL_NETWORK, whitelist: WHITELIST_EXEMPT.NONE,
    label: "Block pages from reaching your local network",
    description: "Stops web pages from probing or connecting to devices on your local network." },
  { key: PROTECTION_KEY.WEB_BUNDLES, whitelist: WHITELIST_EXEMPT.REQUEST,
    label: "Block Web Bundles (bundled resources that hide code)",
    description: "Blocks Web Bundle (.wbn) files on every site, also from the site itself — a packaging format that can hide malicious code from inspection." },
  { key: PROTECTION_KEY.HTTP_3P, whitelist: WHITELIST_EXEMPT.REQUEST,
    label: "Block 3P requests sent over plain, unencrypted HTTP",
    description: "Blocks third-party requests sent over plain, unencrypted HTTP instead of HTTPS." },
  { key: PROTECTION_KEY.SUSPICIOUS_3P, whitelist: WHITELIST_EXEMPT.REQUEST,
    label: "Block 3P requests to raw IPs or odd ports",
    description: "Blocks third-party requests to raw IP addresses or sent over an unusual explicit port — rare for legitimate services." },
  { key: PROTECTION_KEY.ABUSED_TLD_CODE, whitelist: WHITELIST_EXEMPT.REQUEST,
    label: "Block 3P scripts and frames from abused TLDs",
    description: "Blocks third-party scripts and frames from top-level domains disproportionately used for abuse." },
  { key: PROTECTION_KEY.ABUSED_TLD_LIVE, whitelist: WHITELIST_EXEMPT.REQUEST,
    label: "Block 3P WebSocket and WebTransport from abused TLDs",
    description: "Blocks third-party WebSocket and WebTransport connections to top-level domains disproportionately used for abuse." },
  { key: PROTECTION_KEY.SUSPICIOUS_CODE, whitelist: WHITELIST_EXEMPT.REQUEST,
    label: "Block 3P scripts and frames from suspicious domains",
    description: "Blocks third-party scripts and frames from the suspicious-domains list: free hosting and dynamic-DNS services abused for phishing, and known suspicious sites." },
  { key: PROTECTION_KEY.SUSPICIOUS_LIVE, whitelist: WHITELIST_EXEMPT.REQUEST,
    label: "Block 3P WebSocket and WebTransport from suspicious domains",
    description: "Blocks third-party WebSocket and WebTransport connections to the suspicious-domains list: free hosting and dynamic-DNS services abused for phishing, and known suspicious sites." },
  { key: PROTECTION_KEY.EXFIL_ABUSED_TLD, whitelist: WHITELIST_EXEMPT.REQUEST,
    label: "Block exfiltrating (phishing) data to abused TLDs",
    description: "Blocks a page sending data (form posts in frames, uploads, beacons) to another site on a top-level domain disproportionately used for abuse." },
  { key: PROTECTION_KEY.EXFIL_SUSPICIOUS, whitelist: WHITELIST_EXEMPT.REQUEST,
    label: "Block exfiltrating (phishing) data to suspicious domains",
    description: "Blocks a page sending data (form posts in frames, uploads, beacons) to another site on the suspicious-domains list: free hosting and dynamic-DNS services abused for phishing, and known suspicious sites." },
  { key: PROTECTION_KEY.EXFIL_BOTS, whitelist: WHITELIST_EXEMPT.PAGE,
    label: "Block exfiltrating (phishing) data to messaging bots",
    description: "Blocks a page sending your data to Telegram, Discord or similar bot endpoints — a common phishing channel." }
].map((p) => Object.freeze(p)));

export const PROTECTION_BY_KEY = Object.freeze(Object.fromEntries(PROTECTIONS.map((p) => [p.key, p])));

// Rule ids inside a protection group (data/constants.js PROTECTION_GROUP_STRIDE — must stay below it).
export const PROTECTION_RULE_ID = Object.freeze({
  LOCAL_NAMES: 1, LOCAL_IPV4: 2, LOCAL_IPV6: 3,
  RAW_IP: 4, ODD_PORT: 5,
  HTTP: 6,
  WEB_BUNDLE: 7,
  ABUSED_CODE: 8, ABUSED_LIVE: 9,
  SUSPICIOUS_CODE: 10, SUSPICIOUS_LIVE: 11,                 // 1.0.8 / 1.0.9
  EXFIL_TLD: 12, EXFIL_SUSPICIOUS: 13,                      // 1.0.8
  EXFIL_FIRST: 14                      // + channel index (data/protection-data.js MESSAGING_BOT_CHANNELS) — keep last
});
