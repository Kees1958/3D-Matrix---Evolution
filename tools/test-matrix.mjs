#!/usr/bin/env node
// ── tools/test-matrix.mjs ─────────────────────────────────────────────────────
// Unit test for the matrix engine (no browser):
//   1. click semantics, save and revert (core/matrix-model.js)
//   2. the popup's colour (core/matrix-decide.js) equals the decision of the DNR rules (core/rule-builder.js),
//      replayed by a small DNR matcher below, for every level × lock × content-mode set × host × column of the
//      fixtures, with and without temporary changes — the level-2 protections included (abused-TLD, raw-IP and
//      local-network hosts, the Web Bundle column)
//   3. the protections' request check (core/protection-rules.js requestProtection), the odd-port regex against
//      USUAL_PORTS, and the schema-1 → 2 level migration (data/state-storage.js)
// Usage: node tools/test-matrix.mjs        Exit: 0 = all pass · 1 = a case failed
// ─────────────────────────────────────────────────────────────────────────────

import { readFileSync } from "node:fs";
import { LEVEL, LEVEL_MIN, LEVEL_MAX, COLUMNS, COLUMN, SCOPE_GLOBAL, ANY_DEST, ANY_COLUMN, ANY_LEVEL, MATRIX_ACTION,
         CDN_HOST_MARKER, CONTENT_MODE, DEFAULT_CONTENT_MODES } from "../data/constants.js";
import { modeOfLevel } from "../core/content-mode.js";
import { clickEdit, saveScope, revertScope, effectiveRules, tempCount, editsToReach, saveAll, normalizeRule } from "../core/matrix-model.js";
import { parseRules, formatRules, cleanRules, cleanRule, PARSE_ERROR } from "../core/rule-text.js";
import { effectiveLevel } from "../core/policy.js";
import { RULE_COMMENT, RULE_TYPE_ALIASES, RETIRED_RULE_TYPES, COLUMN_OF_TYPE } from "../data/constants.js";
import { decide, indexRules } from "../core/matrix-decide.js";
import { buildDynamicRules, buildSessionRules } from "../core/rule-builder.js";
import { registeredDomain } from "../util/domain.js";
import { BUILTIN_BOTH } from "../data/builtin-domains.js";
import { SPAM_TLDS } from "../data/spam-tlds.js";
import { PROTECTION_KEY } from "../data/protections.js";
import { USUAL_PORTS, NON_STANDARD_PORT_REGEX, MESSAGING_BOT_CHANNELS, EXFIL_METHODS, RT_WEB_BUNDLE } from "../data/protection-data.js";
import { requestProtection, cellProtection, buildProtectionRules } from "../core/protection-rules.js";
import { PROTECTION_RULE_ID } from "../data/protections.js";
import { SCAM_HOST_DOMAINS } from "../data/scam-host-list.js";
import { STATE_V1_LEVEL_MAP, PRIORITY, PROTECTION_LEVELS, WHITELIST_LEVELS, PROTECTION_GROUP_STRIDE } from "../data/constants.js";

// data/state-storage.js registers a chrome.storage listener when loaded: a do-nothing stand-in, then import it.
globalThis.chrome ??= { storage: { onChanged: { addListener() {} } } };
const { normalizeState } = await import("../data/state-storage.js");

// ── Settings (one place) ─────────────────────────────────────────────────────
const EXIT = Object.freeze({ OK: 0, FAILED: 1 });
const PAGE = "www.news.example";                          // the page under test (site news.example)
const OTHER_PAGE = "shop.example";                        // a second site (site-scoped rules must not reach it)
const TRACKER = "tracker.test";
const TRACKER_SUB = "pix.tracker.test";
const TRACKER_PAGE = `www.${TRACKER}`;                  // the tracker's own site: global rules must leave its own content alone
const CDN_HOST = `static${CDN_HOST_MARKER}.vendor.test`;
const SAFE_TLD = "nl";
const SAFE_HOST = `widgets.shop.${SAFE_TLD}`;
const [WHITELIST_HOST] = BUILTIN_BOTH;
const ABUSED_TLD = SPAM_TLDS.find((t) => !t.includes(".") && t !== SAFE_TLD);   // a plain abused TLD from the list
const ABUSED_HOST = `ads.badsite.${ABUSED_TLD}`;           // blockAbusedTlds / -Live
const RAW_IP_HOST = "203.0.113.7";                        // blockSuspicious3p (documentation range, not private)
const LOCAL_NAME_HOST = "printer.local";                   // blockLocalNetwork (name)
const LOCAL_IP_HOST = "192.168.1.20";                      // blockLocalNetwork (private address)
const [SUSPICIOUS_DOMAIN] = SCAM_HOST_DOMAINS;
const SUSPICIOUS_HOST = `login.${SUSPICIOUS_DOMAIN}`;      // blockExfilSuspiciousDomains (a subdomain counts too)
const [SEND_METHOD] = EXFIL_METHODS;
const READ_METHOD = "GET";                                 // a method that only asks for data
const CELL_METHOD = READ_METHOD.toLowerCase();             // a cell's plainest request loads content (DNR: lower case)
const HOSTS = Object.freeze([TRACKER, TRACKER_SUB, CDN_HOST, SAFE_HOST, WHITELIST_HOST, ABUSED_HOST, RAW_IP_HOST, LOCAL_NAME_HOST, LOCAL_IP_HOST, SUSPICIOUS_HOST]);
const { ALLOW, BLOCK } = MATRIX_ACTION;

