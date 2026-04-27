# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Manifest V3 Chrome extension that audits any webpage against Material 3 design tokens (color, typography, spacing, components, iconography) and reports violations in an injected side panel.

## Running / debugging

There is no build step, bundler, or test suite — the extension is plain JS loaded as-is.

- Load: `chrome://extensions` → Developer mode → "Load unpacked" → select repo root.
- After editing files: hit the reload icon for the extension on `chrome://extensions`, then reload the target tab so the new `content.js` is injected.
- Logs:
  - `content.js` → DevTools console of the inspected page (look for `[Design Audit]`).
  - `popup.js` → right-click the toolbar popup → "Inspect popup".
  - `panel.js` → DevTools of the injected `panel.html` iframe (frame selector inside the page's DevTools).
  - `background.js` → `chrome://extensions` → "Service worker" link.

## Architecture

Three execution contexts that communicate by message passing — keep that boundary in mind when changing flow:

1. **Popup** (`popup.html` / `popup.js`) — toolbar UI. Reads/writes `chrome.storage.local` keys `auditState` (`'scanning' | 'done' | null`) and `auditResults` (the violations array) to render its three states (default / scanning / complete). Triggers an audit by sending `{action:'RUN_AUDIT', tabId}` to the background worker, then closes itself.

2. **Background service worker** (`background.js`) — single responsibility: forward `RUN_AUDIT` to the tab as `START_AUDIT`. If the content script isn't loaded yet (e.g., extension was just installed), it injects `content.js` via `chrome.scripting.executeScript` and retries. Do not add audit logic here — it has no DOM access.

3. **Content script** (`content.js`) — "the brain". On `START_AUDIT` it:
   - Walks the DOM via `TreeWalker`, capping at 3000 visible elements (`collectElements`).
   - Auto-derives the site's *own* design system from frequency of colors / font sizes / spacings / radii (`detectDesignSystem`). Auditors compare against **both** the detected system and the hardcoded `M3` token reference at the top of the file.
   - Runs five auditors in sequence: `auditColors`, `auditTypography`, `auditSpacing`, `auditComponents`, `auditIconography`. Each returns a capped list of violation objects (shape: `{severity, category, code, title, selector, found, expected}`), then results are deduped + severity-sorted.
   - Persists results to `chrome.storage.local` and posts them to the panel iframe.
   - Owns the **panel iframe lifecycle**: creates `#design-audit-panel` (an iframe pointing at `panel.html`), shifts `body.marginRight` to make room, and handles `MINIMIZE_PANEL` (collapses to a `#da-pill` on the right edge) / `CLOSE_PANEL` / `RESCAN`.
   - Owns **inspect mode**: on `INSPECT_ELEMENT` from the panel, it `querySelector`s the violation's selector and overlays a scrim + pulsing outline + tooltip on the live page. ESC or scrim-click clears it.

4. **Panel UI** (`panel.html` / `panel.js`) — runs *inside the iframe injected by the content script*, not as a Chrome popup. Two-way comms:
   - Content script → panel: `iframe.contentWindow.postMessage(...)` with `AUDIT_STARTED` / `AUDIT_COMPLETE`.
   - Panel → content script: `window.parent.postMessage(...)` with `CLOSE_PANEL` / `MINIMIZE_PANEL` / `RESCAN` / `INSPECT_ELEMENT`.
   The panel is the only consumer of violation objects' presentation fields; the content script is the only producer. The score formula (`100 - critical*5 - warning*2 - info*0.5`) is duplicated in `popup.js` and `panel.js` — keep them in sync.

## Things worth knowing before editing

- **Severity ordering** (`critical` → `warning` → `info`) is hardcoded in multiple places (sort comparators, score weights, color maps `T.cr/wa/in`, `sevColor`). Adding a new severity means touching all of them.
- **Violation `code` prefixes** are per-category: `C##` colors, `T##` typography, `S##` spacing, `CM##` components, `I##` iconography. Counters reset per audit run inside each auditor.
- **Selectors** come from `getCssSelector(el)` — they need to round-trip through `document.querySelector` for inspect mode to work, so any change to selector generation must preserve that.
- **z-index** for injected UI uses the 2147483644–2147483648 range to sit above page content; preserve the layering (scrim < outline < pill < tooltip/escHint).
- **CSP-safe**: `panel.html` is loaded as a `web_accessible_resource`; never inline `<script>` that depends on `chrome.*` APIs in pages other than panel/popup. The content script is the only code allowed to touch the host page's DOM.
- **Cap discipline**: each auditor returns `.slice(0, N)` to keep the panel usable. If you add checks, keep the cap or violations from one rule will starve another.
