"""Artificial numeric fixtures only exercise calibration logic. Never persisted as reviews."""

import base64
import hashlib
import unittest
from io import BytesIO

import numpy as np
from classifier import fit, partition, predict
from PIL import Image
from reviewer import PIPELINE, STANDARD, Reviewer, decode, measure


def digest(s):
    return hashlib.sha256(s.encode()).hexdigest()


def rows():
    for split, n in STANDARD["minimumPerClass"].items():
        for label in ("approved", "rejected"):
            for i in range(n):
                name = f"{label}-{i}-{split}"
                yield {
                    "assetHash": digest(name),
                    "design": name,
                    "contributor": split,
                    "category": "hair",
                    "reviewer": "unit test",
                    "rationale": "numeric regression fixture",
                    "pipeline": PIPELINE,
                    "split": split,
                    "label": label,
                    "hashes": [digest(name + str(k)) for k in range(12)],
                    "features": [1 if label == "approved" else -1, i / 50, 1],
                }


class Calibration(unittest.TestCase):
    def test_separate_holdout_and_abstention(self):
        data = list(rows())
        model = fit(data, "hair")
        test = {"category": "hair", "assetHash": digest("new"), "hashes": []}
        result = predict(model, test, np.array([1, 0, 1]))
        self.assertEqual(result["suggestion"], "consistent")
        self.assertNotIn("probability", result)
        self.assertEqual(predict(model, data[0], np.ones(3))["state"], "known example")
        self.assertEqual(
            predict(model, dict(test, category="eyes"), np.ones(3))["state"], "incompatible"
        )
        model["metrics"]["test"]["balancedAccuracy"] = 0.2
        self.assertEqual(predict(model, test, np.ones(3))["state"], "insufficient")

    def test_no_labels_no_classification(self):
        with self.assertRaises(ValueError):
            fit([], "hair")
        with self.assertRaises(ValueError):
            fit(list(rows())[:-1], "hair")

    def test_bad_generalization(self):
        data = list(rows())
        for r in data:
            if r["split"] == "test":
                r["features"][0] *= -1
        with self.assertRaisesRegex(ValueError, "Holdout"):
            fit(data, "hair")

    def test_leakage_and_wrong_category(self):
        for key in [
            "assetHash",
            "design",
            "contributor",
            "hashes",
            "category",
            "pipeline",
            "reviewer",
        ]:
            data = list(rows())
            data[-1][key] = data[0][key] if key not in ("category", "pipeline", "reviewer") else ""
            with self.subTest(key=key), self.assertRaises(ValueError):
                partition(data, "hair")


class Evidence(unittest.TestCase):
    def test_reject_partial_and_unknown(self):
        reviewer = Reviewer.__new__(Reviewer)
        for category in ("hair", "../../data"):
            with self.assertRaises(ValueError):
                reviewer.extract({"category": category, "frames": []})

    def test_dimensions_and_empty_pixels(self):
        buf = BytesIO()
        Image.new("RGBA", (128, 128)).save(buf, "PNG")
        with self.assertRaises(ValueError):
            decode({"data": "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()})
        empty = Image.new("RGBA", (512, 512))
        with self.assertRaises(ValueError):
            measure(empty, empty)

    def test_signal_responds_to_surface_detail(self):
        flat = Image.new("RGBA", (512, 512), "white")
        striped = np.asarray(flat).copy()
        striped[:, ::2, :3] = 0
        value = measure(Image.fromarray(striped), flat)
        self.assertGreater(value["fineDetail"], value["geometryDetail"])
        self.assertEqual(value["silhouetteFill"], 100)
