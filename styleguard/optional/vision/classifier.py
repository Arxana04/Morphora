"""Offline category-specific ridge classifier with held-out threshold selection."""

import hashlib
import json
import re

import numpy as np
from reviewer import PIPELINE, STANDARD, unit

LABELS = ("rejected", "approved")
SPLITS = STANDARD["minimumPerClass"]


def valid_hash(x):
    return isinstance(x, str) and bool(re.fullmatch("[0-9a-f]{64}", x))


def partition(rows, category):
    if category not in STANDARD["subjects"]:
        raise ValueError("Unknown category.")
    groups, seen, evidence = {}, set(), set()
    parts = {key: [] for key in SPLITS}
    for r in rows:
        if r["category"] != category or r["pipeline"] != PIPELINE:
            raise ValueError("Wrong category or feature version.")
        if r["label"] not in LABELS or r["split"] not in parts:
            raise ValueError("Invalid label or split.")
        if not all(
            isinstance(r.get(k), str) and r[k].strip()
            for k in ("reviewer", "rationale", "design", "contributor")
        ):
            raise ValueError("Missing reviewer, rationale, design or contributor.")
        if not valid_hash(r["assetHash"]) or r["assetHash"] in seen:
            raise ValueError("Missing or repeated asset hash.")
        seen.add(r["assetHash"])
        if len(r["hashes"]) != 12 or not all(map(valid_hash, r["hashes"])):
            raise ValueError("Missing evidence hashes.")
        if evidence.intersection(r["hashes"]):
            raise ValueError("Repeated render in different examples.")
        evidence.update(r["hashes"])
        for key in ("design", "contributor"):
            group = key, r[key].strip().casefold()
            if groups.setdefault(group, r["split"]) != r["split"]:
                raise ValueError("Split leakage for " + key)
        parts[r["split"]].append(r)
    for split, samples in parts.items():
        for label in LABELS:
            designs = {s["design"].strip().casefold() for s in samples if s["label"] == label}
            if len(designs) < SPLITS[split]:
                raise ValueError(
                    f"{split} needs {SPLITS[split]} distinct {label} designs. Found {len(designs)}."
                )
    return parts


def quality(scores, y, threshold):
    guess = scores >= threshold
    pos, neg = y > 0, y < 0
    tp, tn = int(guess[pos].sum()), int((~guess[neg]).sum())
    a, b = tp / int(pos.sum()), tn / int(neg.sum())
    return {
        "balancedAccuracy": (a + b) / 2,
        "positiveRecall": a,
        "negativeRecall": b,
        "truePositive": tp,
        "trueNegative": tn,
        "falsePositive": int(neg.sum()) - tn,
        "falseNegative": int(pos.sum()) - tp,
    }


def fit(rows, category):
    parts = partition(rows, category)

    def arrays(split):
        values = parts[split]
        return unit([r["features"] for r in values]), np.array(
            [1 if r["label"] == "approved" else -1 for r in values]
        )

    x, y = arrays("train")
    center = x.mean(axis=0)
    z = x - center
    weights = z.T @ np.linalg.solve(z @ z.T + 0.1 * np.eye(len(z)), y - y.mean())
    offset = float(y.mean() - center @ weights)
    xc, yc = arrays("calibrate")
    scores = xc @ weights + offset
    s = np.unique(scores)
    if len(s) < 2:
        raise ValueError("Calibration scores cannot separate the classes.")
    candidates = (s[1:] + s[:-1]) / 2
    threshold = float(max(candidates, key=lambda t: quality(scores, yc, t)["balancedAccuracy"]))
    xt, yt = arrays("test")
    metrics = {
        "calibrate": quality(scores, yc, threshold),
        "test": quality(xt @ weights + offset, yt, threshold),
    }
    if any(
        m["balancedAccuracy"] < STANDARD["minBalancedAccuracy"]
        or min(m["positiveRecall"], m["negativeRecall"]) < STANDARD["minClassRecall"]
        for m in metrics.values()
    ):
        raise ValueError("Holdout quality below the configured floor. " + json.dumps(metrics))
    return {
        "pipeline": PIPELINE,
        "category": category,
        "weights": weights.tolist(),
        "offset": offset,
        "threshold": threshold,
        "metrics": metrics,
        "counts": {k: len(v) for k, v in parts.items()},
        "assets": [r["assetHash"] for r in rows],
        "hashes": [h for r in rows for h in r["hashes"]],
        "examples": [
            {"hash": r["assetHash"], "label": r["label"], "features": list(v)}
            for r, v in zip(parts["train"], x)
        ],
    }


def predict(model, report, vector):
    if model["pipeline"] != PIPELINE or model["category"] != report["category"]:
        return {"state": "incompatible"}
    if report["assetHash"] in model["assets"] or set(report["hashes"]).intersection(
        model["hashes"]
    ):
        return {"state": "known example"}
    if not all(model["counts"][k] >= n * 2 for k, n in SPLITS.items()):
        return {"state": "insufficient"}
    for split in ("calibrate", "test"):
        m = model["metrics"][split]
        if (
            m["balancedAccuracy"] < STANDARD["minBalancedAccuracy"]
            or min(m["positiveRecall"], m["negativeRecall"]) < STANDARD["minClassRecall"]
        ):
            return {"state": "insufficient"}
    nearest = {}
    for label in LABELS:
        candidates = [x for x in model["examples"] if x["label"] == label]
        nearest[label] = max(candidates, key=lambda r: vector @ r["features"])["hash"]
    margin = float(vector @ model["weights"] + model["offset"] - model["threshold"])
    if not np.isfinite(margin):
        raise ValueError("Invalid category model.")
    return {
        "state": "calibrated",
        "modelHash": hashlib.sha256(json.dumps(model, sort_keys=True).encode()).hexdigest(),
        "suggestion": "consistent" if margin >= 0 else "inspect differences",
        "nearest": nearest,
        "counts": model["counts"],
        "holdout": model["metrics"]["test"],
    }
