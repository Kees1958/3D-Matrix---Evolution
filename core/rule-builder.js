// ── core/rule-builder.js ──────────────────────────────────────────────────────
// Pure DNR rule construction: state in, rule arrays out. No Chrome API calls.
//
// Public interface:
//   buildDynamicRules(state, opts)        — level rules + protection rules (core/protection-rules.js) + PERMANENT
//                                            matrix rules (chrome dynamic rules)
//   buildSessionRules(state, edits, opts) — [] when there is no temporary change; otherwise a reset allow at
//                                            TEMP_BAND_BASE plus the level and protection rules and the EFFECTIVE matrix rules
//                                            (permanent ⊕ temporary), all shifted by TEMP_BAND_BASE — so the
//                                            session set alone decides while temporary changes exist, and the
//                                            browser drops it (and them) on restart.
//   matrixPriority(rule)                  — the rule's priority inside the matrix band (also used by tests)
//   collectRegexes(rules)
//   opts.cdnRegexSupported — use CDN_HOST_REGEX, else the looser CDN_URL_FILTER_FALLBACK
//
// Level rules (per group, core/policy.js levelGroups): the 3P types of the GROUP LEVEL's content mode (3P-code:
//   scripts + frames, 3P-all: every type; core/content-mode.js). Built-in "script only" hosts: everything but frames; "frame only":
//   everything but scripts (in 3P-code that is just scripts / just frames).
//   global group: excludedTopDomains = every locked site · locked group: topDomains = its sites
//   (topDomains = the TAB's top page, so frames inside a locked page follow the lock too).
// Matrix rules: one DNR rule each.
//   dest host     → requestDomains [dest] (its subdomains inherit, deeper rules win by priority)
//   dest ANY_DEST → domainType thirdParty (column header: every third party)
//   site scope    → topDomains [site]
//   global scope  → excludedTopDomains [the dest's own site] — a global rule never touches a site's own
//                   (first-party) content; 3D Matrix Evolution only decides third parties
//   level 2–5     → only on the pages that have that level now (pagesAtLevels); ANY_LEVEL: every page at levels 2–5
//                   (RULE_LEVELS — level 1 is Off: no matrix rule, and one allowAllRequests per level-1 group,
//                   allowAllRules() below, ported from 3P Matrix)
//   first party   → (owner 2026-12-04) a site rule for one of the site's own hosts: requestDomains [dest] + topDomains
//                   [site], every column's types whatever the content mode; always one level (never ANY_LEVEL)
//   resourceTypes → the column's types as the page level's content mode allows. A rule that counts at several
//                   levels (ANY_LEVEL) becomes one DNR rule per mode, each for the pages at the levels with that
//                   mode; a rule on a column the mode leaves out is not given to Chrome for those pages
// ─────────────────────────────────────────────────────────────────────────────

import { LEVEL, RULE_LEVELS, PRIORITY, MATRIX_ACTION, LEVEL_GROUP_STRIDE, LEVEL_RULE_ID as ID, MATRIX_RULE_ID_BASE, MATRIX_RULES_MAX,
         TEMP_RESET_RULE_ID, ALL_SUBRESOURCE_TYPES, COLUMN, ANY_DEST, ANY_COLUMN, CONTENT_MODE,
         SCOPE_GLOBAL, ANY_LEVEL, SAFER_REGIONS_LEVELS, WHITELIST_LEVELS, CDN_EXEMPT_LEVELS, LEVEL_BLOCK_LEVELS,
         CDN_HOST_REGEX, CDN_URL_FILTER_FALLBACK } from "../data/constants.js";
import { levelGroups, GROUP_KIND, effectiveLevel } from "./policy.js";
import { effectiveRules, isFirstPartyRule } from "./matrix-model.js";
import { BUILTIN_BOTH, BUILTIN_SCRIPT_ONLY, BUILTIN_FRAME_ONLY } from "../data/builtin-domains.js";
import { registeredDomain, hostDepth } from "../util/domain.js";
import { ruleResourceTypes, typesWithout, modeOfLevel } from "./content-mode.js";
import { buildProtectionRules } from "./protection-rules.js";

const BLOCK = Object.freeze({ type: "block" });
const ALLOW = Object.freeze({ type: "allow" });
const ALLOW_ALL_REQUESTS = Object.freeze({ type: "allowAllRequests" });
const ALLOW_ALL_TYPES = Object.freeze(["main_frame"]);   // as 3P Matrix: the page itself; Chrome covers its frame tree
const THIRD_PARTY = Object.freeze({ domainType: "thirdParty" });

