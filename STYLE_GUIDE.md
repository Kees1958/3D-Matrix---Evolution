# Style Guide — 3D Matrix Evolution (light + dark)

Follows the uBlock Dynamic style guides (`STYLE_GUIDE_LIGHT.md` / `STYLE_GUIDE_DARK.md`) and Safe Surfing
Sentinel's `STYLE-GUIDE-AND-PRINCIPLES.md`. Dark values are 3P Matrix's verified palette; light values are SSS's
(the uBD light template); matrix status colours are uBD's.

## Rules (mandatory)
- **Auto follows the browser/OS** (default). The popup header has a sun · moon switch (owner 2026-12-04): under Auto
  the icon matching the system is shown selected; clicking an icon keeps that theme; clicking the selected icon of a
  kept theme follows the system again (the hover text says so).
  `color-scheme` is declared explicitly per branch (`:root` = `light dark`, `.light`, `.dark`), so native controls
  (select, input, scrollbars) follow the theme too. `::placeholder` and the focus ring are themed explicitly.
- **Every colour is one token in `ui/theme.css`** (shared by the popup and My rules), declared once as `light-dark(light, dark)`. No colour is typed
  anywhere else; the level accent is chosen by `:root[data-level]`, never set from script.
- **Computed, not eyeballed:** `node tools/check-contrast.mjs` resolves the real tokens for both themes and checks
  every pair the popup draws. Bars: 4.5:1 normal text, 3:1 large/bold text and non-text UI. A pass by less than 0.3
  is a defect. Run it after every colour change; the table below is its output.
- **Solid status fills get black text (`--on-status`) in both themes** — uBD: white fails on all of them.
- **Level colour, three roles** (owner 2026-12-03/04: 1 Off green, 2 Mild light blue #93C5FD (as 3P Matrix), 3 Smart
  yellow, 4 High orange, 5 Strict red — yellow and orange stay yellow/orange in light mode, never brown or rust):
  `--level-N` for fills, borders, track and slider dots in both themes; `--level-N-text` when the level colour is text
  (light mode: level 2 dark blue #1D4ED8, levels 3 and 4 black, since light blue, yellow and orange cannot be text on
  white); `--on-level-N` for text on a level fill. Fills and borders are
  decorative — the level is always stated in text. Section titles (`--title`): yellow in dark, black in light.
- **Your rules:** a strong fill (`--status-allow` / `--status-block`); text, fold arrow and the dashed temporary
  outline switch to `--on-status` (black). The level: the soft tint (`--tint-*`) with `--bright` text.
- **Owner decision (2026-12-03):** red alone says blocked — no stroke, strike-through or diagonal. Known limit: for
  red/green colour vision the cells rely on hue (strong vs soft still shows *who* decided); the hover text names the
  verdict. Windows contrast themes: allowed = outlined, blocked = solid.
- **Known limit — the level tint:** the soft green / soft red background (the level decides) is mainly a hue
  difference (35% tint), so it does not meet WCAG 1.4.1/1.4.11 on its own. The cell's hover text
  states the level's verdict in words. Owner decision pending on a non-colour cue.
- **Windows contrast themes** (`forced-colors`): your rules are redrawn with system colours (allowed = outlined, blocked = solid).
- **Decorative only:** `--border` (dividers, track). Never text, never the only cue.