let failed = 0;
function eq(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) { failed++; console.error(`FAIL ${name}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`); }
}

// ── 1. Model ─────────────────────────────────────────────────────────────────
{
  const site = registeredDomain(PAGE);
  const cell = { level: LEVEL.HIGH, scope: site, dest: TRACKER, column: COLUMN.SCRIPT };
  let edits = clickEdit([], [], cell, BLOCK);
  eq("click sets a temporary rule", edits.map((e) => e.action), [BLOCK]);
  edits = clickEdit([], edits, cell, BLOCK);
  eq("same half again clears it", edits, []);
  edits = clickEdit([], [], cell, ALLOW);
  const saved = saveScope([], edits, site);
  eq("save moves it to permanent", [saved.permanent.length, saved.edits.length], [1, 0]);
  edits = clickEdit(saved.permanent, [], cell, ALLOW);           // clear a permanent rule temporarily
  eq("clearing a permanent rule is a temporary null edit", edits.map((e) => e.action), [null]);
  eq("…which hides it", effectiveRules(saved.permanent, edits), []);
  eq("revert brings it back", effectiveRules(saved.permanent, revertScope(edits, site)).length, 1);
  edits = clickEdit(saved.permanent, edits, cell, ALLOW);
  eq("back to the permanent value: no change left", edits, []);
  const g = clickEdit([], [], { level: ANY_LEVEL, scope: SCOPE_GLOBAL, dest: TRACKER, column: ANY_COLUMN }, BLOCK);
  eq("temp count per scope", [tempCount(g, SCOPE_GLOBAL), tempCount(g, site)], [1, 0]);
  let threw = false;
  try { clickEdit([], [], { level: ANY_LEVEL, scope: SCOPE_GLOBAL, dest: ANY_DEST, column: ANY_COLUMN }, BLOCK); } catch { threw = true; }
  const other = clickEdit([], [], { ...cell, level: LEVEL.STRICT }, ALLOW);
  eq("same cell at another level is another rule", effectiveRules([], [...clickEdit([], [], cell, BLOCK), ...other]).length, 2);
  eq("no rule for every type of every third party", threw, true);
}

// ── 1b. Rule text and spreadsheet rows ───────────────────────────────────────
{
  const site = registeredDomain(PAGE);
  const [alias] = Object.keys(RULE_TYPE_ALIASES);
  const text = [`${RULE_COMMENT} comment`, "", `${ANY_LEVEL} ${SCOPE_GLOBAL} ${TRACKER} ${ANY_COLUMN} ${BLOCK}`,
                `${LEVEL.SMART} ${PAGE} ${TRACKER_SUB} ${alias} ${ALLOW}`, `${ANY_LEVEL} ${SCOPE_GLOBAL} ${ANY_DEST} ${ANY_COLUMN} ${BLOCK}`,
                "too few parts", `${LEVEL_MAX + 1} ${SCOPE_GLOBAL} ${TRACKER} ${ANY_COLUMN} ${BLOCK}`].join("\n");
  const { rules, errors } = parseRules(text);
  eq("parse: two rules", rules.length, 2);
  eq("parse: levels kept (* and a number)", rules.map((r) => r.level), [ANY_LEVEL, LEVEL.SMART]);
  eq("parse: a site scope is stored as the site", rules[1].scope, site);
  eq("parse: an alias becomes its column", rules[1].column, RULE_TYPE_ALIASES[alias]);
  eq("parse: errors keep their line and reason", errors.map((e) => [e.line, e.reason]),
     [[5, PARSE_ERROR.ANY_ANY], [6, PARSE_ERROR.FIELDS], [7, PARSE_ERROR.LEVEL]]);
  eq("format → parse round trip", parseRules(formatRules(rules)).rules.map(ruleKeyOf).sort(), rules.map(ruleKeyOf).sort());
  const rows = [{ level: String(LEVEL.HIGH), site: PAGE, dest: TRACKER, type: COLUMN.SCRIPT, action: ALLOW },
                { level: ANY_LEVEL, site: SCOPE_GLOBAL, dest: "", type: COLUMN.SCRIPT, action: BLOCK }];
  const cleaned = cleanRules(rows);
  eq("spreadsheet rows: same checks, errors by row", [cleaned.rules.length, cleaned.errors.map((e) => [e.row, e.reason])], [1, [[1, PARSE_ERROR.DEST]]]);
  eq("spreadsheet level text becomes a number", cleaned.rules[0].level, LEVEL.HIGH);
  // editing the temporary rules: removed, changed and added rows become edits; commit makes them permanent
  const permanent = rules;
  const wanted = [{ ...rules[0], action: ALLOW }, { level: LEVEL.STRICT, scope: SCOPE_GLOBAL, dest: TRACKER_SUB, column: COLUMN.SCRIPT, action: BLOCK }];
  const edits = editsToReach(permanent, wanted);
  eq("edits reach the edited rules exactly", effectiveRules(permanent, edits).map(ruleKeyOf).sort(), wanted.map(ruleKeyOf).sort());
  eq("edits: changed + added + removed", edits.length, 3);
  const all = saveAll(permanent, edits);
  eq("commit: permanent = edited rules, no edits left", [all.permanent.length, all.edits.length], [wanted.length, 0]);
}
function ruleKeyOf(r) { return `${r.level} ${r.scope} ${r.dest} ${r.column} ${r.action}`; }