// ── Level rules ──────────────────────────────────────────────────────────────
function groupScope(group) {
  if (group.kind === GROUP_KIND.LOCKED) return { topDomains: [...group.sites] };
  return group.sites.length ? { excludedTopDomains: [...group.sites] } : {};
}

function levelRule(group, localId, priority, action, condition) {
  return { id: LEVEL_GROUP_STRIDE * group.index + localId, priority, action,
           condition: { ...groupScope(group), ...THIRD_PARTY, ...condition } };
}

function levelRulesOf(group, safeTlds, mode, opts) {
  const L = group.level;
  const rules = [];
  if (!LEVEL_BLOCK_LEVELS.includes(L)) return rules;                      // level 1: nothing
  const types = ruleResourceTypes(mode, ANY_COLUMN);                      // what the level blocks in this mode
  rules.push(levelRule(group, ID.BLOCK, PRIORITY.LEVEL_BLOCK, BLOCK, { resourceTypes: [...types] }));
  if (SAFER_REGIONS_LEVELS.includes(L) && safeTlds.length) {
    rules.push(levelRule(group, ID.SAFER_ALLOW, PRIORITY.SAFER_ALLOW, ALLOW, { requestDomains: [...safeTlds], resourceTypes: [...types] }));
  }
  if (CDN_EXEMPT_LEVELS.includes(L)) {
    const match = opts.cdnRegexSupported ? { regexFilter: CDN_HOST_REGEX, isUrlFilterCaseSensitive: false } : { urlFilter: CDN_URL_FILTER_FALLBACK };
    rules.push(levelRule(group, ID.CDN_ALLOW, PRIORITY.CDN_ALLOW, ALLOW, { ...match, resourceTypes: [...types] }));
  }
  if (WHITELIST_LEVELS.includes(L)) {
    if (BUILTIN_BOTH.length)        rules.push(levelRule(group, ID.BUILTIN_BOTH,   PRIORITY.BUILTIN_ALLOW, ALLOW, { requestDomains: [...BUILTIN_BOTH],        resourceTypes: [...types] }));
    if (BUILTIN_SCRIPT_ONLY.length) rules.push(levelRule(group, ID.BUILTIN_SCRIPT, PRIORITY.BUILTIN_ALLOW, ALLOW, { requestDomains: [...BUILTIN_SCRIPT_ONLY], resourceTypes: typesWithout(mode, COLUMN.FRAME) }));
    if (BUILTIN_FRAME_ONLY.length)  rules.push(levelRule(group, ID.BUILTIN_FRAME,  PRIORITY.BUILTIN_ALLOW, ALLOW, { requestDomains: [...BUILTIN_FRAME_ONLY],  resourceTypes: typesWithout(mode, COLUMN.SCRIPT) }));
  }
  return rules;
}

function buildLevelRules(state, opts) {
  const safeTlds = state.safeZone.tlds;
  return levelGroups(state).flatMap((g) => [...allowAllRules(g), ...levelRulesOf(g, safeTlds, modeOfLevel(state, g.level), opts)]);
}

// ── Level 1 (Off): allowAllRequests (owner 2026-12-04, 1.0.10) ───────────────
// Ported from 3P Matrix 4.4.5 core/rule-builder.js allowAllRules() (C21: reuse the proven solution). Scoped by the
// page's OWN domain (requestDomains + main_frame): Chrome then allows every request of that page's frame tree, nested
// frames included, above every other rule of this extension — a safety net: the builders give level-1 pages no rule
// at all, so normally there is nothing left for it to beat. Global group at level 1: every page except the locked
// sites (each lock group has its own rule, or none). A lock group at level 1: its own sites.
// Note: an allow only overrides THIS extension's rules; another extension's block still wins (Chrome's matching).
function allowAllRules(group) {
  if (group.level !== LEVEL.OFF) return [];
  const pages = group.kind === GROUP_KIND.LOCKED ? { requestDomains: [...group.sites] }
              : group.sites.length ? { excludedRequestDomains: [...group.sites] } : {};
  return [{ id: LEVEL_GROUP_STRIDE * group.index + ID.ALLOW_ALL, priority: PRIORITY.ALLOW_ALL_REQUESTS,
            action: ALLOW_ALL_REQUESTS, condition: { resourceTypes: [...ALLOW_ALL_TYPES], ...pages } }];
}

// ── Matrix rules ─────────────────────────────────────────────────────────────
export function matrixPriority(r) {
  const depth = r.dest === ANY_DEST ? 0 : hostDepth(r.dest);
  return PRIORITY.MATRIX_BASE
    + (r.scope === SCOPE_GLOBAL ? 0 : PRIORITY.MATRIX_SITE_SCOPE_STEP)
    + depth * PRIORITY.MATRIX_DEPTH_STEP
    + (r.column === ANY_COLUMN ? 0 : PRIORITY.MATRIX_COLUMN_BONUS)
    + (r.level === ANY_LEVEL ? 0 : PRIORITY.MATRIX_LEVEL_BONUS);
}


