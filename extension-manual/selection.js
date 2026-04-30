(() => {
  if (window.truthlensManualSelector?.installed) return;

  const selector = {
    installed: true,
    active: false,
    overlay: null,
    box: null,
    tip: null,
    startX: 0,
    startY: 0,
    currentX: 0,
    currentY: 0,
  };

  window.truthlensManualSelector = selector;

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type !== "TRUTHLENS_START_SELECTION") return false;

    startSelection();
    sendResponse({ ok: true });
    return false;
  });

  function startSelection() {
    if (selector.active) cleanup();

    selector.active = true;
    selector.overlay = document.createElement("div");
    selector.overlay.id = "truthlens-selection-overlay";
    selector.overlay.style.cssText = [
      "position:fixed",
      "inset:0",
      "z-index:2147483647",
      "cursor:crosshair",
      "background:rgba(0,0,0,0.12)",
      "user-select:none",
    ].join(";");

    selector.box = document.createElement("div");
    selector.box.style.cssText = [
      "position:fixed",
      "display:none",
      "border:2px solid #10b981",
      "background:rgba(16,185,129,0.18)",
      "box-shadow:0 0 0 99999px rgba(0,0,0,0.24)",
      "pointer-events:none",
    ].join(";");

    selector.tip = document.createElement("div");
    selector.tip.textContent = "Drag to select screenshot area. Press Esc to cancel.";
    selector.tip.style.cssText = [
      "position:fixed",
      "top:16px",
      "left:50%",
      "transform:translateX(-50%)",
      "padding:8px 12px",
      "border-radius:6px",
      "background:#111827",
      "color:#fff",
      "font:13px Arial, sans-serif",
      "box-shadow:0 8px 24px rgba(0,0,0,0.25)",
      "pointer-events:none",
    ].join(";");

    selector.overlay.appendChild(selector.box);
    selector.overlay.appendChild(selector.tip);
    document.documentElement.appendChild(selector.overlay);

    selector.overlay.addEventListener("mousedown", onMouseDown, true);
    selector.overlay.addEventListener("mousemove", onMouseMove, true);
    selector.overlay.addEventListener("mouseup", onMouseUp, true);
    window.addEventListener("keydown", onKeyDown, true);
  }

  function onMouseDown(event) {
    event.preventDefault();
    event.stopPropagation();

    selector.startX = event.clientX;
    selector.startY = event.clientY;
    selector.currentX = event.clientX;
    selector.currentY = event.clientY;
    selector.box.style.display = "block";
    drawBox();
  }

  function onMouseMove(event) {
    if (selector.box.style.display !== "block") return;

    event.preventDefault();
    event.stopPropagation();

    selector.currentX = event.clientX;
    selector.currentY = event.clientY;
    drawBox();
  }

  async function onMouseUp(event) {
    if (selector.box.style.display !== "block") return;

    event.preventDefault();
    event.stopPropagation();

    selector.currentX = event.clientX;
    selector.currentY = event.clientY;
    const rect = getSelectionRect();

    if (rect.width < 8 || rect.height < 8) {
      showTip("Selection too small. Drag a larger area.");
      selector.box.style.display = "none";
      return;
    }

    showTip("Capturing selected area...");

    try {
      const response = await captureVisibleTab();
      const croppedDataUrl = await cropScreenshot(response.dataUrl, rect);
      await chrome.storage.local.set({ selectedScreenshot: croppedDataUrl });
      showTip("Selected image saved. Reopen the extension popup to analyse.");
      setTimeout(cleanup, 900);
    } catch (err) {
      console.error(err);
      showTip(`Error: ${err.message}`);
      setTimeout(cleanup, 1800);
    }
  }

  function onKeyDown(event) {
    if (event.key !== "Escape") return;

    event.preventDefault();
    event.stopPropagation();
    cleanup();
  }

  function drawBox() {
    const rect = getSelectionRect();
    selector.box.style.left = `${rect.left}px`;
    selector.box.style.top = `${rect.top}px`;
    selector.box.style.width = `${rect.width}px`;
    selector.box.style.height = `${rect.height}px`;
  }

  function getSelectionRect() {
    const left = Math.min(selector.startX, selector.currentX);
    const top = Math.min(selector.startY, selector.currentY);
    const right = Math.max(selector.startX, selector.currentX);
    const bottom = Math.max(selector.startY, selector.currentY);

    return {
      left: clamp(left, 0, window.innerWidth),
      top: clamp(top, 0, window.innerHeight),
      width: clamp(right, 0, window.innerWidth) - clamp(left, 0, window.innerWidth),
      height: clamp(bottom, 0, window.innerHeight) - clamp(top, 0, window.innerHeight),
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
    };
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function showTip(message) {
    selector.tip.textContent = message;
  }

  function captureVisibleTab() {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage({ type: "TRUTHLENS_CAPTURE_VISIBLE_TAB" }, (response) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else if (response?.error) {
          reject(new Error(response.error));
        } else {
          resolve(response);
        }
      });
    });
  }

  async function cropScreenshot(dataUrl, rect) {
    const image = await loadImage(dataUrl);
    const scaleX = image.naturalWidth / rect.viewportWidth;
    const scaleY = image.naturalHeight / rect.viewportHeight;

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(rect.width * scaleX));
    canvas.height = Math.max(1, Math.round(rect.height * scaleY));

    const ctx = canvas.getContext("2d");
    ctx.drawImage(
      image,
      Math.round(rect.left * scaleX),
      Math.round(rect.top * scaleY),
      canvas.width,
      canvas.height,
      0,
      0,
      canvas.width,
      canvas.height
    );

    return canvas.toDataURL("image/png");
  }

  function loadImage(dataUrl) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Failed to load captured screenshot."));
      image.src = dataUrl;
    });
  }

  function cleanup() {
    selector.active = false;
    if (selector.overlay) selector.overlay.remove();
    selector.overlay = null;
    selector.box = null;
    selector.tip = null;
    window.removeEventListener("keydown", onKeyDown, true);
  }
})();