// ── 2. A small DNR matcher (the conditions this extension uses) ──────────────
function domainMatch(host, list) { return list.some((d) => host === d || host.endsWith("." + d)); }
// urlFilter subset: a leading | anchors, * is a wildcard, the rest is literal
function urlFilterTest(filter, url) {
  const anchored = filter.startsWith("|");
  const rx = (anchored ? filter.slice(1) : filter).split("*").map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*");
  return new RegExp((anchored ? "^" : "") + rx, "i").test(url);
}
function matches(rule, req) {
  const c = rule.condition;
  const url = `https://${req.host.includes(":") ? `[${req.host}]` : req.host}/x`;   // a cell's plainest request
  if (c.resourceTypes && !c.resourceTypes.includes(req.type)) return false;
  if (c.requestMethods && !c.requestMethods.includes(req.method || CELL_METHOD)) return false;
  if (c.requestDomains && !domainMatch(req.host, c.requestDomains)) return false;
  if (c.excludedRequestDomains && domainMatch(req.host, c.excludedRequestDomains)) return false;
  if (c.topDomains && !domainMatch(req.top, c.topDomains)) return false;
  if (c.excludedTopDomains && domainMatch(req.top, c.excludedTopDomains)) return false;
  if (c.initiatorDomains && !domainMatch(req.top, c.initiatorDomains)) return false;          // the page starts it
  if (c.excludedInitiatorDomains && domainMatch(req.top, c.excludedInitiatorDomains)) return false;
  if (c.domainType === "thirdParty" && registeredDomain(req.host) === registeredDomain(req.top)) return false;
  if (c.regexFilter && !new RegExp(c.regexFilter, "i").test(url)) return false;
  if (c.urlFilter && !urlFilterTest(c.urlFilter, url)) return false;
  return true;
}
function dnrOutcome(rules, req) {
  let best = null;
  for (const r of rules) {
    if (!matches(r, req)) continue;
    if (!best || r.priority > best.priority || (r.priority === best.priority && r.action.type === ALLOW)) best = r;
  }
  return best && best.action.type === BLOCK ? BLOCK : ALLOW;
}

function stateWith(level, rules, locks = {}, contentModes = DEFAULT_CONTENT_MODES) {
  return { level, prevLevel: level, startupLevel: level, siteLocks: { ...locks }, siteLocksOrder: Object.keys(locks),
           safeZone: { manualTlds: [], excludedTlds: [], tlds: [SAFE_TLD] }, matrixRules: rules, contentModes: { ...contentModes } };
}
// Content-mode sets: the defaults, every level the same (both ways), and the defaults swapped.
const LEVELS = Array.from({ length: LEVEL_MAX - LEVEL_MIN + 1 }, (_, i) => LEVEL_MIN + i);
const everyLevel = (mode) => Object.fromEntries(LEVELS.map((l) => [l, mode]));
const swapped = Object.fromEntries(LEVELS.map((l) => [l, DEFAULT_CONTENT_MODES[l] === CONTENT_MODE.ALL ? CONTENT_MODE.CODE : CONTENT_MODE.ALL]));
const MODE_SETS = Object.freeze([DEFAULT_CONTENT_MODES, everyLevel(CONTENT_MODE.CODE), everyLevel(CONTENT_MODE.ALL), swapped]);

