// ── core/policy.js ────────────────────────────────────────────────────────────
// Pure policy: which level applies where, site locks, and the level rule groups. No Chrome API calls.
//
// Public interface:
//   lockedLevelOf(state, host)   — lock level of the host's site, or null
//   effectiveLevel(state, host)  — lock level, else the global level
//   isLocked(state, site) · toggleLock(state, site)   — popup lock button (3P Matrix behaviour: pin the
//                                  CURRENT level to the site and restore the previous global level)
//   setLevel(state, level)       — slider move (remembers the previous level)
//   levelGroups(state)           — [{ index, level, sites, kind }]: group 0 = global (every locked site
//                                  excluded), group L = sites locked at L (only those). One group per level, so
//                                  the rule count does not grow with the number of locks.
//   isInSaferRegions(state, host)
// ─────────────────────────────────────────────────────────────────────────────

import { LEVEL_MIN, LEVEL_MAX, SITE_LOCKS_CAP } from "../data/constants.js";
import { registeredDomain, isInDomainList } from "../util/domain.js";

export const GROUP_KIND = Object.freeze({ GLOBAL: "global", LOCKED: "locked" });

export function isLocked(state, site) { return Object.prototype.hasOwnProperty.call(state.siteLocks, site); }

export function lockedLevelOf(state, host) {
  if (!host) return null;
  const site = registeredDomain(host);
  return isLocked(state, site) ? state.siteLocks[site] : null;
}

export function effectiveLevel(state, host) {
  const locked = lockedLevelOf(state, host);
  return locked === null ? state.level : locked;
}

function unlockSite(state, site) {
  delete state.siteLocks[site];
  state.siteLocksOrder = state.siteLocksOrder.filter((s) => s !== site);
}

function lockSite(state, site, level) {
  if (!isLocked(state, site)) {
    if (state.siteLocksOrder.length >= SITE_LOCKS_CAP) delete state.siteLocks[state.siteLocksOrder.shift()];   // FIFO
    state.siteLocksOrder.push(site);
  }
  state.siteLocks[site] = level;
}

export function toggleLock(state, site) {
  if (isLocked(state, site)) { unlockSite(state, site); return; }
  lockSite(state, site, state.level);
  state.level = state.prevLevel;
}

export function setLevel(state, level) {
  if (level === state.level) return;
  state.prevLevel = state.level;
  state.level = level;
}

export function levelGroups(state) {
  const locked = state.siteLocksOrder.slice();
  const groups = [{ index: 0, level: state.level, kind: GROUP_KIND.GLOBAL, sites: locked }];
  for (let lvl = LEVEL_MIN; lvl <= LEVEL_MAX; lvl++) {
    const sites = locked.filter((s) => state.siteLocks[s] === lvl);
    if (sites.length) groups.push({ index: lvl, level: lvl, kind: GROUP_KIND.LOCKED, sites });
  }
  return groups;
}

export function isInSaferRegions(state, host) {
  return !!host && isInDomainList(registeredDomain(host), state.safeZone.tlds);
}
