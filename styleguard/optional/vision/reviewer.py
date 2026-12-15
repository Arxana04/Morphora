"""Local six-view inference. Only human-labeled category models can suggest a class."""

import base64
import json
import sys
from hashlib import sha256
from io import BytesIO

import numpy as np
import onnxruntime as ort
from models import FILES, HERE, MODELS, ensure
from PIL import Image
from tokenizers import Tokenizer

STANDARD = json.loads((HERE.parents[1] / "standards/visual.standard.json").read_text())
VIEWS = ("Front", "Left", "Right", "Back", "Front left", "Front right")
MODES = ("Production", "Geometry")
PIPELINE = sha256(json.dumps([STANDARD, FILES], sort_keys=True).encode()).hexdigest()
CALIBRATED = HERE / "calibrated"
Image.MAX_IMAGE_PIXELS = 512 * 512


def unit(x):
    x = np.asarray(x, dtype=np.float64)
    n = np.linalg.norm(x, axis=-1, keepdims=True)
    if np.any(n < 1e-10) or not np.all(np.isfinite(n)):
        raise ValueError("Invalid visual feature vector.")
    return x / n


def decode(frame):
    prefix = "data:image/png;base64,"
    data = frame["data"]
    if not isinstance(data, str) or not data.startswith(prefix) or len(data) > 1600000:
        raise ValueError("Expected a bounded PNG.")
    raw = base64.b64decode(data[len(prefix) :], validate=True)
    with Image.open(BytesIO(raw), formats=["PNG"]) as image:
        if image.size != (512, 512) or image.mode != "RGBA" or getattr(image, "is_animated", False):
            raise ValueError("Expected a 512 px isolated RGBA render.")
        image.load()
        return image.copy(), sha256(raw).hexdigest()


def measure(production, geometry):
    # Geometry includes backfaces. Production respects the actual material and alpha.
    mask = np.asarray(geometry)[:, :, 3] >= 128
    visible = np.asarray(production)[:, :, 3] >= 128
    y, x = np.nonzero(mask)
    if len(x) < 64 or visible.sum() < 64:
        raise ValueError("Insufficient visible pixels in one or more isolated views.")
    w, h = int(np.ptp(x)) + 1, int(np.ptp(y)) + 1
    interior = visible & mask
    interior = (
        interior[1:-1, 1:-1]
        & interior[1:-1, :-2]
        & interior[1:-1, 2:]
        & interior[:-2, 1:-1]
        & interior[2:, 1:-1]
    )
    if interior.sum() < 24:
        raise ValueError("Insufficient interior pixels for texture analysis.")

    def detail(image):
        z = np.asarray(image.convert("L"), dtype=np.float32)
        diff = z[1:-1, 1:-1] - (z[1:-1, :-2] + z[1:-1, 2:] + z[:-2, 1:-1] + z[2:, 1:-1]) / 4
        return round(float(np.mean(np.abs(diff[interior]) >= 6) * 100), 3)

    gray = np.asarray(production.convert("L"))[visible]
    return {
        "width": w,
        "height": h,
        "silhouetteFill": round(len(x) * 100 / (w * h), 2),
        "fineDetail": detail(production),
        "geometryDetail": detail(geometry),
        "toneRange": round(float(np.percentile(gray, 95) - np.percentile(gray, 5)), 2),
        "brightPixels": round(float(np.mean(gray >= 245) * 100), 2),
        "visiblePixels": int(visible.sum()),
    }