// Scenario rules: site/global, row/cell/column, parent/subdomain, allow/block — at every level and per level,
// including the same target at a level and at * (the level rule must win at its level only).
function scenarioRules(site) {
  return [
    { level: ANY_LEVEL, scope: SCOPE_GLOBAL, dest: TRACKER, column: ANY_COLUMN, action: BLOCK },
    { level: LEVEL.SMART, scope: SCOPE_GLOBAL, dest: TRACKER, column: ANY_COLUMN, action: ALLOW },
    { level: ANY_LEVEL, scope: site, dest: TRACKER_SUB, column: COLUMN.IMAGE, action: ALLOW },
    { level: LEVEL.STRICT, scope: site, dest: TRACKER_SUB, column: COLUMN.IMAGE, action: BLOCK },
    { level: ANY_LEVEL, scope: SCOPE_GLOBAL, dest: ANY_DEST, column: COLUMN.SOCKET, action: BLOCK },
    { level: LEVEL.HIGH, scope: site, dest: CDN_HOST, column: COLUMN.SCRIPT, action: BLOCK },
    { level: LEVEL.MILD, scope: SCOPE_GLOBAL, dest: WHITELIST_HOST, column: COLUMN.FRAME, action: BLOCK },
    { level: LEVEL.HIGH, scope: site, dest: ANY_DEST, column: COLUMN.FRAME, action: ALLOW }
  ];
}

// Request types a protection blocks by TYPE alone (next version: Web Bundles, no column of their own — counted under
// Other). A cell shows one decision for all its types, so these are checked on the DNR rule itself (part 3).
const TYPE_ONLY_PROTECTED = Object.freeze([...RT_WEB_BUNDLE]);

function compare(label, state, edits, rulesInChrome) {
  for (const page of [PAGE, OTHER_PAGE, TRACKER_PAGE]) {
    const pageSite = registeredDomain(page);
    const level = effectiveLevel(state, page);
    const ctx = { index: indexRules(effectiveRules(state.matrixRules, edits), level), pageSite, level, safeTlds: state.safeZone.tlds,
                  contentMode: modeOfLevel(state, level) };
    for (const host of HOSTS) for (const col of COLUMNS) for (const type of col.types) {
      if (TYPE_ONLY_PROTECTED.includes(type)) continue;   // shares a cell with other types; its own DNR test is in part 3
      const want = dnrOutcome(rulesInChrome, { host, top: page, type });
      eq(`${label} L${state.level} page=${page}(L${level}) ${host} ${type}`, decide(ctx, host, col.key).action, want);
    }
  }
}

