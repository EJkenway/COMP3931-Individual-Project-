const BACKEND_URL = "http://127.0.0.1:8002/predict";

const analyseBtn = document.getElementById("analyseBtn");
const selectAreaBtn = document.getElementById("selectAreaBtn");
const clearScreenshotBtn = document.getElementById("clearScreenshotBtn");
const manualTextEl = document.getElementById("manualText");
const statusBox = document.getElementById("status");
const resultCard = document.getElementById("resultCard");
const labelValue = document.getElementById("labelValue");
const confidenceValue = document.getElementById("confidenceValue");
const textLengthValue = document.getElementById("textLengthValue");
const probList = document.getElementById("probList");
const screenshotCard = document.getElementById("screenshotCard");
const screenshotPreview = document.getElementById("screenshotPreview");

let selectedScreenshot = "";

restoreState();

manualTextEl.addEventListener("input", () => {
  chrome.storage.local.set({ manualText: manualTextEl.value });
});

selectAreaBtn.addEventListener("click", async () => {
  setBusy(true);
  clearResult();

  try {
    const tab = await getActiveTab();
    if (!tab?.id) throw new Error("No active tab found.");

    await injectSelectionScript(tab.id);
    await sendTabMessage(tab.id, { type: "TRUTHLENS_START_SELECTION" });
    setStatus("Drag on the webpage to select an image area. Reopen this popup after selecting.");
  } catch (err) {
    console.error(err);
    setStatus(`Error: ${err.message}`);
  } finally {
    setBusy(false);
  }
});

clearScreenshotBtn.addEventListener("click", async () => {
  selectedScreenshot = "";
  await chrome.storage.local.remove("selectedScreenshot");
  screenshotCard.classList.add("hidden");
  screenshotPreview.src = "";
  setStatus("Selected image cleared.");
});

analyseBtn.addEventListener("click", async () => {
  setBusy(true);
  clearResult();

  try {
    const text = manualTextEl.value.trim();
    if (!text) throw new Error("Please enter text manually before analysis.");
    if (!selectedScreenshot) throw new Error("Please select a screenshot area before analysis.");

    setStatus(`Sending to local model (${text.length} chars)...`);
    const result = await sendToBackend(text, selectedScreenshot);

    showResult(result, text.length);
    setStatus("Analysis complete.");
  } catch (err) {
    console.error(err);
    setStatus(`Error: ${err.message}`);
  } finally {
    setBusy(false);
  }
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local") return;

  if (changes.selectedScreenshot) {
    selectedScreenshot = changes.selectedScreenshot.newValue || "";
    renderScreenshot();
    if (selectedScreenshot) setStatus("Screenshot area selected.");
  }
});

function restoreState() {
  chrome.storage.local.get(["manualText", "selectedScreenshot"], (data) => {
    if (chrome.runtime.lastError) {
      setStatus(`Error: ${chrome.runtime.lastError.message}`);
      return;
    }

    manualTextEl.value = data.manualText || "";
    selectedScreenshot = data.selectedScreenshot || "";
    renderScreenshot();
  });
}

function renderScreenshot() {
  if (!selectedScreenshot) {
    screenshotCard.classList.add("hidden");
    screenshotPreview.src = "";
    return;
  }

  screenshotPreview.src = selectedScreenshot;
  screenshotCard.classList.remove("hidden");
}

function setBusy(on) {
  analyseBtn.disabled = on;
  selectAreaBtn.disabled = on;
  clearScreenshotBtn.disabled = on;
  analyseBtn.textContent = on ? "Working..." : "Analyse Text + Selected Image";
}

function setStatus(msg) {
  statusBox.textContent = msg;
}

function clearResult() {
  resultCard.classList.add("hidden");
  labelValue.textContent = "-";
  confidenceValue.textContent = "-";
  textLengthValue.textContent = "-";
  probList.innerHTML = "";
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

function injectSelectionScript(tabId) {
  return new Promise((resolve, reject) => {
    chrome.scripting.executeScript(
      {
        target: { tabId },
        files: ["selection.js"],
      },
      () => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          resolve();
        }
      }
    );
  });
}

function sendTabMessage(tabId, message) {
  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(tabId, message, (response) => {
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

  if (!result.all_probabilities) return;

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
