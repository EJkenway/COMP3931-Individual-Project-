import os
import base64
import io
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from PIL import Image

from model_inference import load_model, predict_label
from ocr_inference import load_ocr, extract_text_from_image

CHECKPOINT_PATH = os.environ.get(
    "MODEL_PATH",
    os.path.join(os.path.dirname(__file__), "clip_albef_final.pt"),
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    load_model(CHECKPOINT_PATH)
    load_ocr()
    yield


app = FastAPI(lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class PredictRequest(BaseModel):
    image: str  # base64 data URL


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/predict")
def predict(data: PredictRequest):
    raw = data.image.split(",")[1] if "," in data.image else data.image
    image_bytes = base64.b64decode(raw)
    image = Image.open(io.BytesIO(image_bytes)).convert("RGB")

    ocr_text = extract_text_from_image(image)

    result = predict_label(text=ocr_text, image=image)
    result["ocr_text"] = ocr_text
    return result
