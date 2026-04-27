// Show URL in preview
chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
  const tab = tabs[0];
  if (!tab) return;
  try {
    const url = new URL(tab.url);
    document.getElementById('pageHost').textContent = url.hostname;
    document.getElementById('pagePath').textContent = url.pathname;
    document.getElementById('faviconLetter').textContent = url.hostname[0].toUpperCase();
  } catch(e) {
    document.getElementById('pageHost').textContent = 'Unknown page';
  }
});

// Check stored results
chrome.storage.local.get(['auditResults', 'auditState'], (data) => {
  if (data.auditState === 'scanning') showScanning(50);
  else if (data.auditResults) showComplete(data.auditResults);
  else showDefault();
});

function showDefault() {
  document.getElementById('stateDefault').style.display = 'block';
  document.getElementById('stateScanning').style.display = 'none';
  document.getElementById('stateComplete').style.display = 'none';
}

function showScanning(pct) {
  document.getElementById('stateDefault').style.display = 'none';
  document.getElementById('stateScanning').style.display = 'block';
  document.getElementById('stateComplete').style.display = 'none';
}

function showComplete(results) {
  document.getElementById('stateDefault').style.display = 'none';
  document.getElementById('stateScanning').style.display = 'none';
  document.getElementById('stateComplete').style.display = 'block';
  const critical = results.filter(r => r.severity === 'critical').length;
  const warning = results.filter(r => r.severity === 'warning').length;
  const info = results.filter(r => r.severity === 'info').length;
  const total = results.length;
  const score = Math.max(0, Math.round(100 - critical * 5 - warning * 2 - info * 0.5));
  document.getElementById('totalIssues').textContent = total;
  document.getElementById('critCount').textContent = critical;
  document.getElementById('warnCount').textContent = warning;
  document.getElementById('infoCount').textContent = info;
  document.getElementById('scoreDisplay').innerHTML = score + '<span style="font-size:11px;color:var(--tf);">/100</span>';
  const scoreEl = document.getElementById('scoreDisplay');
  scoreEl.style.color = score > 80 ? 'var(--su)' : score > 50 ? 'var(--wa)' : 'var(--cr)';
}

// Buttons
document.getElementById('runBtn').addEventListener('click', () => {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    chrome.storage.local.set({ auditState: 'scanning', auditResults: null });
    chrome.runtime.sendMessage({ action: 'RUN_AUDIT', tabId: tabs[0].id });
    window.close();
  });
});

document.getElementById('openPanelBtn')?.addEventListener('click', () => {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    chrome.tabs.sendMessage(tabs[0].id, { action: 'OPEN_PANEL' });
    window.close();
  });
});

document.getElementById('rescanBtn')?.addEventListener('click', () => {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    chrome.storage.local.set({ auditState: 'scanning', auditResults: null });
    chrome.runtime.sendMessage({ action: 'RUN_AUDIT', tabId: tabs[0].id });
    window.close();
  });
});

document.getElementById('cancelBtn')?.addEventListener('click', () => {
  chrome.storage.local.set({ auditState: null });
  showDefault();
});
