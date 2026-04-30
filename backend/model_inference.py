import torch
import torch.nn as nn
import torch.nn.functional as F
from PIL import Image
import open_clip


def get_device() -> str:
    if torch.cuda.is_available():
        return "cuda"
    if torch.backends.mps.is_available():
        return "mps"
    return "cpu"


# Must match training script exactly
class CLIP_ALBEF_Style(nn.Module):
    def __init__(self, clip_model, emb_dim: int, hidden_dim: int = 512, num_classes: int = 6):
        super().__init__()
        self.clip_model = clip_model
        self.emb_dim = emb_dim
        fusion_dim = emb_dim * 4 + 2
        self.fusion = nn.Sequential(
            nn.Linear(fusion_dim, hidden_dim),
            nn.LayerNorm(hidden_dim),
            nn.GELU(),
            nn.Dropout(0.2),
            nn.Linear(hidden_dim, hidden_dim),
            nn.LayerNorm(hidden_dim),
            nn.GELU(),
            nn.Dropout(0.2),
        )
        self.task_head = nn.Linear(hidden_dim, num_classes)
        self.itm_head = nn.Linear(hidden_dim, 2)

    def encode(self, images, text_tokens):
        image_feat = self.clip_model.encode_image(images)
        text_feat = self.clip_model.encode_text(text_tokens)
        return F.normalize(image_feat, dim=-1), F.normalize(text_feat, dim=-1)

    def build_fusion_feature(self, v, t, has_img):
        cos = torch.sum(v * t, dim=-1, keepdim=True)
        has_img = has_img.view(-1, 1)
        return torch.cat([v, t, torch.abs(v - t), v * t, cos, has_img], dim=-1)

    def forward(self, images, text_tokens, has_img):
        v, t = self.encode(images, text_tokens)
        u = self.build_fusion_feature(v, t, has_img)
        z = self.fusion(u)
        return {"v": v, "t": t, "z": z, "task_logits": self.task_head(z)}

    def forward_itm(self, v, t, has_img):
        u = self.build_fusion_feature(v, t, has_img)
        z = self.fusion(u)
        return self.itm_head(z)


LABEL_MAP = {
    0: "true",
    1: "satire/parody",
    2: "misleading content",
    3: "imposter content",
    4: "false connection",
    5: "manipulated content",
}

_model = None
_preprocess = None
_tokenizer = None
_device = None


def load_model(checkpoint_path: str):
    global _model, _preprocess, _tokenizer, _device

    _device = get_device()
    print(f"[inference] device = {_device}")

    ckpt = torch.load(checkpoint_path, map_location=_device, weights_only=False)
    model_name = ckpt.get("model_name", "ViT-B-32")
    pretrained = ckpt.get("pretrained", "openai")
    emb_dim = ckpt["emb_dim"]
    num_classes = ckpt.get("num_classes", 6)

    clip_model, _, preprocess = open_clip.create_model_and_transforms(
        model_name, pretrained=pretrained
    )
    tokenizer = open_clip.get_tokenizer(model_name)
    clip_model = clip_model.to(_device)

    model = CLIP_ALBEF_Style(
        clip_model=clip_model,
        emb_dim=emb_dim,
        hidden_dim=512,
        num_classes=num_classes,
    ).to(_device)

    model.load_state_dict(ckpt["model_state"])
    model.eval()

    _model = model
    _preprocess = preprocess
    _tokenizer = tokenizer
    print(f"[inference] loaded, best_macro_f1={ckpt.get('best_macro_f1', 'N/A'):.4f}")


@torch.no_grad()
def predict_label(text: str, image: Image.Image) -> dict:
    if _model is None:
        raise RuntimeError("Model not loaded. Call load_model() first.")

    image_tensor = _preprocess(image).unsqueeze(0).to(_device)
    text_tokens = _tokenizer([text]).to(_device)
    has_img = torch.tensor([[1.0]], dtype=torch.float32, device=_device)

    out = _model(image_tensor, text_tokens, has_img)
    probs = F.softmax(out["task_logits"], dim=-1)[0]
    pred_idx = int(probs.argmax().item())
    confidence = float(probs[pred_idx].item())

    return {
        "label": LABEL_MAP[pred_idx],
        "label_id": pred_idx,
        "confidence": round(confidence, 4),
        "all_probabilities": {
            LABEL_MAP[i]: round(float(probs[i].item()), 4)
            for i in range(len(probs))
        },
    }
