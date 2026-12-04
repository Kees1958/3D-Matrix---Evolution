// ── core/view-model.js ────────────────────────────────────────────────────────
// Pure popup model: everything the popup shows, computed from state, temporary edits and the recorder's
// snapshot of the tab. The popup holds no logic of its own; it renders this and sends clicks back.
//
// Public interface:
//   popupModel({ state, edits, tabUrl, recorded, view }) → model (see buildMatrix for the matrix part)
//     view = MATRIX_VIEW (data/constants.js): the popup's 1P | 3P switch, default DEFAULT_MATRIX_VIEW (3P)
//
// Matrix part:
//   rows    3P view: one row per third-party REGISTERED DOMAIN (sorted), each with its subdomains as children;
//           1P view: one row, the page's own registered domain, with its subdomains as children
//           (folded by default in the popup). A domain row counts its subdomains' requests too.
//   cell    { count, action, source, level, ruleLevel, temp, own, ownTemp, ownLevel }
//           action/source = what really happens and who decided (SOURCE) · level = the level's own verdict
//           (allow / block / null = no say) · temp = the deciding rule is temporary
//           own = the action of the rule set on this very cell in each scope (what a click would change)
//   inForce { [column]: bool } — whether the level and your rules act on that column in the page level's content
//           mode (3P-code | 3P-all)
//   rowRule / columnRules — the same "own" pair for the domain-name and column-header click targets
//   row.blockedElsewhere — some of this host's requests (a domain row: or its subdomains') were blocked by ANOTHER
//           extension: they failed "blocked by client" in a column where 3D Matrix itself allows them
//   tempCount { site, global } — temporary changes per scope (padlock count)
//   clickLevel { site, global } — the Level a click writes: the page's level for the site, ANY_LEVEL for Everywhere
//   (cells show the rules as they count at the page's current level: a rule for that level, else an all-levels rule)
// ─────────────────────────────────────────────────────────────────────────────

import { RULE_LEVELS, LEVEL_INFO, COLUMN_KEYS, LEVEL_BLOCK_LEVELS, MATRIX_ACTION, ANY_DEST, ANY_COLUMN, ANY_LEVEL, SCOPE_GLOBAL,
         SAFER_REGIONS_LEVELS, RULE_STATUS, MATRIX_VIEW, DEFAULT_MATRIX_VIEW } from "../data/constants.js";
import { parseHttpUrl, registeredDomain } from "../util/domain.js";
import { effectiveLevel, lockedLevelOf, isInSaferRegions } from "./policy.js";
import { effectiveRules, ruleKey, targetKey, tempCount, isFirstPartyRule } from "./matrix-model.js";
import { formatRules } from "./rule-text.js";
import { decide, indexRules, levelDecision } from "./matrix-decide.js";
import { columnInForce, modeOfLevel } from "./content-mode.js";
import { cellProtection, protectionsOn } from "./protection-rules.js";

// The rules set on this very target in each scope, as they count at the page's level (a level rule or an
// all-levels rule): their action, whether temporary, and their level (hover text).
function ownPair(index, editKeys, site, dest, column) {
  const s = index.get(targetKey({ scope: site, dest, column }));
  const g = index.get(targetKey({ scope: SCOPE_GLOBAL, dest, column }));
  const temp = (r) => !!r && editKeys.has(ruleKey(r));
  return { own: { site: s ? s.action : null, global: g ? g.action : null },
           ownTemp: { site: temp(s), global: temp(g) },
           ownLevel: { site: s ? s.level : null, global: g ? g.level : null } };
}

// The level's own verdict for a cell (background tint): allow / block, or null where the level has no say
// (a column the content mode leaves out, and level Off). A protection of the level blocks in any column.
function levelVerdict(ctx, host, column) {
  if (cellProtection(ctx, host, column)) return MATRIX_ACTION.BLOCK;
  if (registeredDomain(host) === ctx.pageSite) return null;                    // first party: the levels never decide
  if (!columnInForce(ctx.contentMode, column) || !LEVEL_BLOCK_LEVELS.includes(ctx.level)) return null;
  return levelDecision(ctx.level, ctx.safeTlds, host, column, ctx.contentMode).action;
}

function cellOf(ctx, editIndex, host, column, count) {
  const d = decide(ctx, host, column);
  return { count, action: d.action, source: d.source, protection: d.protection || null, level: levelVerdict(ctx, host, column),
           ruleLevel: d.rule ? d.rule.level : null,
           temp: !!d.rule && editIndex.has(ruleKey(d.rule)),
           ...ownPair(ctx.index, editIndex, ctx.pageSite, host, column) };
}

function rowOf(ctx, editIndex, host, rec, isDomain, children) {
  const cells = {};
  for (const c of COLUMN_KEYS) cells[c] = cellOf(ctx, editIndex, host, c, rec.counts[c] || 0);
  // blocked by client and allowed by 3D Matrix = another extension; a request matching one of our protection patterns
  // (rec.ours, core/recorder.js) counts as ours while the protections are on at this level
  const otherBlocks = (c) => (rec.blocked[c] || 0) + (protectionsOn(ctx.level) ? 0 : (rec.ours[c] || 0));
  const blockedElsewhere = COLUMN_KEYS.some((c) => otherBlocks(c) > 0 && cells[c].action === MATRIX_ACTION.ALLOW)
    || children.some((ch) => ch.blockedElsewhere);
  return { host, isDomain, children, cells, blockedElsewhere, rowRule: ownPair(ctx.index, editIndex, ctx.pageSite, host, ANY_COLUMN) };
}

