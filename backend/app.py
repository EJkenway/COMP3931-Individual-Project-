import os
import base64
import io
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from PIL import Image

from model_inference import load_model, predict_label

CHECKPOINT_PATH = os.environ.get(
    "MODEL_PATH",
    os.path.join(os.path.dirname(__file__), "clip_albef_final.pt"),
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    load_model(CHECKPOINT_PATH)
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
    text: str
    image: str  # base64 data URL: "data:image/png;base64,..."


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/predict")
def predict(data: PredictRequest):
    raw = data.image.split(",")[1] if "," in data.image else data.image
    image_bytes = base64.b64decode(raw)
    image = Image.open(io.BytesIO(image_bytes)).convert("RGB")
    return predict_label(text=data.text, image=image)
