// ─── Tokens ───────────────────────────────────────────────────────────
const T = {
  cr:'#F26A6A',crbg:'rgba(242,106,106,0.10)',
  wa:'#F2B85A',wabg:'rgba(242,184,90,0.10)',
  in:'#5AB8F2',inbg:'rgba(90,184,242,0.10)',
  su:'#6AD19A',
};

const catIcons = {
  colors: `<svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="6"/><circle cx="5.5" cy="6" r=".8" fill="currentColor" stroke="none"/><circle cx="9.5" cy="5" r=".8" fill="currentColor" stroke="none"/><circle cx="11" cy="8.5" r=".8" fill="currentColor" stroke="none"/></svg>`,
  typography: `<svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4 3h8M8 3v10M5.5 13h5"/></svg>`,
  spacing: `<svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M2 4v8M14 4v8M4 8h8"/></svg>`,
  components: `<svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2" width="5" height="5" rx=".5"/><rect x="9" y="2" width="5" height="5" rx=".5"/><rect x="2" y="9" width="5" height="5" rx=".5"/><rect x="9" y="9" width="5" height="5" rx=".5"/></svg>`,
  iconography: `<svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M3 8l3 3 7-7"/></svg>`,
};

const sevColor = { critical: T.cr, warning: T.wa, info: T.in };
const sevBg = { critical: T.crbg, warning: T.wabg, info: T.inbg };

// ─── State ────────────────────────────────────────────────────────────
let allViolations = [];
let activeTab = 'all';
let dismissedIds = new Set();
let collapsedSections = new Set();

// ─── Helpers ─────────────────────────────────────────────────────────
function showPanel(id) {
  ['panelLoading','panelMain','panelEmpty'].forEach(p => {
    const el = document.getElementById(p);
    el.style.display = 'none';
  });
  const el = document.getElementById(id);
  el.style.display = 'flex';
}

function svgArrow() {
  return `<svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M3 8h10M9 4l4 4-4 4"/></svg>`;
}

function makeSkeletons(n = 5) {
  let html = '';
  for (let i = 0; i < n; i++) {
    const op = 1 - (i * 0.12);
    html += `<div class="skel" style="opacity:${op};">
      <div class="skel-row"><div class="skel-box" style="width:18px;height:18px;border-radius:4px;"></div><div class="skel-box" style="width:120px;height:10px;border-radius:3px;margin-left:8px;"></div><div style="flex:1;"></div><div class="skel-box" style="width:24px;height:8px;border-radius:2px;"></div></div>
      <div class="skel-box" style="width:200px;height:9px;border-radius:2px;margin-top:8px;margin-left:26px;"></div>
      <div class="skel-box" style="width:70%;height:14px;border-radius:3px;margin-top:6px;margin-left:26px;"></div>
    </div>`;
  }
  return html;
}

function makeViolationCard(v, idx) {
  const color = sevColor[v.severity] || T.in;
  const bg = sevBg[v.severity] || T.inbg;
  const icon = catIcons[v.category] || catIcons.colors;
  const dismissed = dismissedIds.has(idx) ? ' dismissed' : '';
  return `
  <div class="vcard${dismissed}" data-idx="${idx}" id="vcard-${idx}" style="animation-delay:${idx*30}ms;">
    <div class="vcard-bar" style="background:${color};"></div>
    <div class="vcard-body">
      <div class="vcard-top">
        <div class="vcard-icon" style="background:${bg};color:${color};">${icon}</div>
        <div class="vcard-title">${v.title || 'Violation'}</div>
        <div class="vcard-code">${v.code || ''}</div>
      </div>
      <div class="vcard-selector">${v.selector || ''}</div>
      <div class="vcard-diff">
        <div class="diff">
          <span class="diff-before">${v.found || ''}</span>
          ${svgArrow()}
          <span class="diff-after">${v.expected || ''}</span>
        </div>
      </div>
      <div class="vcard-actions">
        <button class="card-btn" data-action="inspect" data-idx="${idx}">
          <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="3.5"/><path d="M8 1v3M8 12v3M1 8h3M12 8h3"/></svg>
          Inspect
        </button>
        <button class="card-btn" data-action="copy" data-idx="${idx}">
          <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="5" width="8" height="8" rx="1"/><path d="M5 10H4a1 1 0 01-1-1V4a1 1 0 011-1h5a1 1 0 011 1v1"/></svg>
          Copy fix
        </button>
        <div class="card-btn-spacer"></div>
        <button class="card-btn muted" data-action="dismiss" data-idx="${idx}">Dismiss</button>
      </div>
    </div>
  </div>`;
}

