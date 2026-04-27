// ============================================================
//  Design Audit — content.js
//  The Brain: scans the page, detects design system,
//  compares against Material 3, sends violations to panel
// ============================================================

console.log('[Design Audit] Brain loaded');

// ─── M3 Reference Tokens ────────────────────────────────────
const M3 = {
  // Type scale (px)
  typeScale: [11, 12, 14, 16, 18, 20, 22, 24, 28, 32, 36, 40, 45, 57],
  typeFamilies: ['roboto', 'google sans', 'noto sans', 'inter', 'system-ui', 'sans-serif'],
  lineHeights: { body: [1.4, 1.5, 1.6], display: [1.1, 1.15, 1.2] },
  fontWeights: [100, 200, 300, 400, 500, 600, 700, 800, 900],

  // Spacing grid (4dp base)
  spacingGrid: 4,
  commonSpacing: [0,2,4,6,8,10,12,14,16,18,20,24,28,32,36,40,44,48,56,64,72,80,96],

  // Border radius
  radii: [0, 4, 8, 12, 16, 20, 24, 28, 50],

  // Elevation (dp)
  elevation: [0, 1, 3, 6, 8, 12],

  // Icon sizes (dp)
  iconSizes: [16, 20, 24, 40, 48],

  // Min contrast ratios
  contrastAA: 4.5,
  contrastAALarge: 3.0,
  contrastUI: 3.0,

  // Component specs
  buttonHeight: [32, 36, 40, 44, 48],
  buttonRadius: [20, 24, 50],
  inputHeight: [40, 48, 52, 56],
  inputRadius: [4, 8, 12],
};

// ─── State ──────────────────────────────────────────────────
let panelIframe = null;
let isScanning = false;
let detectedSystem = null;

// ─── Message Listener ────────────────────────────────────────
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.action === 'START_AUDIT') {
    startAudit();
  }
  if (msg.action === 'OPEN_PANEL') {
    openPanel();
  }
});

window.addEventListener('message', (e) => {
  const msg = e.data;
  if (!msg || !msg.action) return;
  if (msg.action === 'CLOSE_PANEL') closePanel();
  if (msg.action === 'MINIMIZE_PANEL') minimizePanel();
  if (msg.action === 'RESCAN') startAudit();
  if (msg.action === 'INSPECT_ELEMENT') handleInspect(msg.violation, msg.idx);
});

// ─── Panel Management ────────────────────────────────────────
function openPanel() {
  if (document.getElementById('design-audit-panel')) return;
  panelIframe = document.createElement('iframe');
  panelIframe.id = 'design-audit-panel';
  panelIframe.src = chrome.runtime.getURL('panel.html');
  panelIframe.style.cssText = `
    position: fixed !important;
    top: 0 !important;
    right: 0 !important;
    width: 360px !important;
    height: 100vh !important;
    height: 100dvh !important;
    border: none !important;
    z-index: 2147483646 !important;
    box-shadow: -4px 0 32px rgba(0,0,0,0.5) !important;
    transition: transform 0.28s cubic-bezier(0.2,0.8,0.3,1) !important;
    background: transparent !important;
  `;
  document.body.appendChild(panelIframe);
  document.body.style.marginRight = '360px';
  document.body.style.transition = 'margin-right 0.28s cubic-bezier(0.2,0.8,0.3,1)';
}

function closePanel() {
  const el = document.getElementById('design-audit-panel');
  if (el) el.remove();
  document.body.style.marginRight = '';
  removeInspectOverlay();
  panelIframe = null;
}

