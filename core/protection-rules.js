// ── core/protection-rules.js ──────────────────────────────────────────────────
// Pure: the level-2 ("Mild") protections (data/protections.js) as DNR rules, and the two checks the popup needs to
// show them. No Chrome API calls. Ported from Safe Surfing Sentinel 2.0.0 core/rule-builder.js (protectionRules),
// "On every site" only (owner 2026-12-04).
//
// Public interface:
//   buildProtectionRules(state)                  — Rule[] for every rule group whose level is in PROTECTION_LEVELS
//   protectionsOn(level)                         — true when the protections apply at that level
//   abusedTlds(safeTlds)                         — the abused-TLD list minus the user's own safer-region TLDs
//   cellProtection(ctx, host, column)            — the protection key that blocks EVERY request of this column from
//                                                  this host on the page (decided by host + type alone), or null.
//                                                  ctx = { level, pageSite, safeTlds } (core/matrix-decide.js)
//   requestProtection(url, type, topHost, method) — the protection key whose PATTERN this one request matches (address,
//                                                  scheme, port, path, method), or null — level and whitelist not judged
//                                                  (core/recorder.js: tells our blocks from other extensions')
//
// Rules (per group, core/policy.js levelGroups — group scope as for the level rules: topDomains / excludedTopDomains)
//   every rule is third-party only (domainType thirdParty), except Web Bundles (any Web Bundle, as in SSS)
//   exfiltration to abused TLDs / suspicious domains (1.0.8): requestMethods EXFIL_METHODS, every sub-resource type.
//   A form a TOP page submits to another site is not covered (a top-level navigation is never "third party" in DNR).
//   built-in whitelist at WHITELIST_LEVELS, per protection (data/protections.js `whitelist`):
//     REQUEST → excludedRequestDomains BUILTIN_ALL · PAGE → excludedTopDomains BUILTIN_ALL · NONE → nothing
//   priority PROTECTION_BLOCK: above every level allow (a level's allow never lifts a protection), below the matrix
//   (your own rule wins, as everywhere in 3D Matrix Evolution).
// ─────────────────────────────────────────────────────────────────────────────

import { PRIORITY, PROTECTION_RULE_ID_BASE, PROTECTION_GROUP_STRIDE, PROTECTION_LEVELS, WHITELIST_LEVELS,
         COLUMN, COLUMN_OF_TYPE } from "../data/constants.js";
import { PROTECTION_KEY as KEY, PROTECTION_BY_KEY, WHITELIST_EXEMPT, PROTECTION_RULE_ID as ID } from "../data/protections.js";
import { RT_ALL_SUB, RT_CODE, RT_LIVE, RT_WEB_BUNDLE, HTTP_URL_FILTER, IP_LITERAL_REGEX,
         NON_STANDARD_PORT_REGEX, LOCAL_NETWORK_NAME_DOMAINS, LOCAL_NETWORK_INITIATOR_EXEMPT, MESSAGING_BOT_CHANNELS,
         EXFIL_METHODS, buildLocalNetworkIpv4Regex, buildLocalNetworkIpv6Regex } from "../data/protection-data.js";
import { SPAM_TLDS, SPAM_TLD_EXCEPTIONS } from "../data/spam-tlds.js";
import { BUILTIN_ALL } from "../data/builtin-domains.js";
import { SCAM_HOST_DOMAINS } from "../data/scam-host-list.js";
import { levelGroups, GROUP_KIND } from "./policy.js";
import { registeredDomain, isInDomainList } from "../util/domain.js";

const BLOCK = Object.freeze({ type: "block" });
const THIRD_PARTY = Object.freeze({ domainType: "thirdParty" });
const ARRAY_KEYS = new Set(["topDomains", "excludedTopDomains", "requestDomains", "excludedRequestDomains",
                            "initiatorDomains", "excludedInitiatorDomains"]);
const LOCAL_IPV4_REGEX = buildLocalNetworkIpv4Regex();
const LOCAL_IPV6_REGEX = buildLocalNetworkIpv6Regex();
const URL_FILTER_ANCHOR = "|";
const URL_FILTER_WILDCARD = "*";
// Columns a host-wide protection blocks (cellProtection): what its rule's resource types cover.
const CODE_COLUMNS_OF = Object.freeze(new Set([...RT_CODE, ...RT_LIVE].map((t) => COLUMN_OF_TYPE[t])));
const LIVE_COLUMNS = Object.freeze(new Set(RT_LIVE.map((t) => COLUMN_OF_TYPE[t])));

export function protectionsOn(level) { return PROTECTION_LEVELS.includes(level); }
function whitelistExempts(level) { return WHITELIST_LEVELS.includes(level); }

// The abused-TLD list minus the user's own safer-region TLDs (exact entries — as SSS effectiveAbusedTlds).
export function abusedTlds(safeTlds) {
  const safe = Array.isArray(safeTlds) ? safeTlds : [];                  // guard
  return safe.length ? SPAM_TLDS.filter((t) => !safe.includes(t)) : SPAM_TLDS;
}

