# Design Audit — M3 Checker

A Chrome extension that audits any webpage against the **Material 3** design system and surfaces inconsistencies — off-palette colors, low contrast, off-grid spacing, non-standard type scale, components and icons that drift from spec — in an injected side panel.

It is zero-config: open the extension on any page, hit **Run audit**, and get a scored report with click-to-inspect highlights on the live page.

## What it checks

Five auditors run against the page's visible elements (capped at 3000 for performance). Each violation is tagged `critical`, `warning`, or `info` and grouped in the panel.

| Category | Examples of what gets flagged |
| --- | --- |
| **Colors** | Off-palette backgrounds, WCAG AA contrast failures (text vs. background, large-text aware) |
| **Typography** | Font sizes off the M3 type scale, body line-height < 1.4, non-standard font families, low-weight headings |
| **Spacing** | Margins / padding / gaps that don't snap to the 4dp grid |
| **Components** | Button heights / radii outside M3 spec, input field heights, hard `box-shadow` instead of tonal elevation |
| **Iconography** | Non-standard icon sizes (M3: 16/20/24/40/48), non-square icons, unusual SVG stroke widths |

The site's *own* palette, type scale, and spacing scale are auto-detected from frequency, so violations are scored against both the M3 reference **and** what the page is internally consistent with.

A score (0–100) is computed from violation counts: `100 − critical×5 − warning×2 − info×0.5`.

## Install

No build step — it's plain JS loaded unpacked.

1. Clone or download this repo.
2. Open `chrome://extensions` and enable **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select the repo folder.
4. Pin the extension from the puzzle-piece menu for easy access.

## Use

1. Navigate to the page you want to audit.
2. Click the extension icon → **Run audit**. The popup closes and a side panel slides in from the right.
3. The panel shows the score, severity counts, and a filterable list of violations grouped by severity.
4. On any violation card:
   - **Inspect** — overlays a pulsing highlight on the offending element with a tooltip.
   - **Copy fix** — copies a CSS comment stub with the selector and expected value.
   - **Dismiss** — hides the card for the current session.
5. **Export** dumps all violations as JSON. **Rescan** re-runs the audit (e.g., after the page changes). The panel can be **minimized** to a slim pill on the right edge of the page.

Press **Esc** while inspect mode is active to exit.

## Project structure

```
manifest.json    — Manifest V3 declaration (activeTab, scripting, storage, <all_urls>)
background.js    — Service worker; routes RUN_AUDIT from popup → tab, injects content.js if missing
content.js       — The brain: DOM walk, design-system detection, 5 auditors, panel iframe lifecycle, inspect mode
panel.html/.js   — UI shown inside the injected iframe; consumes violations and posts back UI events
popup.html/.js   — Toolbar popup; reads cached results from chrome.storage.local
icons/           — Extension icons (16/48/128)
CLAUDE.md        — Architecture notes for AI coding assistants
```

See [CLAUDE.md](CLAUDE.md) for the message-passing topology and cross-file invariants (severity ordering, score formula duplication, selector round-trip requirement, etc.).

## Development

There's no bundler or test suite. After editing any file:

1. Hit the reload icon for the extension on `chrome://extensions`.
2. Reload the target tab so the new `content.js` is injected.

Logs land in different places depending on which context you're debugging:

- `content.js` → DevTools console of the audited page (look for `[Design Audit]`).
- `popup.js` → right-click the toolbar popup → **Inspect popup**.
- `panel.js` → inspect the injected `panel.html` iframe from the page's DevTools frame selector.
- `background.js` → `chrome://extensions` → **Service worker** link.

## Maintaining this README

Before any commit is pushed, this README should be reviewed against the diff. If behavior, structure, install/use steps, or the audit categories have changed, update the README in the same commit so it stays an accurate front door to the repo.

A pre-push hook in [`.githooks/pre-push`](.githooks/pre-push) enforces this: if any extension source file (`manifest.json`, `background.js`, `content.js`, `panel.html/js`, `popup.html/js`) changes in a push range without a matching `README.md` change, the push is rejected. Bypass with `git push --no-verify` only when the README is genuinely still accurate.

**One-time setup per clone** (so git uses the in-repo hooks directory):

```sh
git config core.hooksPath .githooks
```