## Matrix legend (owner 2026-12-03, 1.0.4 — one colour per cell, like uMatrix)
| Look | Meaning |
|---|---|
| strong green / red fill (type cell) | allowed / blocked by **your rule** — on the cell, its row, its column or a parent domain; site or Everywhere alike |
| strong green / red fill (domain name, column header) | you set a rule on that very target (this site's rule wins over Everywhere) |
| soft green / red tint | allowed / blocked by **the level** |
| plain grey | nobody decides (level Off, or a column 3P-code leaves out) — allowed |
| dashed outline | the deciding rule is temporary — Save makes it permanent, Revert drops it |
| grey column, dim header and counts (`--dim` on `--surface`), nothing to click | 3P-code: neither the level nor your rules act on it (allowed) |
| yellow domain name (`--tint-external`) | another extension blocked some of its requests that 3D Matrix allows (a strong fill on the name hides it); a legend line under the matrix explains it while one is shown |

My rules sheet: Action drop-down in the status colour (black text); a row to fix gets --error-tint and a red field
outline; status as plain text — saved · temp · deleted; a row changed but not applied: level-colour bar on the left.

## Computed pairs (tools/check-contrast.mjs)
| Pair | Tokens | Bar | Light | Dark |
|---|---|---|---|---|
| body text | `--muted` on `--bg` | 4.5:1 | 7.56:1 ✅ | 11.11:1 ✅ |
| body text on panels | `--muted` on `--surface` | 4.5:1 | 6.87:1 ✅ | 10.03:1 ✅ |
| strong text / host names | `--bright` on `--bg` | 4.5:1 | 18.87:1 ✅ | 18.87:1 ✅ |
| strong text on panels | `--bright` on `--surface` | 4.5:1 | 17.15:1 ✅ | 17.03:1 ✅ |
| de-emphasised text (notes) | `--dim` on `--bg` | 4.5:1 | 6.08:1 ✅ | 7.63:1 ✅ |
| de-emphasised text on panels | `--dim` on `--surface` | 4.5:1 | 5.52:1 ✅ | 6.89:1 ✅ |
| control outlines (inputs, tick dots) | `--dim` on `--bg` | 3:1 | 6.08:1 ✅ | 7.63:1 ✅ |
| control outlines on panels | `--dim` on `--surface` | 3:1 | 5.52:1 ✅ | 6.89:1 ✅ |
| section titles | `--title` on `--bg` | 4.5:1 | 18.87:1 ✅ | 13.64:1 ✅ |
| grid header title | `--title` on `--surface` | 4.5:1 | 17.15:1 ✅ | 12.31:1 ✅ |
| status line | `--mint` on `--bg` | 4.5:1 | 5.48:1 ✅ | 12.38:1 ✅ |
| error status line | `--error` on `--bg` | 4.5:1 | 6.47:1 ✅ | 6.82:1 ✅ |
| host name / fold arrow on the blocked-elsewhere yellow | `--bright` on `--tint-external` | 4.5:1 | 14.56:1 ✅ | 5.24:1 ✅ |
| rules row to fix: text / field outline | `--bright` on `--error-tint` | 4.5:1 | 14.83:1 ✅ | 15.71:1 ✅ |
| rules row to fix: red outline | `--error` on `--error-tint` | 3:1 | 5.08:1 ✅ | 5.68:1 ✅ |
| rules sheet: field text / outline on panels | `--bright` on `--surface` | 4.5:1 | 17.15:1 ✅ | 17.03:1 ✅ |
| placeholder | `--dim` on `--surface` | 4.5:1 | 5.52:1 ✅ | 6.89:1 ✅ |
| fold arrow on a plain host cell | `--bright` on `--surface` | 4.5:1 | 17.15:1 ✅ | 17.03:1 ✅ |
| level 1 as small text (labels) | `--level-1-text` on `--bg` | 4.5:1 | 7.13:1 ✅ | 10.83:1 ✅ |
| level 1 as text on panels | `--level-1-text` on `--surface` | 4.5:1 | 6.48:1 ✅ | 9.77:1 ✅ |
| text on the level 1 fill (buttons, pressed switch, lock, Add) | `--on-level-1` on `--level-1` | 4.5:1 | 7.13:1 ✅ | 10.83:1 ✅ |
| level 2 as small text (labels) | `--level-2-text` on `--bg` | 4.5:1 | 6.70:1 ✅ | 10.46:1 ✅ |
| level 2 as text on panels | `--level-2-text` on `--surface` | 4.5:1 | 6.09:1 ✅ | 9.45:1 ✅ |
| text on the level 2 fill (buttons, pressed switch, lock, Add) | `--on-level-2` on `--level-2` | 4.5:1 | 10.46:1 ✅ | 10.46:1 ✅ |
| level 3 as small text (labels) | `--level-3-text` on `--bg` | 4.5:1 | 18.87:1 ✅ | 12.32:1 ✅ |
| level 3 as text on panels | `--level-3-text` on `--surface` | 4.5:1 | 17.15:1 ✅ | 11.12:1 ✅ |
| text on the level 3 fill (buttons, pressed switch, lock, Add) | `--on-level-3` on `--level-3` | 4.5:1 | 12.32:1 ✅ | 12.32:1 ✅ |
| level 4 as small text (labels) | `--level-4-text` on `--bg` | 4.5:1 | 18.87:1 ✅ | 8.34:1 ✅ |
| level 4 as text on panels | `--level-4-text` on `--surface` | 4.5:1 | 17.15:1 ✅ | 7.53:1 ✅ |
| text on the level 4 fill (buttons, pressed switch, lock, Add) | `--on-level-4` on `--level-4` | 4.5:1 | 6.73:1 ✅ | 8.34:1 ✅ |
| level 5 as small text (labels) | `--level-5-text` on `--bg` | 4.5:1 | 6.47:1 ✅ | 6.82:1 ✅ |
| level 5 as text on panels | `--level-5-text` on `--surface` | 4.5:1 | 5.88:1 ✅ | 6.16:1 ✅ |
| text on the level 5 fill (buttons, pressed switch, lock, Add) | `--on-level-5` on `--level-5` | 4.5:1 | 6.47:1 ✅ | 6.82:1 ✅ |
| count / host name / header on the level-allow tint | `--bright` on `--tint-allow` | 4.5:1 | 12.37:1 ✅ | 7.41:1 ✅ |
| fold arrow on the level-allow tint | `--bright` on `--tint-allow` | 4.5:1 | 12.37:1 ✅ | 7.41:1 ✅ |
| count, name, header text, fold arrow on your dark allow fill | `--on-status` on `--status-allow` | 4.5:1 | 6.57:1 ✅ | 10.62:1 ✅ |
| dashed temporary outline on your dark allow fill | `--on-status` on `--status-allow` | 3:1 | 6.57:1 ✅ | 10.62:1 ✅ |
| count / host name / header on the level-block tint | `--bright` on `--tint-block` | 4.5:1 | 11.03:1 ✅ | 9.29:1 ✅ |
| fold arrow on the level-block tint | `--bright` on `--tint-block` | 4.5:1 | 11.03:1 ✅ | 9.29:1 ✅ |
| count, name, header text, fold arrow on your dark block fill | `--on-status` on `--status-block` | 4.5:1 | 4.94:1 ✅ | 7.01:1 ✅ |
| dashed temporary outline on your dark block fill | `--on-status` on `--status-block` | 3:1 | 4.94:1 ✅ | 7.01:1 ✅ |

## Release packaging and GitHub (mandatory, the same in every extension)

See `FAMILY_RULES.md` in Shared_Extension_Utilities, "Releases and GitHub": one zip `3d-matrix-evolution-<version>-extension.zip`
with one folder inside without the version; docs and tools on GitHub only; no version number until a zip is asked for;
every zipped release on GitHub `main`, unreleased work on the `next-version` branch.

## Shared principles and data lists (owner 2026-12-04)

- The family rules and the full programming manual of every Kees1958 extension live in
  [Shared_Extension_Utilities/principles](https://github.com/Kees1958/Shared_Extension_Utilities/tree/main/principles):
  `FAMILY_RULES.md` (read first; it wins where a manual differs) and `PROGRAMMING_PRINCIPLES.md` (the one full
  manual for every extension, merged 2026-12-04).
  This file keeps only 3D Matrix's own style rules.
- Data lists are copied, never built or edited here (`tools/sync-shared-lists.mjs`, map `tools/shared-lists.json`).