function renderViolations() {
  const list = document.getElementById('violList');
  const filtered = activeTab === 'all'
    ? allViolations
    : allViolations.filter(v => v.category === activeTab);

  if (filtered.length === 0) {
    list.innerHTML = `<div style="padding:32px 20px;text-align:center;color:var(--tf);font-size:12px;">No violations in this category</div>`;
    return;
  }

  const groups = { critical: [], warning: [], info: [] };
  filtered.forEach((v, i) => {
    const realIdx = allViolations.indexOf(v);
    (groups[v.severity] || groups.info).push({ v, i: realIdx });
  });

  let html = '';
  const sevLabels = { critical: 'Critical', warning: 'Warnings', info: 'Suggestions' };
  const sevCols = { critical: T.cr, warning: T.wa, info: T.in };
  Object.entries(groups).forEach(([sev, items]) => {
    if (!items.length) return;
    const isCollapsed = collapsedSections.has(sev);
    html += `<div class="section-hdr${isCollapsed ? ' collapsed' : ''}" data-sev="${sev}" style="color:${sevCols[sev]};">
      <svg width="9" height="9" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 6l5 4 5-4"/></svg>
      <span>${sevLabels[sev]}</span>
      <span style="color:var(--tf);font-weight:400;">· ${items.length}</span>
      <div class="section-line"></div>
    </div>`;
    html += `<div class="section-body${isCollapsed ? ' collapsed' : ''}" data-sev-body="${sev}">`;
    items.forEach(({ v, i }) => { html += makeViolationCard(v, i); });
    html += `</div>`;
  });

  list.innerHTML = html;
  document.getElementById('footerCount').textContent = `Showing ${filtered.filter(v => !dismissedIds.has(allViolations.indexOf(v))).length} of ${filtered.length}`;
}

function updateScore(violations) {
  const critical = violations.filter(v => v.severity === 'critical').length;
  const warning = violations.filter(v => v.severity === 'warning').length;
  const info = violations.filter(v => v.severity === 'info').length;
  const score = Math.max(0, Math.round(100 - critical * 5 - warning * 2 - info * 0.5));
  const color = score > 80 ? T.su : score > 50 ? T.wa : T.cr;
  const status = score > 80 ? 'good' : score > 50 ? 'needs work' : 'critical';

  document.getElementById('scoreVal').textContent = score;
  document.getElementById('scoreVal').style.color = color;
  document.getElementById('scoreStatus').textContent = status;
  document.getElementById('scoreStatus').style.color = color;
  document.getElementById('panelCrit').textContent = critical;
  document.getElementById('panelWarn').textContent = warning;
  document.getElementById('panelInfo').textContent = info;

  const arc = document.getElementById('scoreArc');
  const c = 2 * Math.PI * 33;
  arc.setAttribute('stroke-dashoffset', c * (1 - score / 100));
  arc.setAttribute('stroke', color);

  // Update tab counts
  const cats = ['colors','typography','spacing','components','iconography'];
  document.getElementById('tabAll').textContent = violations.length;
  cats.forEach(cat => {
    const el = document.getElementById('tab' + cat.charAt(0).toUpperCase() + cat.slice(1).replace('ography',''));
    if (el) el.textContent = violations.filter(v => v.category === cat).length;
  });
  document.getElementById('tabColors').textContent = violations.filter(v => v.category === 'colors').length;
  document.getElementById('tabType').textContent = violations.filter(v => v.category === 'typography').length;
  document.getElementById('tabSpacing').textContent = violations.filter(v => v.category === 'spacing').length;
  document.getElementById('tabComp').textContent = violations.filter(v => v.category === 'components').length;
  document.getElementById('tabIcon').textContent = violations.filter(v => v.category === 'iconography').length;
}

// ─── Actions ─────────────────────────────────────────────────────────
function dismissCard(idx) {
  dismissedIds.add(idx);
  const card = document.getElementById(`vcard-${idx}`);
  if (card) card.classList.add('dismissed');
}

function copyFix(idx) {
  const v = allViolations[idx];
  if (!v) return;
  const fix = `/* Fix for ${v.selector} */\n/* Expected: ${v.expected} */`;
  navigator.clipboard.writeText(fix).catch(() => {});
}

function inspectViolation(idx) {
  const v = allViolations[idx];
  if (!v) return;
  window.parent.postMessage({ action: 'INSPECT_ELEMENT', violation: v, idx }, '*');
}

