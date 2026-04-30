# TruthLens — Multimodal Misinformation Detection Prototype

TruthLens is a local, multimodal misinformation detection system. It consists of a FastAPI backend and three matching browser extension prototypes. The backend loads a CLIP + ALBEF-style six-way classifier (`clip_albef_final.pt`) and performs joint inference over a `(text, image)` pair. The extensions provide three different ways for the user to feed inputs into the model (automatic / OCR / manual).

**Six output classes:**
`true`, `satire/parody`, `misleading content`, `imposter content`, `false connection`, `manipulated content`.

---

## 1. Repository Layout

```
app/
├── backend/
│   ├── app.py                 # Port 8000, paired with extension/         auto-extracts page text + screenshot
│   ├── app_ocr.py             # Port 8001, paired with extension-ocr/     OCR-extracts text from screenshot
│   ├── app_manual.py          # Port 8002, paired with extension-manual/  user-typed text + region screenshot
│   ├── model_inference.py     # CLIP + ALBEF-style 6-way classifier loader / inference
│   ├── ocr_inference.py       # EasyOCR text recognition
│   └── clip_albef_final.pt    # Trained model checkpoint (must be present)
├── extension/                 # Extension A — fully automatic (screenshot + page text)
├── extension-ocr/             # Extension B — OCR (screenshot + OCR-extracted text)
├── extension-manual/          # Extension C — manual (user text + selected screenshot region)
├── environment.yml            # One-shot Conda environment
└── README.md
```

---

## 2. Requirements