// Merges condition parts; domain arrays are concatenated and de-duplicated.
function cond(...parts) {
  const out = {};
  for (const part of parts) {
    for (const [k, v] of Object.entries(part || {})) {
      out[k] = ARRAY_KEYS.has(k) ? [...new Set([...(out[k] || []), ...v])] : v;
    }
  }
  return out;
}

function groupScope(group) {
  if (group.kind === GROUP_KIND.LOCKED) return { topDomains: [...group.sites] };
  return group.sites.length ? { excludedTopDomains: [...group.sites] } : {};
}

function whitelistPart(key, level) {
  if (!whitelistExempts(level) || !BUILTIN_ALL.length) return {};
  const how = PROTECTION_BY_KEY[key].whitelist;
  if (how === WHITELIST_EXEMPT.REQUEST) return { excludedRequestDomains: [...BUILTIN_ALL] };
  if (how === WHITELIST_EXEMPT.PAGE) return { excludedTopDomains: [...BUILTIN_ALL] };
  return {};
}

function rulesOfGroup(state, group) {
  const L = group.level;
  const scope = groupScope(group);
  const out = [];
  const add = (localId, key, ...parts) => out.push({
    id: PROTECTION_RULE_ID_BASE + PROTECTION_GROUP_STRIDE * group.index + localId,
    priority: PRIORITY.PROTECTION_BLOCK, action: BLOCK, condition: cond(scope, whitelistPart(key, L), ...parts)
  });

  // Local network: names and private addresses; pages on the local network itself are exempt.
  const local = cond(THIRD_PARTY, { resourceTypes: [...RT_ALL_SUB], excludedInitiatorDomains: [...LOCAL_NETWORK_INITIATOR_EXEMPT] });
  add(ID.LOCAL_NAMES, KEY.LOCAL_NETWORK, local, { requestDomains: [...LOCAL_NETWORK_NAME_DOMAINS] });
  add(ID.LOCAL_IPV4,  KEY.LOCAL_NETWORK, local, { regexFilter: LOCAL_IPV4_REGEX, isUrlFilterCaseSensitive: false });
  add(ID.LOCAL_IPV6,  KEY.LOCAL_NETWORK, local, { regexFilter: LOCAL_IPV6_REGEX, isUrlFilterCaseSensitive: false });
  // Raw IPs and odd ports
  const any3p = cond(THIRD_PARTY, { resourceTypes: [...RT_ALL_SUB] });
  add(ID.RAW_IP,   KEY.SUSPICIOUS_3P, any3p, { regexFilter: IP_LITERAL_REGEX, isUrlFilterCaseSensitive: false });
  add(ID.ODD_PORT, KEY.SUSPICIOUS_3P, any3p, { regexFilter: NON_STANDARD_PORT_REGEX, isUrlFilterCaseSensitive: false });
  // Plain HTTP
  add(ID.HTTP, KEY.HTTP_3P, any3p, { urlFilter: HTTP_URL_FILTER });
  // Abused TLDs · suspicious domains (1.0.8/1.0.9): scripts and frames · WebSocket and WebTransport
  const abused = cond(THIRD_PARTY, { requestDomains: [...abusedTlds(state.safeZone.tlds)], excludedRequestDomains: [...SPAM_TLD_EXCEPTIONS] });
  add(ID.ABUSED_CODE, KEY.ABUSED_TLD_CODE, abused, { resourceTypes: [...RT_CODE] });
  add(ID.ABUSED_LIVE, KEY.ABUSED_TLD_LIVE, abused, { resourceTypes: [...RT_LIVE] });
  if (SCAM_HOST_DOMAINS.length) {
    const suspicious = cond(THIRD_PARTY, { requestDomains: [...SCAM_HOST_DOMAINS] });
    add(ID.SUSPICIOUS_CODE, KEY.SUSPICIOUS_CODE, suspicious, { resourceTypes: [...RT_CODE] });
    add(ID.SUSPICIOUS_LIVE, KEY.SUSPICIOUS_LIVE, suspicious, { resourceTypes: [...RT_LIVE] });
  }
  // Web Bundles (any)
  add(ID.WEB_BUNDLE, KEY.WEB_BUNDLES, { resourceTypes: [...RT_WEB_BUNDLE] });
  // Messaging bots: one rule per channel; the service's own pages are exempt
  MESSAGING_BOT_CHANNELS.forEach((c, i) => add(ID.EXFIL_FIRST + i, KEY.EXFIL_BOTS, {
    resourceTypes: [...RT_ALL_SUB], requestDomains: [...c.requestDomains], excludedInitiatorDomains: [...c.ownDomains],
    urlFilter: c.urlFilter
  }));
  // 1.0.8: data sent to a third party on an abused TLD · on the suspicious-domains list
  const sends = cond(THIRD_PARTY, { resourceTypes: [...RT_ALL_SUB], requestMethods: [...EXFIL_METHODS] });
  add(ID.EXFIL_TLD, KEY.EXFIL_ABUSED_TLD, sends, { requestDomains: [...abusedTlds(state.safeZone.tlds)], excludedRequestDomains: [...SPAM_TLD_EXCEPTIONS] });
  if (SCAM_HOST_DOMAINS.length) add(ID.EXFIL_SUSPICIOUS, KEY.EXFIL_SUSPICIOUS, sends, { requestDomains: [...SCAM_HOST_DOMAINS] });
  return out;
}

