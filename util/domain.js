// ── util/domain.js ────────────────────────────────────────────────────────────
// Pure host-name helpers — the ONE registered-domain function of the extension (Public Suffix List).
//
// Public interface:
//   parseHttpUrl(url)          — { url, host } for http(s), else null
//   hostOfUrl(url)             — lower-case host of any URL, "" when none
//   isIpHost(host)             — IPv4 dotted quad or IPv6
//   registeredDomain(host)     — "www.bbc.co.uk" → "bbc.co.uk" (the host itself when unknown or an IP)
//   isValidHost(host)          — DNS host name check (lower case)
//   isInDomainList(host, list) — host equals, or is a subdomain of, an entry
//   hostDepth(host)            — 1 for a registered domain, +1 per label below it (capped)
//   hostChain(host)            — [host, parent, …, registered domain] (most specific first)
//   tldOf(host)                — last label
// ─────────────────────────────────────────────────────────────────────────────

import { PublicSuffixList } from "../lib/psl/PublicSuffixList.js";
import { MATRIX_DEPTH_MAX, HOST_MAX_LENGTH } from "../data/constants.js";

const IPV4_RE = /^\d{1,3}(\.\d{1,3}){3}$/;
const HOST_RE = /^(?=.{1,253}$)[a-z0-9_-]+(\.[a-z0-9_-]+)+$/;
const BRACKETS_RE = /^\[|\]$/g;
const HTTP_PROTOCOLS = new Set(["http:", "https:"]);

export function hostOfUrl(url) {
  try { return new URL(url).hostname.toLowerCase().replace(BRACKETS_RE, ""); } catch { return ""; }
}

export function parseHttpUrl(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  if (!HTTP_PROTOCOLS.has(u.protocol)) return null;
  const host = u.hostname.toLowerCase().replace(BRACKETS_RE, "");
  return host ? { url: u.href, host } : null;
}

export function isIpHost(host) { return !!host && (IPV4_RE.test(host) || host.includes(":")); }

export function registeredDomain(host) {
  if (!host) return "";
  if (isIpHost(host)) return host;
  return PublicSuffixList.getRegisteredDomain(host) || host;
}

export function isValidHost(host) {
  return typeof host === "string" && host.length <= HOST_MAX_LENGTH && (HOST_RE.test(host) || isIpHost(host));
}

export function isInDomainList(host, list) {
  if (!host || !list) return false;
  for (const d of list) if (host === d || host.endsWith("." + d)) return true;
  return false;
}

export function hostChain(host) {
  const site = registeredDomain(host);
  const chain = [];
  let h = host;
  while (h && chain.length < MATRIX_DEPTH_MAX) {
    chain.push(h);
    if (h === site) break;
    const i = h.indexOf(".");
    if (i === -1) break;
    h = h.slice(i + 1);
  }
  return chain;
}

export function hostDepth(host) { return hostChain(host).length; }

export function tldOf(host) {
  if (!host || isIpHost(host)) return "";
  const i = host.lastIndexOf(".");
  return i === -1 ? host : host.slice(i + 1);
}