- **OS:** macOS (verified on Apple Silicon / Darwin 25). Linux and Windows should also work.
- **Python:** 3.10
- **Browser:** Chrome / Edge / any Chromium-based browser with Manifest V3 support
- **Hardware:** CPU is sufficient. NVIDIA CUDA or Apple MPS is auto-detected and used when available (see [model_inference.py:8-13](backend/model_inference.py#L8-L13)).

### 2.1 Python Dependencies

| Package | Purpose |
| --- | --- |
| `torch`, `torchvision` | Inference backend |
| `open_clip_torch` | CLIP backbone + tokenizer |
| `fastapi`, `uvicorn[standard]` | Local inference server |
| `pydantic` | Request body validation |
| `Pillow`, `numpy` | Image handling |
| `easyocr` | Required only by `app_ocr.py`; runs on CPU |

The full list lives in [environment.yml](environment.yml).

---

## 3. Installation

### 3.1 Option A — Conda (recommended)

```bash
cd /path/to/app
conda env create -f environment.yml
conda activate truthlens
```

### 3.2 Option B — venv + pip

```bash
cd /path/to/app
python3.10 -m venv .venv
source .venv/bin/activate           # Windows: .venv\Scripts\activate

pip install --upgrade pip
pip install \
  "torch>=2.1" torchvision \
  "fastapi>=0.110" "uvicorn[standard]>=0.27" "pydantic>=2.5" \
  "open_clip_torch>=2.24" \
  pillow numpy easyocr python-multipart
```

### 3.3 Model Checkpoint

The trained checkpoint exceeds GitHub's file-size limit, so it is **not** included in this repository. It is hosted on the University of Leeds OneDrive and is accessible only with a Leeds account:

**Download:** [clip_albef_final.pt (Leeds OneDrive — internal access only)](https://leeds365-my.sharepoint.com/:u:/g/personal/sc222yz_leeds_ac_uk/IQC1DtRHoqBsR7xrljjuDjSCAdyNNBgZwFEpCf9LXcI3tzo?e=fCET25)

After downloading, place the file at:

```
app/backend/clip_albef_final.pt
```

i.e. directly inside the [backend/](backend/) folder, alongside `app.py` / `model_inference.py`. Keep the filename as `clip_albef_final.pt` — the three backends look for that exact name (see [app.py:15](backend/app.py#L15), [app_ocr.py:16](backend/app_ocr.py#L16), [app_manual.py:15](backend/app_manual.py#L15)).

To load the checkpoint from a different location, override the default path with an environment variable:

```bash
export MODEL_PATH=/absolute/path/to/clip_albef_final.pt
```

> The first time you run `app_ocr.py`, EasyOCR will download its English recognition model (a few tens of MB). An internet connection is required for that first run.

---

## 4. Starting the Backend

Each extension talks to its own port. Start only the ones you need — they don't have to run simultaneously.

```bash
cd backend

# Extension A (default): screenshot + page text
uvicorn app:app        --host 127.0.0.1 --port 8000 --reload

# Extension B (OCR): screenshot + OCR-extracted text
uvicorn app_ocr:app    --host 127.0.0.1 --port 8001 --reload

# Extension C (Manual): user-typed text + selected region screenshot
uvicorn app_manual:app --host 127.0.0.1 --port 8002 --reload
```

When the server is up, `http://127.0.0.1:<port>/health` should return `{"status":"ok"}`.

---

## 5. Loading the Browser Extensions

In Chrome (the procedure is identical for all three extensions):

1. Open `chrome://extensions/`.
2. Enable **Developer mode** in the top-right corner.
3. Click **Load unpacked**.
4. Pick one of the following directories:
   - [extension/](extension/) → TruthLens Prototype (port 8000)
   - [extension-ocr/](extension-ocr/) → TruthLens OCR Prototype (port 8001)
   - [extension-manual/](extension-manual/) → TruthLens Manual Prototype (port 8002)
5. Click the corresponding toolbar icon to open its popup.

> All three extensions can be installed at once and run independently, as long as their respective backends are listening on the matching ports.

---

## 6. User Manual for the Three Extensions

### 6.1 Extension A — TruthLens Prototype (Automatic)

**Folder:** [extension/](extension/) ｜ **Backend:** `app.py` (port 8000)

The simplest one-click flow. The extension automatically grabs the visible region of the page as a screenshot and extracts the body text from the DOM, then submits both to the model.

**Steps:**

1. Start the backend: `uvicorn app:app --port 8000 --reload`
2. Open any target webpage (news article, social media post, etc.).
3. Click the **TruthLens** icon in the toolbar.
4. In the popup, click **Analyse Current Page**.
5. After roughly 1–3 seconds, the popup shows:
   - **Label** — predicted class
   - **Confidence** — top-1 probability
   - **Text Length** — number of characters extracted from the page
   - **All Probabilities** — full distribution over all 6 classes (with bars)
   - A preview of the captured screenshot

**When to use:** when you want a fast, no-input verdict.

**Limitations:** if the page DOM is complex, or the actual content is mostly inside images (e.g., image-only news), automatic text extraction may miss the relevant text. Switch to OCR or Manual in that case.

---

### 6.2 Extension B — TruthLens OCR Prototype (OCR Mode)

**Folder:** [extension-ocr/](extension-ocr/) ｜ **Backend:** `app_ocr.py` (port 8001)

Designed for pages where the meaningful text lives inside images (screenshots, posters, social cards). The extension only sends the screenshot; the backend runs EasyOCR to recover text.

**Steps:**

1. Start the backend: `uvicorn app_ocr:app --port 8001 --reload`
2. Open the target webpage.
3. Click the **TruthLens OCR** toolbar icon.
4. Click **Analyse Current Page**.
5. The result panel shows:
   - **Label / Confidence / All Probabilities**
   - **OCR Extracted Text** — what EasyOCR recovered from the screenshot
   - **Captured Screenshot** — preview

**When to use:** pages with high visual text density and unreliable HTML text.

**Notes:**
- English-only recognition (`easyocr.Reader(["en"])`, see [ocr_inference.py:11](backend/ocr_inference.py#L11)).
- OCR confidence threshold defaults to `0.4`; tokens below that are dropped (see [ocr_inference.py:15](backend/ocr_inference.py#L15)).
- The first run downloads the OCR model and requires internet.

---

### 6.3 Extension C — TruthLens Manual Prototype (Manual Mode)

**Folder:** [extension-manual/](extension-manual/) ｜ **Backend:** `app_manual.py` (port 8002)

The most flexible mode. The user controls exactly what text and what image region the model sees.

**Steps:**

1. Start the backend: `uvicorn app_manual:app --port 8002 --reload`
2. Open the target webpage.
3. Click the **TruthLens Manual** toolbar icon.
4. Paste or type the claim text into the **Text for analysis** box.
5. Click **Select Screenshot Area** — the popup closes; drag a rectangle on the page to crop the region you care about; release to confirm.
6. The popup reopens automatically and previews the selected region. If you're not happy, click **Clear Selected Image** and reselect.
7. Click **Analyse Text + Selected Image**.
8. The result panel shows the same fields as Extension A: Label, Confidence, Text Length, All Probabilities.

**When to use:**
- You want to exclude unrelated page elements (ads, navigation, comments) and analyse a specific text + companion image.
- The text and image don't share the same DOM node and need to be paired by hand.
- For research / annotation, where full control over the input is necessary.

---

## 7. API Quick Reference (Calling the Backend Directly)

All endpoints accept `POST /predict` and return JSON.

### 7.1 `app.py` / `app_manual.py` (ports 8000 / 8002)

```bash
curl -X POST http://127.0.0.1:8000/predict \
  -H "Content-Type: application/json" \
  -d '{
    "text": "Your claim text here",
    "image": "data:image/png;base64,iVBORw0KGgo..."
  }'
```

### 7.2 `app_ocr.py` (port 8001)

Image only — the text is recovered server-side via OCR:

```bash
curl -X POST http://127.0.0.1:8001/predict \
  -H "Content-Type: application/json" \
  -d '{ "image": "data:image/png;base64,iVBORw0KGgo..." }'
```

### 7.3 Sample Response

```json
{
  "label": "misleading content",
  "label_id": 2,
  "confidence": 0.7421,
  "all_probabilities": {
    "true": 0.0312,
    "satire/parody": 0.0508,
    "misleading content": 0.7421,
    "imposter content": 0.0623,
    "false connection": 0.0801,
    "manipulated content": 0.0335
  }
}
```

The OCR variant additionally returns `"ocr_text": "..."`.

---

## 8. Troubleshooting

| Symptom | What to check |
| --- | --- |
| Popup shows `Failed to fetch` / `ERR_CONNECTION_REFUSED` | The matching backend isn't running, or the port doesn't match `host_permissions` in the extension's `manifest.json` |
| `FileNotFoundError: clip_albef_final.pt` at startup | Checkpoint missing from `backend/`, or `MODEL_PATH` points to a non-existent file |
| Long pause before `[ocr] EasyOCR loaded` | First-run OCR model download — needs internet; just wait |
| Slow inference | Look at the `[inference] device = ...` line. 1–3 s per request on CPU is normal; CUDA / MPS is faster |
| `chrome.tabs.captureVisibleTab` fails | Some restricted pages (`chrome://`, the Web Store, etc.) disallow capture — use a regular page |

---

## 9. Stopping the Services

`Ctrl + C` in the uvicorn terminal stops the backend. The extensions can stay installed and be disabled from `chrome://extensions/` whenever you don't need them.