export function buildProtectionRules(state) {
  return levelGroups(state).filter((g) => protectionsOn(g.level)).flatMap((g) => rulesOfGroup(state, g));
}

// ── Popup checks ─────────────────────────────────────────────────────────────
function isThirdParty(host, pageSite) { return registeredDomain(host) !== pageSite; }
function whitelisted(level, key, host) {
  return whitelistExempts(level) && PROTECTION_BY_KEY[key].whitelist === WHITELIST_EXEMPT.REQUEST && isInDomainList(host, BUILTIN_ALL);
}
const asUrl = (host) => `https://${host}/`;   // a cell has no address of its own: the plainest request to the host

// Host-wide protections only (the request rules — HTTP, port, .wasm, webhook paths — depend on the address).
export function cellProtection(ctx, host, column) {
  if (!protectionsOn(ctx.level) || !host) return null;
  const hit = (key) => (whitelisted(ctx.level, key, host) ? null : key);
  if (column === COLUMN.BUNDLE) { const k = hit(KEY.WEB_BUNDLES); if (k) return k; }   // any Web Bundle, first party too
  if (!isThirdParty(host, ctx.pageSite)) return null;
  const url = asUrl(host);
  const localPage = isInDomainList(ctx.pageSite, LOCAL_NETWORK_INITIATOR_EXEMPT);
  if (!localPage && (isInDomainList(host, LOCAL_NETWORK_NAME_DOMAINS) || new RegExp(LOCAL_IPV4_REGEX, "i").test(url) ||
      new RegExp(LOCAL_IPV6_REGEX, "i").test(url))) return KEY.LOCAL_NETWORK;
  if (new RegExp(IP_LITERAL_REGEX, "i").test(url)) { const k = hit(KEY.SUSPICIOUS_3P); if (k) return k; }
  if (CODE_COLUMNS_OF.has(column) && isInDomainList(host, abusedTlds(ctx.safeTlds)) && !isInDomainList(host, SPAM_TLD_EXCEPTIONS)) {
    const k = hit(LIVE_COLUMNS.has(column) ? KEY.ABUSED_TLD_LIVE : KEY.ABUSED_TLD_CODE);
    if (k) return k;
  }
  if (CODE_COLUMNS_OF.has(column) && isInDomainList(host, SCAM_HOST_DOMAINS)) {
    const k = hit(LIVE_COLUMNS.has(column) ? KEY.SUSPICIOUS_LIVE : KEY.SUSPICIOUS_CODE);
    if (k) return k;
  }
  return null;
}

// DNR urlFilter subset used here: a leading "|" anchors at the start, "*" matches anything, the rest is literal.
function urlFilterMatches(filter, url) {
  const anchored = filter.startsWith(URL_FILTER_ANCHOR);
  const body = anchored ? filter.slice(URL_FILTER_ANCHOR.length) : filter;
  const rx = body.split(URL_FILTER_WILDCARD).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*");
  return new RegExp((anchored ? "^" : "") + rx, "i").test(url);
}

export function requestProtection(url, type, topHost, method) {
  let host;
  try { host = new URL(url).hostname.replace(/^\[|\]$/g, ""); } catch { return null; }   // guard: not a URL
  const pageSite = registeredDomain(topHost || "");
  const thirdParty = !!host && isThirdParty(host, pageSite);
  const column = COLUMN_OF_TYPE[type];
  if (!column) return null;
  if (thirdParty) {
    const localPage = isInDomainList(pageSite, LOCAL_NETWORK_INITIATOR_EXEMPT);
    if (!localPage && (isInDomainList(host, LOCAL_NETWORK_NAME_DOMAINS) || new RegExp(LOCAL_IPV4_REGEX, "i").test(url) ||
        new RegExp(LOCAL_IPV6_REGEX, "i").test(url))) return KEY.LOCAL_NETWORK;
    if (new RegExp(IP_LITERAL_REGEX, "i").test(url) || new RegExp(NON_STANDARD_PORT_REGEX, "i").test(url)) return KEY.SUSPICIOUS_3P;
    if (urlFilterMatches(HTTP_URL_FILTER, url)) return KEY.HTTP_3P;
    if (typeof method === "string" && EXFIL_METHODS.includes(method.toLowerCase())) {
      if (isInDomainList(host, SPAM_TLDS) && !isInDomainList(host, SPAM_TLD_EXCEPTIONS)) return KEY.EXFIL_ABUSED_TLD;
      if (isInDomainList(host, SCAM_HOST_DOMAINS)) return KEY.EXFIL_SUSPICIOUS;
    }
  }
  if (RT_WEB_BUNDLE.includes(type)) return KEY.WEB_BUNDLES;
  const bot = MESSAGING_BOT_CHANNELS.find((c) => isInDomainList(host, c.requestDomains) && urlFilterMatches(c.urlFilter, url) &&
                                               !isInDomainList(pageSite, c.ownDomains));
  return bot ? KEY.EXFIL_BOTS : null;
}
