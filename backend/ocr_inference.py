import numpy as np
from PIL import Image
import easyocr

_reader = None


def load_ocr():
    global _reader
    # gpu=False: CPU inference, stable on macOS; fast enough for single images
    _reader = easyocr.Reader(["en"], gpu=False)
    print("[ocr] EasyOCR loaded")


def extract_text_from_image(image: Image.Image, confidence_threshold: float = 0.4) -> str:
    if _reader is None:
        raise RuntimeError("OCR not loaded. Call load_ocr() first.")

    img_array = np.array(image)
    results = _reader.readtext(img_array)

    # results: list of ([bbox], text, confidence)
    texts = [text for (_, text, conf) in results if conf >= confidence_threshold]
    return " ".join(texts)