function minimizePanel() {
  const el = document.getElementById('design-audit-panel');
  if (!el) return;

  // Create collapsed pill
  if (document.getElementById('da-pill')) return;
  const pill = document.createElement('div');
  pill.id = 'da-pill';
  const critCount = (detectedSystem?.violations || []).filter(v => v.severity === 'critical').length;
  const pillColor = critCount > 0 ? '#F26A6A' : '#8A7AF4';
  const total = (detectedSystem?.violations || []).length;

  pill.style.cssText = `
    position: fixed !important; top: 50%; right: 0 !important;
    transform: translateY(-50%) !important;
    width: 40px !important; height: 110px !important;
    background: #14161C !important;
    border: 1px solid #262A33 !important; border-right: none !important;
    border-radius: 10px 0 0 10px !important;
    display: flex !important; flex-direction: column !important;
    align-items: center !important; justify-content: center !important;
    gap: 8px !important; cursor: pointer !important;
    z-index: 2147483646 !important;
    box-shadow: -2px 0 16px rgba(0,0,0,0.4) !important;
    font-family: "JetBrains Mono", monospace !important;
  `;
  pill.innerHTML = `
    <div style="position:absolute;left:0;top:0;bottom:0;width:2px;background:${pillColor};border-radius:10px 0 0 10px;box-shadow:0 0 10px ${pillColor};"></div>
    <div style="width:20px;height:20px;border-radius:4px;background:linear-gradient(135deg,#8A7AF4,#6B5CE0);display:flex;align-items:center;justify-content:center;">
      <div style="width:8px;height:8px;border:1.5px solid #fff;border-radius:50%;border-right-color:transparent;border-bottom-color:transparent;transform:rotate(45deg);"></div>
    </div>
    <div style="font-size:14px;font-weight:700;color:${pillColor};line-height:1;">${total}</div>
    <div style="font-size:7px;color:#6A7080;text-transform:uppercase;letter-spacing:0.8px;writing-mode:vertical-rl;transform:rotate(180deg);position:absolute;bottom:8px;">issues</div>
  `;
  pill.addEventListener('click', () => {
    pill.remove();
    el.style.display = 'block';
  });

  document.body.appendChild(pill);
  el.style.display = 'none';
}

// ─── Main Audit Flow ─────────────────────────────────────────
async function startAudit() {
  if (isScanning) return;
  isScanning = true;

  openPanel();

  // Wait for panel to load then signal start
  await sleep(600);
  postToPanel({ action: 'AUDIT_STARTED' });

  try {
    // Step 1: Collect all visible elements
    const elements = collectElements();

    // Step 2: Auto-detect the site's design system
    detectedSystem = detectDesignSystem(elements);

    // Step 3: Run all auditors
    const violations = [];
    violations.push(...auditColors(elements, detectedSystem));
    violations.push(...auditTypography(elements, detectedSystem));
    violations.push(...auditSpacing(elements, detectedSystem));
    violations.push(...auditComponents(elements, detectedSystem));
    violations.push(...auditIconography(elements, detectedSystem));

    // Step 4: Deduplicate and sort
    const unique = deduplicateViolations(violations);
    const sorted = unique.sort((a, b) => {
      const order = { critical: 0, warning: 1, info: 2 };
      return (order[a.severity] ?? 2) - (order[b.severity] ?? 2);
    });

    // Step 5: Store and send to panel
    detectedSystem.violations = sorted;
    chrome.storage.local.set({ auditResults: sorted, auditState: 'done' });

    postToPanel({
      action: 'AUDIT_COMPLETE',
      violations: sorted,
      host: window.location.hostname,
    });

  } catch (err) {
    console.error('[Design Audit] Error:', err);
    chrome.storage.local.set({ auditResults: [], auditState: 'done' });
    postToPanel({ action: 'AUDIT_COMPLETE', violations: [], host: window.location.hostname });
  }

  isScanning = false;
}

