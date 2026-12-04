# Privacy Policy — 3D Matrix Evolution

*Plain-language policy. Last updated: 2026-12-04 (version 1.0.15).*

## The short version

3D Matrix Evolution does not collect, store, transmit or sell any of your data. Everything it does happens inside your
own browser, on your own device. There is no server behind this extension, and it never sends anything to the
developer or to anyone else.

## What the extension looks at, and why

To show you the matrix and apply your rules, the extension looks at:

- the address of the page you are on (to know which site your rules are for);
- the hosts that page loads content from, and the type of each request (script, frame, image, …);
- which of those requests were blocked.

This is only used to draw the matrix in the popup and to block or allow requests by your level and your rules. The
blocking itself is done by Chrome's built-in rule engine (`declarativeNetRequest`). The extension never reads or changes
the content of the pages you visit.

## What the extension stores, and where

- **Your settings and rules** — levels, site locks, your matrix rules, safer regions and the theme — in Chrome's own
  `storage.local`, on your device only. You can see, export or delete your rules on the My rules page; removing the
  extension removes them.
- **The request overview per open tab** (which hosts a page contacted, for the popup) and **your temporary rule
  changes** — in Chrome's `storage.session`, which Chrome clears when the browser closes. A tab's overview is removed
  when the tab is closed, and at most a limited number of tabs and hosts are kept.

Nothing is stored outside your browser.

## What the extension does **not** do

- It keeps no browsing history: the request overview of a tab is gone when the tab closes or the browser restarts.
- It does not use analytics, telemetry, crash reporting or any other "phone home".
- It does not share, sell or disclose data to anyone, because it collects none.
- It needs no account, sign-in or personal information.
- It runs no code from outside the extension: all of its code and its block lists are inside the package.

## Why it needs its permissions

- **declarativeNetRequest** — to block or allow requests by your level and your rules (Chrome does the blocking).
- **webRequest** — to see which hosts a page contacts and which requests were blocked, so the popup can show it. It
  never blocks or changes a request this way.
- **tabs** — to know which site the active tab shows, to reload it after you change a level, and to clear a tab's data
  when it closes.
- **storage** — to keep your settings and rules (see above).
- **Access to all sites** — any page can load content from any other site, so the matrix and the protections must
  work everywhere. No page content is read or collected.

## Changes to this policy

If this policy changes, the new version is published at this same place in the GitHub repository, with the date above
updated.

## Contact

Questions about this policy can be asked as a GitHub issue on this repository:
https://github.com/Kees1958/3D-Matrix---Evolution/issues