// ─── Card action delegation (MV3 CSP forbids inline onclick) ─────────
document.getElementById('violList').addEventListener('click', (e) => {
  const hdr = e.target.closest('.section-hdr');
  if (hdr) {
    const sev = hdr.dataset.sev;
    const body = document.querySelector(`.section-body[data-sev-body="${sev}"]`);
    if (collapsedSections.has(sev)) {
      collapsedSections.delete(sev);
      hdr.classList.remove('collapsed');
      body?.classList.remove('collapsed');
    } else {
      collapsedSections.add(sev);
      hdr.classList.add('collapsed');
      body?.classList.add('collapsed');
    }
    return;
  }

  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const idx = parseInt(btn.dataset.idx, 10);
  if (Number.isNaN(idx)) return;
  switch (btn.dataset.action) {
    case 'inspect': inspectViolation(idx); break;
    case 'copy':    copyFix(idx); break;
    case 'dismiss': dismissCard(idx); break;
  }
});

// ─── Tab switching ────────────────────────────────────────────────────
document.getElementById('tabBar').addEventListener('click', (e) => {
  const tab = e.target.closest('[data-tab]');
  if (!tab) return;
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  tab.classList.add('active');
  activeTab = tab.dataset.tab;
  renderViolations();
});

// ─── Button handlers ──────────────────────────────────────────────────
['closeBtn','loadingCloseBtn','emptyCloseBtn'].forEach(id => {
  document.getElementById(id)?.addEventListener('click', () => {
    window.parent.postMessage({ action: 'CLOSE_PANEL' }, '*');
  });
});

['minimizeBtn'].forEach(id => {
  document.getElementById(id)?.addEventListener('click', () => {
    window.parent.postMessage({ action: 'MINIMIZE_PANEL' }, '*');
  });
});

['rescanPanelBtn','emptyRescanBtn'].forEach(id => {
  document.getElementById(id)?.addEventListener('click', () => {
    window.parent.postMessage({ action: 'RESCAN' }, '*');
  });
});

document.getElementById('exportBtn')?.addEventListener('click', () => {
  const data = JSON.stringify(allViolations, null, 2);
  const blob = new Blob([data], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'design-audit-report.json'; a.click();
});

// ─── Messages from content script ────────────────────────────────────
window.addEventListener('message', (e) => {
  const msg = e.data;
  if (!msg || !msg.action) return;

  if (msg.action === 'AUDIT_STARTED') {
    document.getElementById('skeletonList').innerHTML = makeSkeletons(6);
    showPanel('panelLoading');
    animateLoading();
  }

  if (msg.action === 'AUDIT_COMPLETE') {
    allViolations = msg.violations || [];
    const siteBadge = document.getElementById('mainSiteBadge');
    if (msg.host) siteBadge.textContent = msg.host;
    if (allViolations.length === 0) {
      showPanel('panelEmpty');
    } else {
      showPanel('panelMain');
      updateScore(allViolations);
      renderViolations();
    }
  }
});

// ─── Loading animation ────────────────────────────────────────────────
const stages = ['Walking DOM…','Detecting color palette…','Checking typography…','Auditing components…','Building report…'];
function animateLoading() {
  let step = 0;
  const stageEl = document.getElementById('loadingStage');
  const progEl = document.getElementById('loadingProg');
  const steps = document.querySelectorAll('.loading-step');
  const interval = setInterval(() => {
    step++;
    if (step >= 5) { clearInterval(interval); return; }
    stageEl.textContent = stages[step] || 'Building report…';
    const pct = (step / 5) * 100;
    progEl.style.width = pct + '%';
    steps.forEach((s, i) => { s.style.background = i < step ? 'var(--ac)' : 'var(--s2)'; });
  }, 800);
}

// ─── Init ─────────────────────────────────────────────────────────────
chrome.storage.local.get(['auditResults','auditState'], (data) => {
  if (data.auditState === 'scanning') {
    document.getElementById('skeletonList').innerHTML = makeSkeletons(6);
    showPanel('panelLoading');
    animateLoading();
  } else if (data.auditResults && data.auditResults.length > 0) {
    allViolations = data.auditResults;
    showPanel('panelMain');
    updateScore(allViolations);
    renderViolations();
  } else if (data.auditResults && data.auditResults.length === 0) {
    showPanel('panelEmpty');
  } else {
    showPanel('panelLoading');
  }
});