// ─── Element Collection ──────────────────────────────────────
function collectElements() {
  const elements = [];
  const walker = document.createTreeWalker(
    document.body,
    NodeFilter.SHOW_ELEMENT,
    {
      acceptNode(node) {
        if (['SCRIPT','STYLE','NOSCRIPT','META','LINK','HEAD'].includes(node.tagName)) {
          return NodeFilter.FILTER_REJECT;
        }
        if (node.id === 'design-audit-panel' || node.id === 'da-pill') {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    }
  );

  let node;
  let count = 0;
  while ((node = walker.nextNode()) && count < 3000) {
    try {
      const style = window.getComputedStyle(node);
      const rect = node.getBoundingClientRect();
      const isVisible = rect.width > 0 && rect.height > 0 &&
        style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
      if (isVisible) {
        elements.push({ el: node, style, rect, tag: node.tagName.toLowerCase() });
        count++;
      }
    } catch(e) {}
  }
  return elements;
}

// ─── Design System Auto-Detection ────────────────────────────
function detectDesignSystem(elements) {
  const colors = new Map();   // hex -> count
  const fontSizes = new Map(); // px -> count
  const fontFamilies = new Map();
  const spacingValues = new Map();
  const fontWeights = new Map();
  const borderRadii = new Map();

  elements.forEach(({ style, tag }) => {
    // Colors
    ['color','backgroundColor','borderColor','outlineColor'].forEach(prop => {
      const val = style[prop];
      const hex = rgbToHex(val);
      if (hex && hex !== '#000000' && hex !== '#ffffff' && hex !== 'transparent') {
        colors.set(hex, (colors.get(hex) || 0) + 1);
      }
    });

    // Font sizes
    const fs = parseFloat(style.fontSize);
    if (fs > 0) fontSizes.set(fs, (fontSizes.get(fs) || 0) + 1);

    // Font families
    const ff = style.fontFamily?.split(',')[0].trim().toLowerCase().replace(/['"]/g, '');
    if (ff) fontFamilies.set(ff, (fontFamilies.get(ff) || 0) + 1);

    // Font weights
    const fw = parseInt(style.fontWeight);
    if (fw) fontWeights.set(fw, (fontWeights.get(fw) || 0) + 1);

    // Spacing
    ['marginTop','marginBottom','marginLeft','marginRight',
     'paddingTop','paddingBottom','paddingLeft','paddingRight'].forEach(prop => {
      const v = parseFloat(style[prop]);
      if (v > 0 && v < 200) spacingValues.set(v, (spacingValues.get(v) || 0) + 1);
    });

    // Border radius
    const br = parseFloat(style.borderRadius);
    if (br > 0) borderRadii.set(br, (borderRadii.get(br) || 0) + 1);
  });

  // Build palette — colors used 3+ times
  const palette = [...colors.entries()]
    .filter(([, count]) => count >= 3)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 24)
    .map(([hex]) => hex);

  // Primary font = most used
  const primaryFont = [...fontFamilies.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || 'sans-serif';

  // Font scale = sizes used 2+ times
  const fontScale = [...fontSizes.entries()]
    .filter(([, c]) => c >= 2)
    .map(([size]) => size)
    .sort((a, b) => a - b);

  // Spacing scale = most common values
  const spacingScale = [...spacingValues.entries()]
    .filter(([, c]) => c >= 3)
    .map(([v]) => v)
    .sort((a, b) => a - b);

  // CSS custom properties from :root
  const cssVars = getCSSVariables();

  return {
    palette,
    primaryFont,
    fontScale,
    fontWeights: [...fontWeights.keys()],
    spacingScale,
    borderRadii: [...borderRadii.keys()],
    cssVars,
    elementCount: elements.length,
    violations: [],
  };
}

function getCSSVariables() {
  const vars = {};
  try {
    const sheets = [...document.styleSheets];
    sheets.forEach(sheet => {
      try {
        const rules = [...sheet.cssRules || []];
        rules.forEach(rule => {
          if (rule.selectorText === ':root') {
            const style = rule.style;
            for (let i = 0; i < style.length; i++) {
              const prop = style[i];
              if (prop.startsWith('--')) {
                vars[prop] = style.getPropertyValue(prop).trim();
              }
            }
          }
        });
      } catch(e) {}
    });
  } catch(e) {}
  return vars;
}

// ─── AUDITOR 1: Colors ───────────────────────────────────────
function auditColors(elements, system) {
  const violations = [];
  const checked = new Set();
  let codeNum = 1;

  elements.forEach(({ el, style, tag }) => {
    // Check background color
    const bg = style.backgroundColor;
    const bgHex = rgbToHex(bg);
    const textColor = style.color;
    const textHex = rgbToHex(textColor);

    const key = `${bgHex}-${textHex}-${tag}`;
    if (checked.has(key)) return;
    checked.add(key);

    // Off-palette color check
    if (bgHex && bgHex !== '#000000' && bgHex !== '#ffffff' &&
        system.palette.length > 0 && !isInPalette(bgHex, system.palette)) {
      const similar = findClosestColor(bgHex, system.palette);
      if (similar && colorDistance(bgHex, similar) > 15) {
        violations.push({
          severity: 'warning',
          category: 'colors',
          code: `C${String(codeNum++).padStart(2,'0')}`,
          title: 'Off-palette color',
          selector: getCssSelector(el),
          found: `background: ${bgHex}`,
          expected: similar ? `closest: ${similar}` : 'use palette token',
          element: null,
          elementRect: null,
        });
      }
    }

    // Contrast ratio check (text on background)
    if (bgHex && textHex && bgHex !== textHex) {
      const contrast = getContrastRatio(bgHex, textHex);
      const fontSize = parseFloat(style.fontSize);
      const isBold = parseInt(style.fontWeight) >= 700;
      const isLargeText = fontSize >= 18 || (fontSize >= 14 && isBold);
      const minRatio = isLargeText ? M3.contrastAALarge : M3.contrastAA;

      if (contrast < minRatio && contrast > 1.1) {
        violations.push({
          severity: contrast < 2.5 ? 'critical' : 'warning',
          category: 'colors',
          code: `C${String(codeNum++).padStart(2,'0')}`,
          title: 'Low contrast ratio',
          selector: getCssSelector(el),
          found: `${contrast.toFixed(1)}:1`,
          expected: `≥ ${minRatio}:1 (WCAG AA)`,
          element: null,
          elementRect: null,
        });
      }
    }
  });

  return violations.slice(0, 20);
}

// ─── AUDITOR 2: Typography ───────────────────────────────────
function auditTypography(elements, system) {
  const violations = [];
  const checked = new Set();
  let codeNum = 1;

  elements.forEach(({ el, style, tag }) => {
    const fs = parseFloat(style.fontSize);
    const fw = parseInt(style.fontWeight);
    const lh = parseFloat(style.lineHeight) / fs;
    const ff = style.fontFamily?.split(',')[0].trim().toLowerCase().replace(/['"]/g, '');

    const key = `${fs}-${fw}-${ff}`;
    if (checked.has(key)) return;
    checked.add(key);

    // Font size not on M3 type scale
    if (fs > 0 && !isOnScale(fs, M3.typeScale, 1)) {
      const closest = findClosestValue(fs, M3.typeScale);
      if (Math.abs(fs - closest) > 1) {
        violations.push({
          severity: 'warning',
          category: 'typography',
          code: `T${String(codeNum++).padStart(2,'0')}`,
          title: 'Non-scale font size',
          selector: getCssSelector(el),
          found: `font-size: ${fs}px`,
          expected: `${closest}px (M3 scale)`,
        });
      }
    }

    // Line height too tight for body text
    if (fs >= 12 && fs <= 16 && lh > 0 && lh < 1.4) {
      violations.push({
        severity: 'warning',
        category: 'typography',
        code: `T${String(codeNum++).padStart(2,'0')}`,
        title: 'Line height too tight',
        selector: getCssSelector(el),
        found: `line-height: ${lh.toFixed(2)}`,
        expected: '≥ 1.4 (body text)',
      });
    }

    // Font family not in M3 recommended set
    if (ff && system.primaryFont !== ff) {
      const isM3Font = M3.typeFamilies.some(f => ff.includes(f));
      if (!isM3Font && violations.filter(v => v.title === 'Non-standard font family').length < 3) {
        violations.push({
          severity: 'info',
          category: 'typography',
          code: `T${String(codeNum++).padStart(2,'0')}`,
          title: 'Non-standard font family',
          selector: getCssSelector(el),
          found: `font-family: ${ff}`,
          expected: `${system.primaryFont} (detected primary)`,
        });
      }
    }

    // Heading without sufficient weight
    if (['h1','h2','h3','h4'].includes(tag) && fw < 500) {
      violations.push({
        severity: 'info',
        category: 'typography',
        code: `T${String(codeNum++).padStart(2,'0')}`,
        title: 'Heading weight too low',
        selector: getCssSelector(el),
        found: `font-weight: ${fw}`,
        expected: '≥ 500 (M3 heading)',
      });
    }
  });

  return violations.slice(0, 20);
}

// ─── AUDITOR 3: Spacing ──────────────────────────────────────
function auditSpacing(elements, system) {
  const violations = [];
  const checked = new Set();
  let codeNum = 1;

  elements.forEach(({ el, style }) => {
    const props = ['paddingTop','paddingBottom','paddingLeft','paddingRight',
                   'marginTop','marginBottom','marginLeft','marginRight'];

    props.forEach(prop => {
      const val = parseFloat(style[prop]);
      if (val <= 0 || val > 120) return;

      const key = `${prop}-${val}`;
      if (checked.has(key)) return;
      checked.add(key);

      // Check if on 4dp grid
      if (val % M3.spacingGrid !== 0) {
        const snapped = Math.round(val / M3.spacingGrid) * M3.spacingGrid;
        if (Math.abs(val - snapped) > 1) {
          violations.push({
            severity: 'warning',
            category: 'spacing',
            code: `S${String(codeNum++).padStart(2,'0')}`,
            title: 'Off 4dp grid',
            selector: getCssSelector(el),
            found: `${prop.replace(/([A-Z])/g, '-$1').toLowerCase()}: ${val}px`,
            expected: `${snapped}px (×${M3.spacingGrid} grid)`,
          });
        }
      }
    });

    // Gap check
    const gap = parseFloat(style.gap);
    const key2 = `gap-${gap}`;
    if (gap > 0 && gap % M3.spacingGrid !== 0 && !checked.has(key2)) {
      checked.add(key2);
      const snapped = Math.round(gap / M3.spacingGrid) * M3.spacingGrid;
      violations.push({
        severity: 'info',
        category: 'spacing',
        code: `S${String(codeNum++).padStart(2,'0')}`,
        title: 'Gap off 4dp grid',
        selector: getCssSelector(el),
        found: `gap: ${gap}px`,
        expected: `${snapped}px`,
      });
    }
  });

  return violations.slice(0, 20);
}

// ─── AUDITOR 4: Components ───────────────────────────────────
function auditComponents(elements, system) {
  const violations = [];
  let codeNum = 1;
  const checked = new Set();

  elements.forEach(({ el, style, tag, rect }) => {
    // Buttons
    if (tag === 'button' || el.getAttribute('role') === 'button' ||
        el.classList.toString().toLowerCase().includes('btn')) {
      const height = rect.height;
      const radius = parseFloat(style.borderRadius);
      const key = `btn-${Math.round(height)}-${Math.round(radius)}`;
      if (checked.has(key)) return;
      checked.add(key);

      if (height > 0 && !isOnScale(height, M3.buttonHeight, 3)) {
        const closest = findClosestValue(height, M3.buttonHeight);
        violations.push({
          severity: 'warning',
          category: 'components',
          code: `CM${String(codeNum++).padStart(2,'0')}`,
          title: 'Button height drift',
          selector: getCssSelector(el),
          found: `height: ${Math.round(height)}px`,
          expected: `${closest}px (M3 spec)`,
        });
      }

      if (radius > 0 && radius < 16) {
        violations.push({
          severity: 'info',
          category: 'components',
          code: `CM${String(codeNum++).padStart(2,'0')}`,
          title: 'Button radius too low',
          selector: getCssSelector(el),
          found: `border-radius: ${Math.round(radius)}px`,
          expected: '≥ 20px (M3 filled button)',
        });
      }
    }

    // Inputs
    if (['input','textarea','select'].includes(tag)) {
      const height = rect.height;
      const key = `inp-${Math.round(height)}`;
      if (checked.has(key)) return;
      checked.add(key);

      if (height > 0 && !isOnScale(height, M3.inputHeight, 4)) {
        const closest = findClosestValue(height, M3.inputHeight);
        violations.push({
          severity: 'warning',
          category: 'components',
          code: `CM${String(codeNum++).padStart(2,'0')}`,
          title: 'Input height off-spec',
          selector: getCssSelector(el),
          found: `height: ${Math.round(height)}px`,
          expected: `${closest}px (M3 text field)`,
        });
      }
    }

    // Cards / surfaces
    if (style.boxShadow && style.boxShadow !== 'none') {
      const key = `shadow-${getCssSelector(el)}`;
      if (!checked.has(key)) {
        checked.add(key);
        violations.push({
          severity: 'info',
          category: 'components',
          code: `CM${String(codeNum++).padStart(2,'0')}`,
          title: 'Hard shadow (use tonal elevation)',
          selector: getCssSelector(el),
          found: 'box-shadow: detected',
          expected: 'M3 uses tonal color layers, not shadows',
        });
      }
    }
  });

  return violations.slice(0, 15);
}

// ─── AUDITOR 5: Iconography ──────────────────────────────────
function auditIconography(elements, system) {
  const violations = [];
  let codeNum = 1;
  const checked = new Set();

  elements.forEach(({ el, style, tag, rect }) => {
    if (tag !== 'svg' && tag !== 'img') return;

    const w = rect.width;
    const h = rect.height;
    if (w <= 0 || w > 80) return;

    const key = `icon-${Math.round(w)}-${Math.round(h)}`;
    if (checked.has(key)) return;
    checked.add(key);

    // Size not on M3 icon scale
    if (!isOnScale(w, M3.iconSizes, 2)) {
      const closest = findClosestValue(w, M3.iconSizes);
      violations.push({
        severity: 'info',
        category: 'iconography',
        code: `I${String(codeNum++).padStart(2,'0')}`,
        title: 'Non-standard icon size',
        selector: getCssSelector(el),
        found: `${Math.round(w)}×${Math.round(h)}px`,
        expected: `${closest}px (M3: 20/24/40/48dp)`,
      });
    }

    // Non-square icon
    if (Math.abs(w - h) > 2) {
      violations.push({
        severity: 'warning',
        category: 'iconography',
        code: `I${String(codeNum++).padStart(2,'0')}`,
        title: 'Non-square icon',
        selector: getCssSelector(el),
        found: `${Math.round(w)}×${Math.round(h)}px`,
        expected: 'Square icon (M3 spec)',
      });
    }

    // SVG stroke width consistency
    if (tag === 'svg') {
      const strokeWidth = el.getAttribute('stroke-width') ||
        el.querySelector('[stroke-width]')?.getAttribute('stroke-width');
      if (strokeWidth) {
        const sw = parseFloat(strokeWidth);
        if (sw !== 1.5 && sw !== 2 && sw !== 1 && sw !== 2.5) {
          violations.push({
            severity: 'info',
            category: 'iconography',
            code: `I${String(codeNum++).padStart(2,'0')}`,
            title: 'Unusual stroke width',
            selector: getCssSelector(el),
            found: `stroke-width: ${sw}`,
            expected: '1.5 or 2 (M3 standard)',
          });
        }
      }
    }
  });

  return violations.slice(0, 10);
}

// ─── Inspect Mode ────────────────────────────────────────────
let inspectOverlay = null;
let inspectTooltip = null;
let inspectEscHint = null;

function handleInspect(violation, idx) {
  removeInspectOverlay();
  if (!violation || !violation.selector) return;

  try {
    const el = document.querySelector(violation.selector);
    if (!el) return;

    const rect = el.getBoundingClientRect();

    // Scrim
    const scrim = document.createElement('div');
    scrim.id = 'da-scrim';
    scrim.style.cssText = `position:fixed;inset:0;background:rgba(14,15,19,0.52);z-index:2147483644;cursor:pointer;`;

    // Pulsing outline
    const outline = document.createElement('div');
    outline.id = 'da-outline';
    const color = violation.severity === 'critical' ? '#F26A6A' : violation.severity === 'warning' ? '#F2B85A' : '#5AB8F2';
    const colorBg = violation.severity === 'critical' ? 'rgba(242,106,106,0.12)' : violation.severity === 'warning' ? 'rgba(242,184,90,0.12)' : 'rgba(90,184,242,0.12)';
    outline.style.cssText = `
      position:fixed;
      top:${rect.top - 3}px;left:${rect.left - 3}px;
      width:${rect.width + 6}px;height:${rect.height + 6}px;
      border:2px solid ${color};border-radius:6px;
      box-shadow:0 0 0 4px ${colorBg},0 0 24px ${color}66;
      z-index:2147483645;pointer-events:none;
      animation:da-pulse 1.6s ease-in-out infinite;
    `;

    // Badge above element
    const badge = document.createElement('div');
    badge.style.cssText = `
      position:absolute;bottom:100%;left:0;margin-bottom:8px;
      background:${color};color:#0E0F13;
      padding:4px 8px;border-radius:4px;
      font-size:10px;font-weight:600;
      font-family:"Inter",sans-serif;white-space:nowrap;
    `;
    badge.textContent = `${violation.code || ''} · ${violation.title}`;
    outline.appendChild(badge);

    // Add pulse keyframe if not exists
    if (!document.getElementById('da-style')) {
      const s = document.createElement('style');
      s.id = 'da-style';
      s.textContent = `@keyframes da-pulse{0%,100%{transform:scale(1);opacity:.9;}50%{transform:scale(1.012);opacity:1;}}`;
      document.head.appendChild(s);
    }

    // Tooltip
    const tooltip = buildTooltip(violation, color, colorBg);

    // ESC hint
    const escHint = document.createElement('div');
    escHint.style.cssText = `
      position:fixed;bottom:20px;left:50%;transform:translateX(-50%);
      display:flex;align-items:center;gap:8px;
      padding:7px 14px;background:#14161C;border:1px solid #262A33;
      border-radius:999px;font-size:11px;color:#9BA1AD;
      font-family:"Inter",sans-serif;z-index:2147483648;white-space:nowrap;
    `;
    escHint.innerHTML = `<kbd style="background:#22262F;border:1px solid #262A33;border-radius:3px;padding:1px 6px;font-size:10px;font-family:monospace;color:#E6E8EE;">Esc</kbd> exit inspect`;

    document.body.appendChild(scrim);
    document.body.appendChild(outline);
    document.body.appendChild(tooltip);
    document.body.appendChild(escHint);

    inspectOverlay = [scrim, outline, escHint];
    inspectTooltip = tooltip;

    el.scrollIntoView({ behavior: 'smooth', block: 'center' });

    // ESC to close
    const onKey = (e) => {
      if (e.key === 'Escape') { removeInspectOverlay(); document.removeEventListener('keydown', onKey); }
    };
    document.addEventListener('keydown', onKey);

    scrim.addEventListener('click', () => { removeInspectOverlay(); }, { once: true });

  } catch(err) {
    console.warn('[Design Audit] Inspect error:', err);
  }
}

function buildTooltip(v, color, colorBg) {
  const tt = document.createElement('div');
  tt.style.cssText = `
    position:fixed;top:80px;right:380px;width:280px;
    background:#0E0F13;border:1px solid #353B47;
    border-radius:8px;color:#E6E8EE;
    font-family:"Inter",sans-serif;
    box-shadow:0 12px 40px rgba(0,0,0,0.6);
    overflow:hidden;z-index:2147483648;
  `;
  tt.innerHTML = `
    <div style="padding:10px 12px;border-bottom:1px solid #262A33;display:flex;align-items:center;gap:8px;">
      <div style="width:20px;height:20px;border-radius:4px;background:${colorBg};color:${color};display:flex;align-items:center;justify-content:center;flex-shrink:0;">
        <svg width="10" height="10" viewBox="0 0 16 16" fill="${color}" stroke="none"><circle cx="8" cy="8" r="3"/></svg>
      </div>
      <div style="font-size:12px;font-weight:600;flex:1;">${v.title}</div>
      <span style="font-size:9px;font-family:monospace;color:#6A7080;text-transform:uppercase;letter-spacing:0.5px;">${v.code || ''}</span>
      <button data-action="close" aria-label="Close inspect" style="width:28px;height:28px;padding:0;border-radius:4px;border:none;cursor:pointer;background:transparent;color:#9BA1AD;font-size:18px;line-height:1;display:flex;align-items:center;justify-content:center;flex-shrink:0;">×</button>
    </div>
    <div style="padding:10px 12px;font-size:12px;color:#9BA1AD;line-height:1.5;">
      Found <code style="color:#E6E8EE;font-family:monospace;font-size:11px;">${v.found}</code> but expected <code style="color:#6AD19A;font-family:monospace;font-size:11px;">${v.expected}</code>
    </div>
    <div style="padding:0 12px 10px;">
      <div style="font-size:10px;font-family:monospace;color:#6A7080;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:5px;">Suggested fix</div>
      <div id="da-fix-code" style="font-size:11px;font-family:monospace;background:#14161C;border:1px solid #262A33;border-radius:4px;padding:7px 9px;color:#E6E8EE;line-height:1.5;">
        <span style="color:#6A7080;">/* ${v.selector} */</span><br>
        <span style="color:#8A7AF4;">/* Expected: ${v.expected} */</span>
      </div>
    </div>
    <div style="display:flex;padding:8px 10px;border-top:1px solid #262A33;background:#14161C;gap:4px;">
      <button data-action="copy" style="display:flex;align-items:center;gap:5px;padding:6px 10px;background:#1A1D25;border:1px solid #262A33;border-radius:4px;color:#9BA1AD;cursor:pointer;font-family:Inter,sans-serif;font-size:11px;font-weight:500;">
        <svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><rect x="5" y="5" width="8" height="8" rx="1"/><path d="M5 10H4a1 1 0 01-1-1V4a1 1 0 011-1h5a1 1 0 011 1v1"/></svg>
        Copy fix
      </button>
      <div style="flex:1;"></div>
    </div>
  `;
  tt.addEventListener('click', (e) => {
    const action = e.target.closest('[data-action]')?.dataset.action;
    if (action === 'close') {
      removeInspectOverlay();
    } else if (action === 'copy') {
      navigator.clipboard?.writeText(`/* ${v.selector} */\n/* Expected: ${v.expected} */`);
    }
  });
  return tt;
}

function removeInspectOverlay() {
  (inspectOverlay || []).forEach(el => el?.remove());
  inspectTooltip?.remove();
  inspectOverlay = null;
  inspectTooltip = null;
}

// ─── Utilities ───────────────────────────────────────────────
function postToPanel(msg) {
  const iframe = document.getElementById('design-audit-panel');
  if (iframe?.contentWindow) {
    iframe.contentWindow.postMessage(msg, '*');
  }
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function rgbToHex(rgb) {
  if (!rgb || rgb === 'transparent' || rgb === 'rgba(0, 0, 0, 0)') return null;
  const match = rgb.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!match) return null;
  const r = parseInt(match[1]);
  const g = parseInt(match[2]);
  const b = parseInt(match[3]);
  return '#' + [r, g, b].map(x => x.toString(16).padStart(2, '0')).join('');
}

function hexToRgb(hex) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return { r, g, b };
}

function colorDistance(hex1, hex2) {
  const a = hexToRgb(hex1);
  const b = hexToRgb(hex2);
  if (!a || !b) return 999;
  return Math.sqrt(
    Math.pow(a.r - b.r, 2) +
    Math.pow(a.g - b.g, 2) +
    Math.pow(a.b - b.b, 2)
  );
}

function isInPalette(hex, palette) {
  return palette.some(p => colorDistance(hex, p) < 12);
}

function findClosestColor(hex, palette) {
  let best = null, bestDist = Infinity;
  palette.forEach(p => {
    const d = colorDistance(hex, p);
    if (d < bestDist) { bestDist = d; best = p; }
  });
  return best;
}

function getLuminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  const toLinear = c => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function getContrastRatio(hex1, hex2) {
  const l1 = getLuminance(hex1);
  const l2 = getLuminance(hex2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function isOnScale(val, scale, tolerance = 0) {
  return scale.some(s => Math.abs(val - s) <= tolerance);
}

function findClosestValue(val, scale) {
  return scale.reduce((prev, curr) =>
    Math.abs(curr - val) < Math.abs(prev - val) ? curr : prev
  );
}

function getCssSelector(el) {
  try {
    if (el.id) return `#${CSS.escape(el.id)}`;
    const tag = el.tagName.toLowerCase();
    const classes = [...el.classList].slice(0, 2).map(c => CSS.escape(c)).join('.');
    const parent = el.parentElement?.tagName?.toLowerCase();
    if (classes) return `${parent ? parent + ' > ' : ''}${tag}.${classes}`;
    return `${parent ? parent + ' > ' : ''}${tag}`;
  } catch(e) {
    return el.tagName?.toLowerCase() || 'element';
  }
}

function deduplicateViolations(violations) {
  const seen = new Set();
  return violations.filter(v => {
    const key = `${v.category}-${v.title}-${v.found}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
