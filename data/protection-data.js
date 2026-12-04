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
// Loopback (127/8, ::1, localhost) is deliberately NOT a local-network target, so local helper apps (password-manager
// bridges, dev servers) keep working — but a raw 127.x address is still a raw IP (blockSuspicious3p).
export const LOCAL_NETWORK_NAME_DOMAINS = Object.freeze(["local", "lan", "internal", "home.arpa"]);
export const LOCAL_NETWORK_INITIATOR_EXEMPT = Object.freeze([...LOCAL_NETWORK_NAME_DOMAINS, "localhost", "127.0.0.1"]);
const OCTET = "(?:\\.[0-9]+)";
const LOCAL_IPV4_RANGES = Object.freeze([
  { restOctets: 3, prefixes: ["10"] },                                    // 10.0.0.0/8
  { restOctets: 2, prefixes: [
    "192\\.168",                                                          // 192.168.0.0/16
    "172\\.(?:1[6-9]|2[0-9]|3[01])",                                      // 172.16.0.0/12
    "169\\.254",                                                          // link-local
    "100\\.(?:6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])"                      // carrier-grade NAT
  ] }
]);
const IPV4_MAPPED_PRIVATE_HEX_GROUPS = Object.freeze(["a[0-9a-f][0-9a-f]", "c0a8", "ac1[0-9a-f]", "a9fe", "64[4-7][0-9a-f]"]);
const LOCAL_IPV6_FRAGMENTS = Object.freeze([`::ffff:(?:${IPV4_MAPPED_PRIVATE_HEX_GROUPS.join("|")}):[0-9a-f]+`]);
const URL_HEAD = "^[a-z][a-z0-9+.-]*://(?:[^/?#@]*@)?";
const URL_TAIL = "(?::[0-9]+)?(?:[/?#]|$)";
// Two rules, because one combined regex exceeds Chrome's RE2 memory limit.
export function buildLocalNetworkIpv4Regex() {
  const parts = LOCAL_IPV4_RANGES.map((r) => `(?:${r.prefixes.join("|")})${OCTET}{${r.restOctets}}`);
  return `${URL_HEAD}(?:${parts.join("|")})${URL_TAIL}`;
}
export function buildLocalNetworkIpv6Regex() {
  return `${URL_HEAD}\\[(?:${LOCAL_IPV6_FRAGMENTS.join("|")})\\]${URL_TAIL}`;
}

// ── Messaging-bot exfiltration channels ──────────────────────────────────────
// Almost never called from a web page legitimately: a bot token or webhook URL in page code is readable by anyone, so
// real integrations call them from a server. Per channel: requestDomains (host or any subdomain), urlFilter (DNR
// syntax: plain substring, * and a leading |), ownDomains (the service's own pages, exempt).
export const MESSAGING_BOT_CHANNELS = Object.freeze([
  { id: "telegramBot",    requestDomains: ["api.telegram.org"], urlFilter: "api.telegram.org/bot", ownDomains: ["telegram.org", "t.me"] },
  { id: "discordWebhook", requestDomains: ["discord.com", "discordapp.com"], urlFilter: "/api/*webhooks/", ownDomains: ["discord.com", "discordapp.com"] },
  { id: "slackWebhook",   requestDomains: ["hooks.slack.com"], urlFilter: "hooks.slack.com/services/", ownDomains: ["slack.com"] }
].map((c) => Object.freeze({ ...c, requestDomains: Object.freeze(c.requestDomains), ownDomains: Object.freeze(c.ownDomains) })));
