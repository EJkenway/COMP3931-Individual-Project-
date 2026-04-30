chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== "TRUTHLENS_CAPTURE_VISIBLE_TAB") return false;

  chrome.tabs.captureVisibleTab(null, { format: "png" }, (dataUrl) => {
    if (chrome.runtime.lastError) {
      sendResponse({ error: chrome.runtime.lastError.message });
      return;
    }

    if (!dataUrl) {
      sendResponse({ error: "Failed to capture screenshot." });
      return;
    }

    sendResponse({ dataUrl });
  });

  return true;
});
