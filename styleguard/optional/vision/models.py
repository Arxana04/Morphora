"""Pin local ONNX data. Inference never downloads anything."""

import subprocess
import tempfile
from hashlib import sha256
from pathlib import Path

HERE = Path(__file__).resolve().parent
MODELS = HERE / "models"
CLIP = "Xenova/clip-vit-base-patch32/resolve/6b7c523703ae26e39be4b03774966f8571c7f523"
DINO = "Xenova/dinov2-small/resolve/c2bb04a51fab207c420665f1946016107bffc701"
FILES = {
    "tokenizer.json": (CLIP, "f7f3b7af117d467b58374797691a6438d3e6b9e9cef800dfd5dced7f697a90cd"),
    "vision_model_quantized.onnx": (
        CLIP,
        "583fd1110a514667812fee7d684952aaf82a99b959760c8d7dca7e0ab9839299",
    ),
    "text_model_quantized.onnx": (
        CLIP,
        "73baab855d406190da9faa498cfedf65f15cf309f4cc7385b7b032e6d08e5c3a",
    ),
    "model_quantized.onnx": (
        DINO,
        "3afdc8bc63b50558d6e5770f5b799bb82455c2311183a2de43803f343a29d917",
    ),
}


def verified(path, digest):
    if not path.is_file():
        return False
    h = sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(2**20), b""):
            h.update(block)
    return h.hexdigest() == digest


def ensure(download=False):
    for name, (repo, digest) in FILES.items():
        target = MODELS / name
        if verified(target, digest):
            continue
        if not download:
            raise ValueError("Missing or changed model. Run npm run setup:vision.")
        MODELS.mkdir(exist_ok=True)
        key = "onnx/" + name if name.endswith(".onnx") else name
        with tempfile.TemporaryDirectory(dir=MODELS) as work:
            tmp = Path(work) / name
            subprocess.run(
                [
                    "curl",
                    "--fail",
                    "--location",
                    "--retry",
                    "2",
                    "--max-time",
                    "300",
                    "--proto",
                    "=https",
                    "--output",
                    str(tmp),
                    f"https://huggingface.co/{repo}/{key}",
                ],
                check=True,
            )
            if not verified(tmp, digest):
                raise ValueError("Model digest mismatch for " + name)
            tmp.replace(target)


if __name__ == "__main__":
    ensure(True)
    print("CLIP, tokenizer and DINOv2 verified.")
