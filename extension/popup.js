const BACKEND_URL = "http://127.0.0.1:8000/predict";

const analyseBtn      = document.getElementById("analyseBtn");
const statusBox       = document.getElementById("status");
const resultCard      = document.getElementById("resultCard");
const labelValue      = document.getElementById("labelValue");
const confidenceValue = document.getElementById("confidenceValue");
const textLengthValue = document.getElementById("textLengthValue");
const probList        = document.getElementById("probList");
const screenshotCard  = document.getElementById("screenshotCard");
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

    setStatus("Extracting page text...");
    const pageText = await extractPageText(tab.id);

    screenshotPreview.src = imageDataUrl;
    screenshotCard.classList.remove("hidden");

    setStatus(`Sending to local model (${pageText.length} chars)...`);
    const result = await sendToBackend(pageText, imageDataUrl);

    showResult(result, pageText.length);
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
  screenshotCard.classList.add("hidden");
  labelValue.textContent = "-";
  confidenceValue.textContent = "-";
  textLengthValue.textContent = "-";
  probList.innerHTML = "";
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

function extractPageText(tabId) {
  return new Promise((resolve, reject) => {
    chrome.scripting.executeScript(
      {
        target: { tabId },
        func: () => {
          const title = document.title || "";
          const candidates = [
            document.querySelector("article"),
            document.querySelector("main"),
            document.querySelector("[role='main']"),
          ];
          const node = candidates.find(Boolean);
          const body = node
            ? node.innerText
            : document.body
              ? document.body.innerText
              : "";
          return (title + "\n\n" + body).replace(/\s+/g, " ").trim();
        },
      },
      (results) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          resolve(results?.[0]?.result || "");
        }
      }
    );
  });
}

async function sendToBackend(text, imageDataUrl) {
  const response = await fetch(BACKEND_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, image: imageDataUrl }),
  });

  if (!response.ok) {
    const msg = await response.text();
    throw new Error(`Backend error ${response.status}: ${msg}`);
  }

  return response.json();
}

function showResult(result, textLength) {
  resultCard.classList.remove("hidden");
  labelValue.textContent = result.label ?? "Unknown";
  confidenceValue.textContent =
    result.confidence != null
      ? `${(result.confidence * 100).toFixed(2)}%`
      : "N/A";
  textLengthValue.textContent = `${textLength} characters`;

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
}