const OPTS = Object.freeze({ cdnRegexSupported: true });
const SITE = registeredDomain(PAGE);
const OTHER_SITE = registeredDomain(OTHER_PAGE);
for (let level = LEVEL_MIN; level <= LEVEL_MAX; level++) {
  const rules = scenarioRules(SITE);
  // no lock · this site locked at another level · the other site locked at this level
  const lockSets = [{}, { [SITE]: level === LEVEL_MAX ? LEVEL_MIN : level + 1 }, { [OTHER_SITE]: level, [SITE]: LEVEL.SMART }];
  for (const locks of lockSets) for (const modes of MODE_SETS) {
    const permanent = stateWith(level, rules, locks, modes);
    const tag = `locks=${JSON.stringify(locks)} modes=${JSON.stringify(modes)}`;
    compare(`permanent ${tag}`, permanent, [], [...buildDynamicRules(permanent, OPTS), ...buildSessionRules(permanent, [], OPTS)]);
    // temporary: clear the all-levels tracker row, block the tracker's scripts on this site at its level
    let edits = clickEdit(rules, [], { level: ANY_LEVEL, scope: SCOPE_GLOBAL, dest: TRACKER, column: ANY_COLUMN }, BLOCK);
    const pageLevel = effectiveLevel(permanent, PAGE);
    if (pageLevel !== LEVEL.OFF) edits = clickEdit(rules, edits, { level: pageLevel, scope: SITE, dest: TRACKER, column: COLUMN.SCRIPT }, BLOCK);
    compare(`temporary ${tag}`, permanent, edits, [...buildDynamicRules(permanent, OPTS), ...buildSessionRules(permanent, edits, OPTS)]);
  }
}
// Owner 2026-12-04 (1.0.10): level 1 is completely off — no rule counts there, not even a rule for every level (*)
{
  const off = stateWith(LEVEL.OFF, scenarioRules(SITE));
  const ctxOff = { index: indexRules(off.matrixRules, LEVEL.OFF), pageSite: SITE, level: LEVEL.OFF, safeTlds: [], contentMode: CONTENT_MODE.ALL };
  eq("Off: no rule is in force, not even *", ctxOff.index.size, 0);
  eq("Off: every cell allowed", HOSTS.every((h) => COLUMNS.every((c) => decide(ctxOff, h, c.key).action === ALLOW)), true);
  eq("Off: Chrome gets no blocking rule at all", buildDynamicRules(off, OPTS).filter((r) => r.action.type === "block").length, 0);
  eq("Off: no session rule either", buildSessionRules(off, [], OPTS).length, 0);
  // the 3P Matrix safety net (C21): one allowAllRequests on the page, above every other rule of this extension
  const allowAll = (st) => buildDynamicRules(st, OPTS).filter((r) => r.action.type === "allowAllRequests");
  const [aa] = allowAll(off);
  eq("Off: one allowAllRequests rule, on the page (main_frame)", allowAll(off).length === 1 && JSON.stringify(aa.condition.resourceTypes) === JSON.stringify(["main_frame"]), true);
  eq("Off: the allow-all is above every other rule", aa.priority > Math.max(...buildDynamicRules(stateWith(LEVEL.STRICT, scenarioRules(SITE)), OPTS).map((r) => r.priority),
     ...buildSessionRules(stateWith(LEVEL.STRICT, scenarioRules(SITE)), clickEdit([], [], { level: LEVEL.STRICT, scope: SITE, dest: TRACKER, column: COLUMN.SCRIPT }, BLOCK), OPTS).map((r) => r.priority)), true);
  eq("Off: global allow-all leaves out the locked sites", JSON.stringify(allowAll(stateWith(LEVEL.OFF, [], { [OTHER_SITE]: LEVEL.STRICT }))[0].condition.excludedRequestDomains), JSON.stringify([OTHER_SITE]));
  const lockedOff = allowAll(stateWith(LEVEL.STRICT, [], { [SITE]: LEVEL.OFF }));
  eq("Off: a site locked at level 1 gets its own allow-all", lockedOff.length === 1 && JSON.stringify(lockedOff[0].condition.requestDomains) === JSON.stringify([SITE]), true);
  eq("Off: no allow-all at levels 2–5", [LEVEL.MILD, LEVEL.SMART, LEVEL.HIGH, LEVEL.STRICT].every((l) => allowAll(stateWith(l, [])).length === 0), true);
  eq("Off: a rule for level 1 cannot be made", normalizeRule({ ...scenarioRules(SITE)[0], level: LEVEL.OFF }), null);
  eq("Off: a level-1 rule in a text file is refused", parseRules(`1 * ${TRACKER} * block`).errors.length > 0, true);
  let threw = false;
  try { clickEdit([], [], { level: LEVEL.OFF, scope: SITE, dest: TRACKER, column: COLUMN.SCRIPT }, BLOCK); } catch { threw = true; }
  eq("Off: a click at level 1 makes no rule", threw, true);
}
const bare = (level, mode) => ({ index: new Map(), pageSite: registeredDomain(PAGE), level, safeTlds: [], contentMode: mode });
eq("Strict has no whitelist", decide(bare(LEVEL.STRICT, CONTENT_MODE.CODE), WHITELIST_HOST, COLUMN.SCRIPT).action, BLOCK);
eq("High has no whitelist", decide(bare(LEVEL.HIGH, CONTENT_MODE.CODE), WHITELIST_HOST, COLUMN.SCRIPT).action, BLOCK);
eq("Smart keeps the whitelist", decide(bare(LEVEL.SMART, CONTENT_MODE.CODE), WHITELIST_HOST, COLUMN.SCRIPT).action, ALLOW);
eq("3P-code: the level leaves images alone", decide(bare(LEVEL.STRICT, CONTENT_MODE.CODE), TRACKER, COLUMN.IMAGE).action, ALLOW);
eq("3P-all: the level blocks images too", decide(bare(LEVEL.STRICT, CONTENT_MODE.ALL), TRACKER, COLUMN.IMAGE).action, BLOCK);
eq("3P-all at level 3: a cdn host's images are allowed", decide(bare(LEVEL.HIGH, CONTENT_MODE.ALL), CDN_HOST, COLUMN.IMAGE).action, ALLOW);

