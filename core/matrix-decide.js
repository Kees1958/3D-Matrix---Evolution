// ── core/matrix-decide.js ─────────────────────────────────────────────────────
// Pure evaluator: what the rules decide for ONE cell (page site × third-party host × column), and why.
// It walks the rules in exactly the order core/rule-builder.js gives them as DNR priorities, so the colour
// the popup shows is the decision Chrome makes. tools/test-matrix.mjs checks the two against each other.
//
// Public interface:
//   levelDecision(level, safeTlds, host, column, contentMode) — what the LEVEL alone decides (the cell's tint)
//   decide(ctx, host, column) → { action, source, rule? }
//     ctx = { index (indexRules(effective rules, level)), pageSite, level (effective for the page), safeTlds,
//             contentMode — on a column the mode leaves out, your rules are skipped (core/content-mode.js) }
//     → { action, source, rule? } — rule = the matrix rule that decided (its level shows in the hover text)
//     source = SOURCE value (data/constants.js): which rule or exemption decided
//
// Order (most specific first):
//   1. matrix rules — site scope before global; inside a scope the deepest host first (host, its parents …
//      registered domain, then ANY_DEST = the column header); at each host the cell before the row
//   1b. a level-2 protection decided by host + type (core/protection-rules.js cellProtection) — blocked, in any column
//       and whatever the content mode. Above every level allow. (Web Bundles: no column since next version — their
//       protection is its own DNR rule on the request type, counted under Other.)
//   2. the level, for the columns of the content mode (3P-code: Script and Frame; 3P-all: every column):
//      Strict blocks · High: cdn host / whitelist allowed, else blocked · Smart: safer-region TLD / whitelist
//      allowed, else blocked · Off: allowed. Built-in "script only" hosts: every column but Frame; "frame only":
//      every column but Script.
//   3. a column the mode leaves out, and the page's own (first-party) hosts: allowed (DEFAULT)
//   First-party hosts (owner 2026-12-04): only this site's rules for them count (step 1, every column whatever the
//   content mode), then a protection that covers first parties; the levels never block them.
// ─────────────────────────────────────────────────────────────────────────────

import { RULE_LEVELS, SCOPE_GLOBAL, ANY_DEST, ANY_COLUMN, MATRIX_ACTION, SOURCE, COLUMN,
         ANY_LEVEL, SAFER_REGIONS_LEVELS, WHITELIST_LEVELS, CDN_EXEMPT_LEVELS, LEVEL_BLOCK_LEVELS, CDN_HOST_MARKER } from "../data/constants.js";
import { BUILTIN_BOTH, BUILTIN_SCRIPT_ONLY, BUILTIN_FRAME_ONLY } from "../data/builtin-domains.js";
import { hostChain, registeredDomain, isInDomainList } from "../util/domain.js";
import { targetKey } from "./matrix-model.js";
import { columnInForce } from "./content-mode.js";
import { cellProtection } from "./protection-rules.js";

// Built-in whitelist per column (mirrors core/rule-builder.js): "script only" hosts for every column but Frame,
// "frame only" hosts for every column but Script.
const BUILTIN_FOR_COLUMN = Object.freeze({
  [COLUMN.SCRIPT]: Object.freeze([...BUILTIN_BOTH, ...BUILTIN_SCRIPT_ONLY]),
  [COLUMN.FRAME]:  Object.freeze([...BUILTIN_BOTH, ...BUILTIN_FRAME_ONLY])
});
const BUILTIN_OTHER_COLUMNS = Object.freeze([...BUILTIN_BOTH, ...BUILTIN_SCRIPT_ONLY, ...BUILTIN_FRAME_ONLY]);

// The rules in force at ONE level, indexed by target (scope|dest|column): a rule for that level wins over the same
// target for every level (ANY_LEVEL); rules for other levels are left out. Built once per model, never mutated.
export function indexRules(rules, level) {
  const index = new Map();
  if (!RULE_LEVELS.includes(level)) return index;                 // level 1 (Off): no rule counts, not even ANY_LEVEL
  for (const r of rules) if (r.level === ANY_LEVEL) index.set(targetKey(r), r);
  for (const r of rules) if (r.level === level) index.set(targetKey(r), r);
  return index;
}

function matrixDecision(index, pageSite, host, column, contentMode) {
  const hostSite = registeredDomain(host);
  // the mode leaves this column to the level — for third parties only: first-party rules act on every column
  if (hostSite !== pageSite && !columnInForce(contentMode, column)) return null;
  const scopes = pageSite ? [pageSite, SCOPE_GLOBAL] : [SCOPE_GLOBAL];
  for (const scope of scopes) {
    for (const dest of [...hostChain(host), ANY_DEST]) {
      if (scope === SCOPE_GLOBAL && dest !== ANY_DEST && registeredDomain(dest) === pageSite) continue;   // own site: never
      if (dest === ANY_DEST && hostSite === pageSite) continue;                                           // header rules: 3P only
      for (const col of dest === ANY_DEST ? [column] : [column, ANY_COLUMN]) {
        const r = index.get(targetKey({ scope, dest, column: col }));
        if (r) return { action: r.action, source: scope === SCOPE_GLOBAL ? SOURCE.GLOBAL_RULE : SOURCE.SITE_RULE, rule: r };
      }
    }
  }
  return null;
}

export function levelDecision(level, safeTlds, host, column, contentMode) {
  if (!columnInForce(contentMode, column)) return { action: MATRIX_ACTION.ALLOW, source: SOURCE.DEFAULT };
  if (!LEVEL_BLOCK_LEVELS.includes(level)) return { action: MATRIX_ACTION.ALLOW, source: SOURCE.LEVEL };
  if (SAFER_REGIONS_LEVELS.includes(level) && isInDomainList(host, safeTlds)) return { action: MATRIX_ACTION.ALLOW, source: SOURCE.SAFER };
  if (WHITELIST_LEVELS.includes(level) && isInDomainList(host, BUILTIN_FOR_COLUMN[column] || BUILTIN_OTHER_COLUMNS)) return { action: MATRIX_ACTION.ALLOW, source: SOURCE.WHITELIST };
  if (CDN_EXEMPT_LEVELS.includes(level) && host.includes(CDN_HOST_MARKER)) return { action: MATRIX_ACTION.ALLOW, source: SOURCE.CDN };
  return { action: MATRIX_ACTION.BLOCK, source: SOURCE.LEVEL };
}

const FIRST_PARTY = Object.freeze({ action: MATRIX_ACTION.ALLOW, source: SOURCE.DEFAULT });

export function decide(ctx, host, column) {
  const m = matrixDecision(ctx.index, ctx.pageSite, host, column, ctx.contentMode);
  if (m) return m;
  const protection = cellProtection(ctx, host, column);                         // above every level allow, any mode
  if (protection) return { action: MATRIX_ACTION.BLOCK, source: SOURCE.PROTECTION, protection };
  if (registeredDomain(host) === ctx.pageSite) return FIRST_PARTY;              // the levels only touch third parties
  return levelDecision(ctx.level, ctx.safeTlds, host, column, ctx.contentMode);
}
