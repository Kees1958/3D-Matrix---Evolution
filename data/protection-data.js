// ── data/protection-data.js ───────────────────────────────────────────────────
// Static data behind the level-2 ("Mild") protections (data/protections.js, core/protection-rules.js). Pure data and
// pure regex builders. Ported from Safe Surfing Sentinel 2.0.0 (data/constants.js, data/network-data.js,
// data/exfil-channels.js — same authors); only what the "On every site" protections use (owner 2026-12-04).
//
//   RT_*                     — Chrome resource-type sets the protections target
//   HTTP_URL_FILTER          — a plain-HTTP request URL
//   IP_LITERAL_REGEX         — a request to a raw IPv4 / [IPv6] address
//   NON_STANDARD_PORT_REGEX  — a request with an explicit port other than USUAL_PORTS
//   LOCAL_NETWORK_*          — local-network host names, the pages exempt, and the private-address regexes
//   MESSAGING_BOT_CHANNELS   — where phishing pages send stolen data (Telegram bots, Discord / Slack webhooks)
//
// 1.0.9 (owner 2026-12-04): no WebAssembly rule — DNR only sees a .wasm file by its name (a renamed file passes) and
// WebAssembly is always loaded by a script, which the script blocks already stop.
// Not ported: SSS's byethost free-hosting regex (part of its raw-IP rule in code, but the protection's name and
// description no longer mention free hosting since SSS 1.0.2 — owner decision 2026-11-26).
// ─────────────────────────────────────────────────────────────────────────────

// ── Resource types ───────────────────────────────────────────────────────────
// Everything a page can load besides the top-level document (Chrome's ResourceType enum).
export const RT_ALL_SUB = Object.freeze(["sub_frame", "stylesheet", "script", "image", "font", "object", "xmlhttprequest",
  "ping", "csp_report", "media", "websocket", "webtransport", "webbundle", "other"]);
// 1.0.8 — the exfiltration blocks (abused TLDs, suspicious domains): the request methods that SEND data. A GET can carry
// data in its address too, but every page load is a GET — blocking those is the level's job, not a protection's.
export const EXFIL_METHODS = Object.freeze(["post", "put", "patch"]);
export const RT_CODE = Object.freeze(["script", "sub_frame"]);                  // 3P scripts + frames
export const RT_LIVE = Object.freeze(["websocket", "webtransport"]);            // live connections
export const RT_WEB_BUNDLE = Object.freeze(["webbundle"]);

// ── Request patterns ─────────────────────────────────────────────────────────
export const HTTP_URL_FILTER = "|http://";
export const IP_LITERAL_REGEX = "^[a-z]+://(\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}([:/]|$)|\\[[0-9a-fA-F:]+\\])";
// Ports that are not "odd": the two encrypted ones (an implicit default port — no ":port" in the URL — is never
// judged here; plain HTTP is its own protection).
export const USUAL_PORTS = Object.freeze([443, 8443]);
// Any explicit port EXCEPT USUAL_PORTS — one RE2 regex (no look-ahead in RE2), so "not 443 / 8443" is expanded digit by
// digit. Regenerate by hand if USUAL_PORTS changes (tools/test-matrix.mjs checks it against USUAL_PORTS).
export const NON_STANDARD_PORT_REGEX = "^[a-z]+://[^/:]+:(?:" + [
  "[0-9]",                                                        // 1 digit
  "[0-9]{2}",                                                     // 2 digits
  "[0-35-9][0-9]{2}|4[0-35-9][0-9]|44[0-24-9]",                   // 3 digits, not 443
  "[0-79][0-9]{3}|8[0-35-9][0-9]{2}|84[0-35-9][0-9]|844[0-24-9]", // 4 digits, not 8443
  "[0-9]{5}"                                                      // 5 digits
].join("|") + ")(?:[/?#]|$)";

// ── Local network ────────────────────────────────────────────────────────────
// Shared (2026-12-04): the local-network names, exempt pages and private-address regexes come from the shared
// data/network-data.js (Shared_Extension_Utilities — copied by tools/sync-shared-lists.mjs, never edited here).
// Loopback (127/8, ::1, localhost) is deliberately NOT a local-network target, so local helper apps keep working —
// but a raw 127.x address is still a raw IP. Two regex rules, because one combined regex exceeds Chrome's RE2 limit.
export { LOCAL_NETWORK_NAME_DOMAINS, LOCAL_NETWORK_INITIATOR_EXEMPT, buildLocalNetworkIpv4Regex, buildLocalNetworkIpv6Regex }
  from "./network-data.js";

// ── Messaging-bot exfiltration channels ──────────────────────────────────────
// Shared (2026-12-04): the one table in data/messaging-bot-channels.js (Shared_Extension_Utilities — copied, never
// edited here). Per channel: id, label, requestDomains (host or any subdomain), urlFilter (DNR syntax), ownDomains.
export { MESSAGING_BOT_CHANNELS } from "./messaging-bot-channels.js";