// view = MATRIX_VIEW: THIRD lists the third parties (one row per registered domain, subdomains as children); FIRST lists
// the page's own site only (its registered domain and subdomains — owner 2026-12-04). In FIRST: no column-header rules
// (a rule for "every first party" is not possible), every column in force (first-party rules ignore the content mode).
function buildMatrix(ctx, edits, recorded, view) {
  const first = view === MATRIX_VIEW.FIRST;
  const editIndex = new Set(edits.map(ruleKey));
  const byDomain = new Map();                                  // registered domain → Map<host, { counts, blocked }>
  for (const { host, counts, blocked, ours } of recorded.hosts) {
    const domain = registeredDomain(host);
    if (!domain || (domain === ctx.pageSite) !== first) continue;   // the other view's hosts: not shown
    if (!byDomain.has(domain)) byDomain.set(domain, new Map());
    byDomain.get(domain).set(host, { counts, blocked: blocked || {}, ours: ours || {} });
  }
  const rows = [...byDomain.keys()].sort().map((domain) => {
    const hosts = byDomain.get(domain);
    const total = {};
    for (const { counts } of hosts.values()) for (const [c, n] of Object.entries(counts)) total[c] = (total[c] || 0) + n;
    const children = [...hosts.keys()].filter((h) => h !== domain).sort()
      .map((h) => rowOf(ctx, editIndex, h, hosts.get(h), false, []));
    const own = hosts.get(domain) || { blocked: {}, ours: {} };   // the domain's OWN requests (children report theirs)
    return rowOf(ctx, editIndex, domain, { counts: total, blocked: own.blocked, ours: own.ours }, true, children);
  });
  const columnRules = first ? null : Object.fromEntries(COLUMN_KEYS.map((c) => [c, ownPair(ctx.index, editIndex, ctx.pageSite, ANY_DEST, c)]));
  const rulesOn = RULE_LEVELS.includes(ctx.level);                 // level 1 (Off): no clicks, no rules
  const inForce = Object.fromEntries(COLUMN_KEYS.map((c) => [c, rulesOn && (first || columnInForce(ctx.contentMode, c))]));
  return { view, rows, columnRules, inForce, rulesOn, tempCount: { site: tempCount(edits, ctx.pageSite), global: tempCount(edits, SCOPE_GLOBAL) },
           clickLevel: { site: rulesOn ? ctx.level : null, global: first ? null : ANY_LEVEL } };   // the Level a click writes, per scope
}

function ruleLevels(r) { return r.level === ANY_LEVEL ? RULE_LEVELS : [r.level]; }   // never level 1 (Off)

// Rules spreadsheet: every rule in force (editable rows) with its status against the saved rules, plus the saved
// rules a temporary change removed (shown, not editable, until Commit or Revert).
export function rulesModel({ state, edits, errors = [] }) {
  const saved = new Map(state.matrixRules.map((r) => [ruleKey(r), r]));
  const rows = effectiveRules(state.matrixRules, edits).map((r) => {
    const s = saved.get(ruleKey(r));
    return { ...r, status: s && s.action === r.action ? RULE_STATUS.SAVED : RULE_STATUS.TEMP,
             inForce: isFirstPartyRule(r) || ruleLevels(r).some((l) => columnInForce(modeOfLevel(state, l), r.column)) };
  });
  const inForce = new Set(rows.map(ruleKey));
  const removed = state.matrixRules.filter((r) => !inForce.has(ruleKey(r))).map((r) => ({ ...r, status: RULE_STATUS.DELETED }));
  return { theme: state.theme, level: state.level, contentModes: { ...state.contentModes }, rows, removed, tempCount: edits.length,
           permanentText: formatRules(state.matrixRules), errors };
}

export function popupModel({ state, edits, tabUrl, recorded, view = DEFAULT_MATRIX_VIEW }) {
  if (!Object.values(MATRIX_VIEW).includes(view)) view = DEFAULT_MATRIX_VIEW;          // guard: unknown view value
  const p = parseHttpUrl(tabUrl || "");
  const host = p ? p.host : "";
  const site = host ? registeredDomain(host) : "";
  const level = effectiveLevel(state, host);
  const model = {
    levelInfo: LEVEL_INFO, level, globalLevel: state.level, startupLevel: state.startupLevel, theme: state.theme,
    contentMode: modeOfLevel(state, level),               // of the page's level (the popup switch changes it)
    contentModes: Object.fromEntries(LEVEL_INFO.map((i) => [i.level, modeOfLevel(state, i.level)])),   // slider hover text
    lockedLevel: lockedLevelOf(state, host), host, site, scorable: !!p,
    safeZone: { tlds: state.safeZone.tlds.slice() },
    saferRelevant: SAFER_REGIONS_LEVELS.includes(level), inSafeZone: isInSaferRegions(state, host),
    matrix: null
  };
  if (p) {
    const ctx = { index: indexRules(effectiveRules(state.matrixRules, edits), level), pageSite: site, level,
                  safeTlds: state.safeZone.tlds, contentMode: modeOfLevel(state, level) };
    model.matrix = buildMatrix(ctx, edits, recorded, view);
  }
  return model;
}