def inputs(image):
    # Fit the full visible object inside the center crop. Keep original RGB for measurement.
    bounds = image.getchannel("A").getbbox()
    obj = image.crop(bounds)
    side = int(np.ceil(max(obj.size) * 1.20))
    square = Image.new("RGB", (side, side), (128, 128, 128))
    square.paste(obj, ((side - obj.width) // 2, (side - obj.height) // 2), obj.getchannel("A"))

    def pixels(im, mean, std):
        x = np.asarray(im, dtype=np.float32) / 255
        return ((x - mean) / std).transpose(2, 0, 1).astype("float32")

    clip = square.resize((224, 224), Image.Resampling.BICUBIC)
    dino = square.resize((256, 256), Image.Resampling.BICUBIC).crop((16, 16, 240, 240))
    return (
        pixels(clip, [0.48145466, 0.4578275, 0.40821073], [0.26862954, 0.26130258, 0.27577711]),
        pixels(dino, [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
    )


class Reviewer:
    def __init__(self):
        ensure()
        opts = ort.SessionOptions()
        opts.intra_op_num_threads = 3
        opts.inter_op_num_threads = 1

        def load(name):
            return ort.InferenceSession(
                str(MODELS / name), opts, providers=["CPUExecutionProvider"]
            )

        self.clip = load("vision_model_quantized.onnx")
        self.text = load("text_model_quantized.onnx")
        self.dino = load("model_quantized.onnx")
        self.tokenizer = Tokenizer.from_file(str(MODELS / "tokenizer.json"))
        self.prompts = {}

    def texts(self, category):
        if category not in self.prompts:
            subject = STANDARD["subjects"][category]
            rows = []
            for template in STANDARD["prompts"].values():
                ids = self.tokenizer.encode(template.format(subject=subject)).ids
                rows.append(
                    self.text.run(None, {"input_ids": np.asarray([ids], dtype=np.int64)})[0][0]
                )
            self.prompts[category] = unit(rows)
        return self.prompts[category]

    def extract(self, payload):
        category = payload["category"]
        if category not in STANDARD["subjects"]:
            raise ValueError("Unknown category.")
        frames = payload["frames"]
        if [(f["mode"], f["view"]) for f in frames] != [(m, v) for m in MODES for v in VIEWS]:
            raise ValueError("Expected six ordered production and geometry pairs.")
        pairs = [decode(f) for f in frames]
        images, hashes = zip(*pairs)
        rows = [{"view": v, **measure(images[i], images[i + 6])} for i, v in enumerate(VIEWS)]
        clip, dino = [], []
        for image in images[:6]:
            c, d = inputs(image)
            clip.append(self.clip.run(None, {"pixel_values": c[None]})[0][0])
            dino.append(self.dino.run(None, {"pixel_values": d[None]})[0][0, 0])
        clip, dino = unit(clip), unit(dino)
        labels = list(STANDARD["prompts"])
        matches = np.argmax(clip @ self.texts(category).T, axis=1)
        for i, row in enumerate(rows):
            row["prompt"] = labels[matches[i]]
        # Treat angular differences as useful inspection cues, never a defect.
        distinct = int(np.argmin(dino @ unit(dino.mean(axis=0))))
        detail = max(rows, key=lambda r: r["fineDetail"] - r["geometryDetail"])
        result = {
            "pipeline": PIPELINE,
            "models": ["CLIP ViT-B/32", "DINOv2 Small"],
            "category": category,
            "assetHash": payload["assetHash"],
            "preset": payload["preset"],
            "views": rows,
            "hashes": hashes,
            "distinctView": VIEWS[distinct],
            "detailView": detail["view"],
            "prompts": {
                k: t.format(subject=STANDARD["subjects"][category])
                for k, t in STANDARD["prompts"].items()
            },
        }
        # Avoid feeding absolute silhouette width, length, color or identity to the classifier.
        vector = unit(np.concatenate([unit(clip.mean(axis=0)), unit(dino.mean(axis=0))]))
        return result, vector

    def review(self, payload):
        report, features = self.extract(payload)
        file = CALIBRATED / (report["category"] + ".json")
        report["calibration"] = {"state": "missing"}
        if file.exists():
            from classifier import predict

            report["calibration"] = predict(json.loads(file.read_text()), report, features)
        return report


if __name__ == "__main__":
    try:
        payload = json.load(sys.stdin)
        print(json.dumps(Reviewer().review(payload), allow_nan=False))
    except ValueError as exc:
        print(json.dumps({"error": str(exc)[:200]}))
