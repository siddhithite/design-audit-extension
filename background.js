chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.action !== 'RUN_AUDIT') return;

  const tabId = msg.tabId;

  chrome.tabs.sendMessage(tabId, { action: 'START_AUDIT' }, () => {
    if (chrome.runtime.lastError) {
      chrome.scripting.executeScript(
        { target: { tabId }, files: ['content.js'] },
        () => {
          if (chrome.runtime.lastError) return;
          chrome.tabs.sendMessage(tabId, { action: 'START_AUDIT' });
        }
      );
    }
  });
});
