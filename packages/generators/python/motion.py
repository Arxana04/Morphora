"""Text to motion for Morphora: NVIDIA Kimodo with the Qwen3-0.6B text encoder adapter.

Runs on CUDA, Apple GPUs (MPS) or the CPU. Reads weights from --models and never
goes online. Prints one JSON object per line: {"progress": 0..1, "message": "..."}.

The adapter's own loader (Apache-2.0, https://huggingface.co/ubaada/kimodo-qwen3-0.6b-adapter)
is imported from the pinned download, not copied here.
"""

import argparse
import json
import os
import sys
import tempfile
from pathlib import Path

os.environ.setdefault("PYTORCH_ENABLE_MPS_FALLBACK", "1")
os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["TRANSFORMERS_OFFLINE"] = "1"

FPS = 30


def say(progress, message):
    print(json.dumps({"progress": round(progress, 4), "message": message}), flush=True)


def pick_device(torch, wanted):
    if wanted != "auto":
        return wanted
    if torch.cuda.is_available():
        return "cuda"
    return "mps" if torch.backends.mps.is_available() else "cpu"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--models", type=Path, required=True)
    parser.add_argument("--prompt", required=True)
    parser.add_argument("--seconds", type=float, default=5)
    parser.add_argument("--steps", type=int, default=50)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--device", default="auto", choices=["auto", "cuda", "mps", "cpu"])
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()

    say(0.01, "Starting")
    # Kimodo prints progress of its own. Keep stdout for the JSON protocol.
    protocol, sys.stdout = sys.stdout, sys.stderr

    def report(progress, message):
        print(json.dumps({"progress": round(progress, 4), "message": message}), file=protocol, flush=True)

    import numpy as np
    import torch

    device = pick_device(torch, args.device)
    adapter = args.models / "ubaada" / "kimodo-qwen3-0.6b-adapter"
    backbone = args.models / "Qwen" / "Qwen3-Embedding-0.6B"
    os.environ["CHECKPOINT_DIR"] = str(args.models / "nvidia")
    sys.path.insert(0, str(adapter))
    from kimodo.model.load_model import load_model
    from kimodo.skeleton import batch_rigid_transform
    from kimodo_qwen_encoder import QwenKimodoEncoder

    report(0.05, "Reading the prompt")
    with tempfile.TemporaryDirectory() as tmp:
        # Point the adapter at the local backbone instead of a Hub id.
        config = json.loads((adapter / "config.json").read_text())
        config["base_model_name_or_path"] = str(backbone.resolve())
        (Path(tmp) / "config.json").write_text(json.dumps(config))
        (Path(tmp) / "adapter.safetensors").symlink_to((adapter / "adapter.safetensors").resolve())
        # Encoding one sentence is quick on the CPU and leaves GPU memory to the motion model.
        encoder = QwenKimodoEncoder.from_pretrained(
            tmp, device="cuda" if device == "cuda" else "cpu", quant="bf16" if device == "cuda" else None,
            dtype="float32",
        )
        embedding, length = encoder([args.prompt])
    empty, _ = encoder([""])
    del encoder

    class Cached(torch.nn.Module):
        """Kimodo asks for the prompt and, for guidance, the empty prompt."""

        def to(self, *_args, **_kwargs):
            return self

        def forward(self, text):
            single = isinstance(text, str)
            rows = [embedding[0] if t.strip() else empty[0] for t in ([text] if single else text)]
            stacked = torch.stack(rows).to(device)
            return (stacked[0], 1) if single else (stacked, [1] * len(rows))

    report(0.15, "Loading the motion model")
    # Build on the CPU first: some tables start as float64, which Apple GPUs cannot hold.
    model = load_model("Kimodo-SOMA-RP-v1.2", device="cpu", text_encoder=Cached()).float().to(device)
    model.device = device
    torch.manual_seed(args.seed)

    def progress(steps):
        steps = list(steps)
        for i, step in enumerate(steps):
            report(0.25 + 0.7 * i / max(1, len(steps)), f"Animating on {device} ({i + 1}/{len(steps)})")
            yield step

    frames = max(16, round(args.seconds * FPS))
    with torch.inference_mode():
        out = model(
            prompts=[args.prompt], num_frames=frames, num_denoising_steps=args.steps,
            post_processing=False, return_numpy=False, progress_bar=progress,
        )
    skeleton = model.output_skeleton
    local = out["local_rot_mats"][0].float().cpu()
    joints = out["posed_joints"][0].float().cpu()
    neutral = skeleton.neutral_joints.float().cpu()
    _, rotations = batch_rigid_transform(
        local, neutral[None].expand(local.shape[0], -1, -1), skeleton.joint_parents.cpu(), skeleton.root_idx
    )
    contacts = out["foot_contacts"][0].float().cpu().numpy()
    if not torch.isfinite(rotations).all() or not torch.isfinite(joints).all():
        raise RuntimeError("The model produced an invalid motion. Try another seed.")
    # Same layout as kimodo_glb.py, so clips are interchangeable with that tool.
    args.out.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(
        args.out,
        soma_global_rots=rotations.numpy().astype(np.float32),
        soma_root_pos=joints[:, 0].numpy().astype(np.float32),
        soma_hip_y=np.float32(-neutral[71, 1].item()),
        fps=np.float32(FPS),
        foot_contacts=contacts.astype(np.float32),
        joints=joints.numpy().astype(np.float32),
    )
    report(1, "Done")


if __name__ == "__main__":
    main()