// ── 3. Protections: the request check, the odd-port regex, the level migration ─
{
  const P = PROTECTION_KEY;
  const req = (url, type = "script", top = PAGE) => requestProtection(url, type, top);
  eq("request: plain HTTP third party", req(`http://${TRACKER}/a.js`), P.HTTP_3P);
  eq("request: HTTPS third party", req(`https://${TRACKER}/a.js`), null);
  eq("request: first-party HTTP is not a 3P block", req(`http://cdn.${SITE}/a.js`), null);
  eq("request: raw IP", req(`https://${RAW_IP_HOST}/a.js`), P.SUSPICIOUS_3P);
  eq("request: odd port", req(`https://${TRACKER}:8081/a.js`), P.SUSPICIOUS_3P);
  for (const port of USUAL_PORTS) eq(`request: usual port ${port}`, req(`https://${TRACKER}:${port}/a.js`), null);
  eq("odd-port regex follows USUAL_PORTS", USUAL_PORTS.every((p) => !new RegExp(NON_STANDARD_PORT_REGEX).test(`https://h:${p}/`)), true);
  eq("request: local network name", req(`https://${LOCAL_NAME_HOST}/`, "xmlhttprequest"), P.LOCAL_NETWORK);
  eq("request: private address", req(`https://${LOCAL_IP_HOST}/`, "xmlhttprequest"), P.LOCAL_NETWORK);
  eq("request: a .wasm file is no protection of its own (1.0.9)", req(`https://${ABUSED_HOST}/m.wasm`, "xmlhttprequest"), null);
  eq("request: Web Bundle", req(`https://${TRACKER}/b.wbn`, "webbundle"), P.WEB_BUNDLES);
  const [bot] = MESSAGING_BOT_CHANNELS;
  eq("request: messaging bot", req(`https://${bot.requestDomains[0]}/bot123/sendMessage`, "xmlhttprequest"), P.EXFIL_BOTS);
  eq("request: messaging bot from its own site", req(`https://${bot.requestDomains[0]}/bot123/sendMessage`, "xmlhttprequest", `web.${bot.ownDomains[0]}`), null);
  // 1.0.8: exfiltration to abused TLDs / suspicious domains — only data SENT (method), third party only
  const sent = (url, method, type = "xmlhttprequest", top = PAGE) => requestProtection(url, type, top, method);
  eq("request: data posted to an abused TLD", sent(`https://${ABUSED_HOST}/collect`, SEND_METHOD.toUpperCase()), P.EXFIL_ABUSED_TLD);
  eq("request: beacon to an abused TLD", sent(`https://${ABUSED_HOST}/collect`, SEND_METHOD, "ping"), P.EXFIL_ABUSED_TLD);
  eq("request: GET from an abused TLD is no exfiltration", sent(`https://${ABUSED_HOST}/collect`, READ_METHOD), null);
  eq("request: data posted to a suspicious domain", sent(`https://${SUSPICIOUS_HOST}/post.php`, SEND_METHOD), P.EXFIL_SUSPICIOUS);
  eq("request: GET from a suspicious domain is no exfiltration", sent(`https://${SUSPICIOUS_HOST}/a.js`, READ_METHOD), null);
  eq("request: posting to its own site is not third party", sent(`https://${SUSPICIOUS_HOST}/post.php`, SEND_METHOD, "xmlhttprequest", SUSPICIOUS_HOST), null);
  eq("request: data posted to an ordinary third party", sent(`https://${TRACKER}/collect`, SEND_METHOD), null);
  for (const m of EXFIL_METHODS) eq(`request: method ${m} counts as sending`, sent(`https://${ABUSED_HOST}/c`, m), P.EXFIL_ABUSED_TLD);
  {
    const ids = MESSAGING_BOT_CHANNELS.map((_, i) => PROTECTION_RULE_ID.EXFIL_FIRST + i);
    const fixed = Object.entries(PROTECTION_RULE_ID).filter(([k]) => k !== "EXFIL_FIRST").map(([, v]) => v);
    eq("rule ids: unique", new Set(fixed).size === fixed.length, true);
    eq("rule ids: bot channels come after every fixed id", Math.max(...fixed) < PROTECTION_RULE_ID.EXFIL_FIRST, true);
    eq("rule ids: all below the group stride", Math.max(...ids) < PROTECTION_GROUP_STRIDE, true);
    const st = stateWith(LEVEL.MILD, [], {}, {});
    const rules = buildProtectionRules(st);
    const idOf = (local) => rules.find((r) => (r.id - local) % PROTECTION_GROUP_STRIDE === 0 && r.condition.requestMethods);
    const tld = idOf(PROTECTION_RULE_ID.EXFIL_TLD), sus = idOf(PROTECTION_RULE_ID.EXFIL_SUSPICIOUS);
    eq("DNR: abused-TLD exfiltration rule sends-only, third party", !!tld && tld.condition.domainType === "thirdParty" &&
       JSON.stringify(tld.condition.requestMethods) === JSON.stringify(EXFIL_METHODS) && tld.condition.requestDomains.includes(ABUSED_TLD), true);
    eq("DNR: suspicious-domains exfiltration rule holds the whole list", !!sus && sus.condition.requestDomains.length === SCAM_HOST_DOMAINS.length &&
       JSON.stringify(sus.condition.requestMethods) === JSON.stringify(EXFIL_METHODS), true);
    eq("DNR: whitelist exempt at Mild", !!sus && Array.isArray(sus.condition.excludedRequestDomains) && sus.condition.excludedRequestDomains.includes(WHITELIST_HOST), true);
    const strict = buildProtectionRules(stateWith(LEVEL.STRICT, [], {}, {})).find((r) => r.condition.requestMethods && r.condition.requestDomains.length === SCAM_HOST_DOMAINS.length);
    eq("DNR: no whitelist exemption at Strict", !!strict && !strict.condition.excludedRequestDomains, true);
    eq("DNR: Off has no exfiltration rule", buildProtectionRules(stateWith(LEVEL.OFF, [], {}, {})).some((r) => r.condition.requestMethods), false);
  }
  // what each level must do (absolute, not only "display = DNR")
  const bare = (level) => ({ index: new Map(), pageSite: registeredDomain(PAGE), level, safeTlds: [SAFE_TLD], contentMode: CONTENT_MODE.ALL });
  eq("Off: no protection", decide(bare(LEVEL.OFF), ABUSED_HOST, COLUMN.SCRIPT).action, ALLOW);
  eq("Off: no protection rules for Chrome", buildDynamicRules(stateWith(LEVEL.OFF, []), OPTS).filter((r) => r.priority === PRIORITY.PROTECTION_BLOCK).length, 0);
  for (const level of PROTECTION_LEVELS) {
    eq(`L${level}: abused-TLD script blocked`, decide(bare(level), ABUSED_HOST, COLUMN.SCRIPT).action, BLOCK);
    eq(`L${level}: abused-TLD WebSocket blocked`, decide(bare(level), ABUSED_HOST, COLUMN.SOCKET).action, BLOCK);
    eq(`L${level}: raw IP blocked`, decide(bare(level), RAW_IP_HOST, COLUMN.IMAGE).action, BLOCK);
  }
  // absolute (owner 2026-12-04): the whitelist exempts from the protections at Mild and Smart, never at High or Strict
  // next version (no Web Bundle column): checked on the DNR rule itself — every Web Bundle (first party too), the
  // whitelist exempt at Mild and Smart only
  for (const [level, exempt] of [[LEVEL.MILD, true], [LEVEL.SMART, true], [LEVEL.HIGH, false], [LEVEL.STRICT, false]]) {
    const wb = buildProtectionRules(stateWith(level, [], {}, {}))
      .find((r) => (r.id - PROTECTION_RULE_ID.WEB_BUNDLE) % PROTECTION_GROUP_STRIDE === 0 && (r.condition.resourceTypes || []).includes("webbundle"));
    eq(`L${level}: Web Bundle rule on every site (not third-party only)`, !!wb && !wb.condition.domainType, true);
    eq(`L${level}: whitelisted Web Bundle ${exempt ? "exempt" : "blocked"}`,
       !!wb && (wb.condition.excludedRequestDomains || []).includes(WHITELIST_HOST), exempt);
  }
  eq("columns: no Web Bundle column; Web Bundles are counted under Other", COLUMN_OF_TYPE.webbundle, COLUMN.OTHER);
  eq("rules: a Web Bundle rule is refused, never turned into an Other rule",
     RETIRED_RULE_TYPES.every((t) => cleanRule({ level: String(LEVEL.SMART), site: SITE, dest: TRACKER, type: t, action: BLOCK }).reason === PARSE_ERROR.RETIRED_TYPE), true);
  // 1.0.8: suspicious domains — scripts and frames at every protection level, whitelist rules as for the others
  for (const level of PROTECTION_LEVELS) {
    eq(`L${level}: suspicious-domain script blocked`, cellProtection(bare(level), SUSPICIOUS_HOST, COLUMN.SCRIPT), PROTECTION_KEY.SUSPICIOUS_CODE);
    eq(`L${level}: suspicious-domain frame blocked`, cellProtection(bare(level), SUSPICIOUS_HOST, COLUMN.FRAME), PROTECTION_KEY.SUSPICIOUS_CODE);
    eq(`L${level}: suspicious-domain WebSocket blocked`, cellProtection(bare(level), SUSPICIOUS_HOST, COLUMN.SOCKET), PROTECTION_KEY.SUSPICIOUS_LIVE);
    eq(`L${level}: suspicious-domain image not a protection`, cellProtection(bare(level), SUSPICIOUS_HOST, COLUMN.IMAGE), null);
    eq(`L${level}: suspicious-domain XHR not a protection`, cellProtection(bare(level), SUSPICIOUS_HOST, COLUMN.XHR), null);
    eq(`L${level}: abused-TLD XHR not a protection (no WebAssembly rule)`, cellProtection(bare(level), ABUSED_HOST, COLUMN.XHR), null);
  }
  eq("Off: suspicious-domain script not blocked", cellProtection(bare(LEVEL.OFF), SUSPICIOUS_HOST, COLUMN.SCRIPT), null);
  eq("Mild: no third-party block by the level", decide(bare(LEVEL.MILD), TRACKER, COLUMN.SCRIPT).action, ALLOW);
  // schema 1 (four levels) → 2 (five): every stored level moves up past Mild
  const [v1Smart, v1High, v1Strict] = [2, 3, 4];
  const old = { schema: 1, level: v1Smart, prevLevel: v1High, startupLevel: v1Strict, siteLocks: { [SITE]: v1High }, siteLocksOrder: [SITE],
                matrixRules: [{ level: v1Strict, scope: SCOPE_GLOBAL, dest: TRACKER, column: ANY_COLUMN, action: BLOCK },
                              { level: ANY_LEVEL, scope: SCOPE_GLOBAL, dest: CDN_HOST, column: ANY_COLUMN, action: ALLOW }],
                contentModes: { [v1Smart]: CONTENT_MODE.ALL, [v1Strict]: CONTENT_MODE.CODE } };
  const m = normalizeState(old);
  eq("migration: levels", [m.level, m.prevLevel, m.startupLevel], [STATE_V1_LEVEL_MAP[v1Smart], STATE_V1_LEVEL_MAP[v1High], STATE_V1_LEVEL_MAP[v1Strict]]);
  eq("migration: Smart/High/Strict land on the new numbers", [m.level, m.prevLevel, m.startupLevel], [LEVEL.SMART, LEVEL.HIGH, LEVEL.STRICT]);
  eq("migration: site lock", m.siteLocks[SITE], LEVEL.HIGH);
  eq("migration: rule levels (* stays)", m.matrixRules.map((r) => r.level).sort(), [LEVEL.STRICT, ANY_LEVEL].sort());
  eq("migration: content modes follow their level", [m.contentModes[LEVEL.SMART], m.contentModes[LEVEL.STRICT]], [CONTENT_MODE.ALL, CONTENT_MODE.CODE]);
  eq("no migration for the current schema", normalizeState({ ...old, schema: undefined }).level, v1Smart);
}

