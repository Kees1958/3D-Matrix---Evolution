// ── core/matrix-model.js ──────────────────────────────────────────────────────
// Pure matrix-rule model: validation, keys, the temporary/permanent overlay and the click semantics.
// No Chrome API calls.
//
// Rule  = { level, scope, dest, column, action }            (data/constants.js "Matrix rules")
// Edit  = { level, scope, dest, column, action | null }     a TEMPORARY change; action null = "cleared for now"
//          (hides a permanent rule until the edits are saved or reverted)
//
// Public interface:
//   ruleKey(r)                         — "level|scope|dest|column" (identity of a rule)
//   isFirstPartyRule(r)                — a rule for a host of its own site (needs one level, never ANY_LEVEL)
//   targetKey(r)                       — "scope|dest|column" (the cell a rule is about, any level)
//   normalizeRule(r) / normalizeRules(list)   — validated copies (bad entries dropped, capped)
//   normalizeEdits(list)               — same for edits (action may be null)
//   effectiveRules(permanent, edits)   — the rules in force: permanent overlaid with the edits
//   clickEdit(permanent, edits, cell, action) — NEW edits after a half-cell click:
//        same action as the cell's own rule → clear it; otherwise set it. An edit that brings the cell back
//        to its permanent value is dropped (no empty "changes" in the padlock count).
//   tempCount(edits, scope)            — number of temporary changes in one scope
//   saveScope(permanent, edits, scope) — { permanent, edits }: that scope's edits written into permanent
//   revertScope(edits, scope)          — edits without that scope's
//   ruleOf(rules, level, scope, dest, column) — the action of the exact rule, or null
//   editsToReach(permanent, wanted)    — the temporary edits that make the effective rules equal `wanted`
//                                        (My rules page: the edited temporary text becomes edits again)
//   saveAll(permanent, edits)          — { permanent, edits: [] }: every temporary change made permanent
// ─────────────────────────────────────────────────────────────────────────────

import { SCOPE_GLOBAL, ANY_DEST, ANY_COLUMN, ANY_LEVEL, COLUMN_KEYS, MATRIX_ACTION, MATRIX_RULES_MAX,
         RULE_LEVELS } from "../data/constants.js";
import { isValidHost, registeredDomain } from "../util/domain.js";

const ACTIONS = new Set(Object.values(MATRIX_ACTION));
const COLUMNS_OK = new Set([...COLUMN_KEYS, ANY_COLUMN]);
const KEY_SEP = "|";

export function targetKey(r) { return [r.scope, r.dest, r.column].join(KEY_SEP); }
export function ruleKey(r) { return [r.level, targetKey(r)].join(KEY_SEP); }
export function isRuleLevel(v) { return v === ANY_LEVEL || RULE_LEVELS.includes(v); }   // never level 1 (Off)
// A first-party rule (owner 2026-12-04): for one host of the rule's OWN site. Only ever this site, one host and one level
// (data/constants.js "Matrix view"); a global rule never touches a site's own hosts, so it is never first party.
export function isFirstPartyRule(r) {
  return !!r && r.scope !== SCOPE_GLOBAL && r.dest !== ANY_DEST && registeredDomain(r.dest) === r.scope;
}

function validTarget(r) {
  if (!r || typeof r !== "object") return false;
  const scopeOk = r.scope === SCOPE_GLOBAL || isValidHost(r.scope);
  const destOk = r.dest === ANY_DEST || isValidHost(r.dest);
  const columnOk = COLUMNS_OK.has(r.column);
  return isRuleLevel(r.level) && scopeOk && destOk && columnOk && !(r.dest === ANY_DEST && r.column === ANY_COLUMN)
    && !(isFirstPartyRule(r) && r.level === ANY_LEVEL);                     // first party: one level only
}

export function normalizeRule(r) {
  return validTarget(r) && ACTIONS.has(r.action) ? { level: r.level, scope: r.scope, dest: r.dest, column: r.column, action: r.action } : null;
}

function dedupe(list, normalize) {
  const byKey = new Map();
  for (const raw of Array.isArray(list) ? list : []) {
    const r = normalize(raw);
    if (!r) continue;
    byKey.delete(ruleKey(r));                     // the later entry wins
    byKey.set(ruleKey(r), r);
    if (byKey.size > MATRIX_RULES_MAX) byKey.delete(byKey.keys().next().value);   // guard: oldest dropped
  }
  return [...byKey.values()];
}

export function normalizeRules(list) { return dedupe(list, normalizeRule); }

function normalizeEdit(e) {
  if (!validTarget(e)) return null;
  if (e.action !== null && !ACTIONS.has(e.action)) return null;
  return { level: e.level, scope: e.scope, dest: e.dest, column: e.column, action: e.action };
}
export function normalizeEdits(list) { return dedupe(list, normalizeEdit); }

export function effectiveRules(permanent, edits) {
  const byKey = new Map(permanent.map((r) => [ruleKey(r), r]));
  for (const e of edits) {
    if (e.action === null) byKey.delete(ruleKey(e));
    else byKey.set(ruleKey(e), e);
  }
  return [...byKey.values()].slice(0, MATRIX_RULES_MAX);
}

export function ruleOf(rules, level, scope, dest, column) {
  const key = ruleKey({ level, scope, dest, column });
  const r = rules.find((x) => ruleKey(x) === key);
  return r ? r.action : null;
}

export function clickEdit(permanent, edits, cell, action) {
  const target = normalizeEdit({ ...cell, action });
  if (!target || action === null) throw new Error("not a matrix cell");
  const key = ruleKey(target);
  const current = ruleOf(effectiveRules(permanent, edits), cell.level, cell.scope, cell.dest, cell.column);
  const next = current === action ? null : action;                 // same half again → clear
  const permanentAction = ruleOf(permanent, cell.level, cell.scope, cell.dest, cell.column);
  const rest = edits.filter((e) => ruleKey(e) !== key);
  return next === permanentAction ? rest : [...rest, { ...target, action: next }];
}

export function tempCount(edits, scope) { return edits.filter((e) => e.scope === scope).length; }

export function saveScope(permanent, edits, scope) {
  const mine = edits.filter((e) => e.scope === scope);
  return { permanent: normalizeRules(effectiveRules(permanent, mine)), edits: edits.filter((e) => e.scope !== scope) };
}

export function revertScope(edits, scope) { return edits.filter((e) => e.scope !== scope); }

export function editsToReach(permanent, wanted) {
  const want = new Map(normalizeRules(wanted).map((r) => [ruleKey(r), r]));
  const edits = [];
  for (const r of permanent) if (!want.has(ruleKey(r))) edits.push({ ...r, action: null });            // removed
  for (const [key, r] of want) {
    const p = permanent.find((x) => ruleKey(x) === key);
    if (!p || p.action !== r.action) edits.push(r);                                                     // added / changed
  }
  return normalizeEdits(edits);
}

export function saveAll(permanent, edits) { return { permanent: normalizeRules(effectiveRules(permanent, edits)), edits: [] }; }
