"""Explicit maintainer-only operation on locally curated evidence."""

import argparse
import json
import sys

from classifier import LABELS, fit, partition
from reviewer import (
    CALIBRATED,
    HERE,
    MODES,
    PIPELINE,
    STANDARD,
    VIEWS,
    Reviewer,
    decode,
)


def train(category):
    paths = []
    rows = []
    for label in LABELS:
        folder = HERE.parents[1] / "reference-assets" / label / category
        for path in sorted(folder.glob("*.review.json")):
            if path.is_symlink() or path.stat().st_size > 20_000_000 or len(paths) >= 1024:
                raise ValueError("Unsafe review or corpus exceeds training limits.")
            r = json.loads(path.read_text())
            if r["label"] != label or r["pipeline"] != PIPELINE or r["category"] != category:
                raise ValueError("Review metadata mismatch in " + path.name)
            frames = r.pop("frames")
            if [(f["mode"], f["view"]) for f in frames] != [(m, v) for m in MODES for v in VIEWS]:
                raise ValueError("Missing paired views.")
            if [decode(f)[1] for f in frames] != r["hashes"]:
                raise ValueError("Review evidence was changed.")
            paths.append(path)
            rows.append(r)
    partition(rows, category)
    reviewer = Reviewer()
    for r, path in zip(rows, paths):
        result, features = reviewer.extract(json.loads(path.read_text()))
        if list(result["hashes"]) != r["hashes"]:
            raise ValueError("Review changed during training.")
        r["features"] = features
    model = fit(rows, category)
    CALIBRATED.mkdir(exist_ok=True)
    target = CALIBRATED / (category + ".json")
    scratch = target.with_suffix(".tmp")
    scratch.write_text(json.dumps(model, allow_nan=False))
    scratch.replace(target)
    print(
        json.dumps(
            {"category": category, "counts": model["counts"], "metrics": model["metrics"]}, indent=2
        )
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("category", choices=STANDARD["subjects"])
    try:
        train(parser.parse_args().category)
    except (KeyError, TypeError, ValueError) as exc:
        sys.exit(f"Calibration withheld. {exc}")
