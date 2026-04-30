const BACKEND_URL = "http://127.0.0.1:8001/predict";

const analyseBtn        = document.getElementById("analyseBtn");
const statusBox         = document.getElementById("status");
const resultCard        = document.getElementById("resultCard");
const labelValue        = document.getElementById("labelValue");
const confidenceValue   = document.getElementById("confidenceValue");
const probList          = document.getElementById("probList");
const ocrCard           = document.getElementById("ocrCard");
const ocrTextEl         = document.getElementById("ocrText");
const screenshotCard    = document.getElementById("screenshotCard");
const screenshotPreview = document.getElementById("screenshotPreview");

analyseBtn.addEventListener("click", async () => {
  setLoading(true);
  clearResult();

  try {
    setStatus("Getting active tab...");
    const tab = await getActiveTab();
    if (!tab || !tab.id) throw new Error("No active tab found.");

    setStatus("Capturing screenshot...");
    const imageDataUrl = await captureVisibleTab();

    screenshotPreview.src = imageDataUrl;
    screenshotCard.classList.remove("hidden");

    setStatus("Sending to backend for OCR + model inference...");
    const result = await sendToBackend(imageDataUrl);

    showResult(result);
    setStatus("Analysis complete.");

  } catch (err) {
    console.error(err);
    setStatus(`Error: ${err.message}`);
  } finally {
    setLoading(false);
  }
});

function setLoading(on) {
  analyseBtn.disabled = on;
  analyseBtn.textContent = on ? "Analysing..." : "Analyse Current Page";
}

function setStatus(msg) {
  statusBox.textContent = msg;
}

function clearResult() {
  resultCard.classList.add("hidden");
  ocrCard.classList.add("hidden");
  screenshotCard.classList.add("hidden");
  labelValue.textContent = "-";
  confidenceValue.textContent = "-";
  probList.innerHTML = "";
  ocrTextEl.textContent = "";
  screenshotPreview.src = "";
}

function getActiveTab() {
  return new Promise((resolve, reject) => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      } else {
        resolve(tabs[0]);
      }
    });
  });
}

function captureVisibleTab() {
  return new Promise((resolve, reject) => {
    chrome.tabs.captureVisibleTab(null, { format: "png" }, (dataUrl) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      } else if (!dataUrl) {
        reject(new Error("Failed to capture screenshot."));
      } else {
        resolve(dataUrl);
      }
    });
  });
}

async function sendToBackend(imageDataUrl) {
  const response = await fetch(BACKEND_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ image: imageDataUrl }),
  });

  if (!response.ok) {
    const msg = await response.text();
    throw new Error(`Backend error ${response.status}: ${msg}`);
  }

  return response.json();
}

function showResult(result) {
  resultCard.classList.remove("hidden");
  labelValue.textContent = result.label ?? "Unknown";
  confidenceValue.textContent =
    result.confidence != null
      ? `${(result.confidence * 100).toFixed(2)}%`
      : "N/A";

  if (result.all_probabilities) {
    probList.innerHTML = "";
    const entries = Object.entries(result.all_probabilities).sort(
      ([, a], [, b]) => b - a
    );
    for (const [lbl, prob] of entries) {
      const pct = (prob * 100).toFixed(1);
      const row = document.createElement("div");
      row.innerHTML = `
        <div class="prob-row">
          <span>${lbl}</span><span>${pct}%</span>
        </div>
        <div class="prob-bar-wrap">
          <div class="prob-bar" style="width:${pct}%"></div>
        </div>`;
      probList.appendChild(row);
    }
  }

  if (result.ocr_text) {
    ocrCard.classList.remove("hidden");
    // Show first 500 chars to avoid an enormous text box
    const preview = result.ocr_text.length > 500
      ? result.ocr_text.slice(0, 500) + "…"
      : result.ocr_text;
    ocrTextEl.textContent = preview || "(no text detected)";
  }
}