// ── 1P view (owner 2026-12-04, next version): first-party rules ─────────────
{
  const OWN = `static.${SITE}`;
  const at = (level, action = BLOCK) => ({ level, scope: SITE, dest: OWN, column: COLUMN.IMAGE, action });
  eq("1P rule: one level is valid", !!normalizeRule(at(LEVEL.SMART)), true);
  eq("1P rule: every level (*) is not", normalizeRule(at(ANY_LEVEL)), null);
  eq("1P rule: refused as text with its reason",
     cleanRule({ level: ANY_LEVEL, site: SITE, dest: OWN, type: COLUMN.IMAGE, action: BLOCK }).reason, PARSE_ERROR.FIRST_PARTY_LEVEL);
  eq("1P rule: a third-party rule for every level stays valid",
     !!normalizeRule({ level: ANY_LEVEL, scope: SITE, dest: TRACKER, column: COLUMN.IMAGE, action: BLOCK }), true);
  // owner 2026-12-04: CODE | ALL is generic — a first-party rule follows the level's content mode like any rule
  const modes = (mode) => ({ ...DEFAULT_CONTENT_MODES, [LEVEL.SMART]: mode });
  const stAll = stateWith(LEVEL.SMART, [at(LEVEL.SMART)], {}, modes(CONTENT_MODE.ALL));
  const stCode = stateWith(LEVEL.SMART, [at(LEVEL.SMART)], {}, modes(CONTENT_MODE.CODE));
  const ctx = { index: indexRules(stAll.matrixRules, LEVEL.SMART), pageSite: SITE, level: LEVEL.SMART, safeTlds: stAll.safeZone.tlds,
                contentMode: CONTENT_MODE.ALL };
  eq("1P: ALL — the rule decides the image cell", decide(ctx, OWN, COLUMN.IMAGE).action, BLOCK);
  eq("1P: CODE — the image column is left alone, as for third parties", decide({ ...ctx, contentMode: CONTENT_MODE.CODE }, OWN, COLUMN.IMAGE).action, ALLOW);
  eq("1P: without a rule the level never blocks a first party", decide({ ...ctx, index: new Map() }, OWN, COLUMN.SCRIPT).action, ALLOW);
  const ownRule = (st) => buildDynamicRules(st, OPTS).find((r) => (r.condition.requestDomains || []).includes(OWN));
  const dnr = ownRule(stAll);
  eq("1P: ALL — Chrome gets the image types, this site only", !!dnr && dnr.condition.resourceTypes.includes("image") &&
     JSON.stringify(dnr.condition.topDomains) === JSON.stringify([SITE]) && !dnr.condition.domainType, true);
  eq("1P: CODE — an image rule is not given to Chrome", ownRule(stCode), undefined);
  eq("1P: not given to Chrome at another level", buildDynamicRules(stateWith(LEVEL.HIGH, [at(LEVEL.SMART)]), OPTS)
     .some((r) => (r.condition.requestDomains || []).includes(OWN)), false);
}

// ── Store limits (Chrome Web Store) ──────────────────────────────────────────
{
  const STORE_DESCRIPTION_MAX = 132;              // the Web Store refuses a longer manifest "description"
  const manifest = JSON.parse(readFileSync(new URL("../manifest.json", import.meta.url), "utf8"));
  eq(`manifest description fits the Web Store (≤ ${STORE_DESCRIPTION_MAX} characters)`, manifest.description.length <= STORE_DESCRIPTION_MAX, true);
}

console.log(failed ? `test-matrix: ${failed} FAILED` : "test-matrix: ALL PASS");
process.exit(failed ? EXIT.FAILED : EXIT.OK);