// Where a rule may act when it counts at `levels`: the pages whose effective level is one of them. Returns the
// extra page condition, or null when no page has such a level right now (the rule is then left out until one does).
//   site scope   — that site's lock level, else the global level, must be in `levels`
//   global scope — global level in `levels`: every page except sites locked at a level outside them;
//                  otherwise: only the sites locked at a level in them (if any)
function pagesAtLevels(scope, levels, state) {
  if (scope !== SCOPE_GLOBAL) return levels.includes(effectiveLevel(state, scope)) ? {} : null;
  if (levels.includes(state.level)) {
    const lockedElsewhere = state.siteLocksOrder.filter((site) => !levels.includes(state.siteLocks[site]));
    return lockedElsewhere.length ? { excludedTopDomains: lockedElsewhere } : {};
  }
  const lockedAt = state.siteLocksOrder.filter((site) => levels.includes(state.siteLocks[site]));
  return lockedAt.length ? { topDomains: lockedAt } : null;
}

// One entry per content mode among the rule's levels: { types, pages } — or none where the mode leaves the
// rule's column out or no page is at those levels.
function placementsOf(r, state) {
  const levels = (r.level === ANY_LEVEL ? RULE_LEVELS : [r.level]).filter((l) => RULE_LEVELS.includes(l));   // never level 1
  // A first-party rule acts on every column whatever the content mode (owner 2026-12-04): CONTENT_MODE.ALL for it
  const modeOf = (l) => (isFirstPartyRule(r) ? CONTENT_MODE.ALL : modeOfLevel(state, l));
  const out = [];
  for (const mode of Object.values(CONTENT_MODE)) {
    const atMode = levels.filter((l) => modeOf(l) === mode);
    const types = atMode.length ? ruleResourceTypes(mode, r.column) : null;
    const pages = types ? pagesAtLevels(r.scope, atMode, state) : null;
    if (pages) out.push({ types, pages });
  }
  return out;
}

function matrixCondition(r, pages, types) {
  const c = { resourceTypes: types };
  if (r.dest === ANY_DEST) Object.assign(c, THIRD_PARTY);
  else c.requestDomains = [r.dest];
  if (r.scope !== SCOPE_GLOBAL) c.topDomains = [r.scope];
  else if (pages.topDomains) c.topDomains = [...pages.topDomains];
  const excluded = [...(pages.excludedTopDomains || [])];
  if (r.scope === SCOPE_GLOBAL && r.dest !== ANY_DEST) excluded.push(registeredDomain(r.dest));
  if (excluded.length) c.excludedTopDomains = [...new Set(excluded)];
  return c;
}

function buildMatrixRules(rules, state) {
  const out = [];
  for (const r of rules) {
    if (out.length >= MATRIX_RULES_MAX) break;                       // guard
    for (const { types, pages } of placementsOf(r, state)) {
      if (out.length >= MATRIX_RULES_MAX) break;                     // guard
      out.push({ id: MATRIX_RULE_ID_BASE + out.length, priority: matrixPriority(r),
                 action: r.action === MATRIX_ACTION.ALLOW ? ALLOW : BLOCK, condition: matrixCondition(r, pages, types) });
    }
  }
  return out;
}

// ── Public builders ──────────────────────────────────────────────────────────
export function buildDynamicRules(state, opts = {}) {
  return [...buildLevelRules(state, opts), ...buildProtectionRules(state), ...buildMatrixRules(state.matrixRules, state)];
}

export function buildSessionRules(state, edits, opts = {}) {
  if (!edits.length) return [];
  const shift = (r) => ({ ...r, priority: PRIORITY.TEMP_BAND_BASE + r.priority });
  const reset = { id: TEMP_RESET_RULE_ID, priority: PRIORITY.TEMP_BAND_BASE + PRIORITY.TEMP_RESET_ALLOW, action: ALLOW,
                  condition: { resourceTypes: [...ALL_SUBRESOURCE_TYPES] } };
  return [reset, ...buildLevelRules(state, opts).map(shift), ...buildProtectionRules(state).map(shift),
          ...buildMatrixRules(effectiveRules(state.matrixRules, edits), state).map(shift)];
}

export function collectRegexes(rules) {
  return [...new Set(rules.map((r) => r.condition.regexFilter).filter(Boolean))];
}
