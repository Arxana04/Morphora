"""Compare horizontal triangle sections in the unscaled authoring space."""

import json
import numpy as np
from glb import GLB, out
from portrait import portrait

path = out / "creator-dev"
review = path / "face-review"
before = GLB(review / "before/male_base_v2.glb")
after = GLB(path / "male_base_v2.glb")
reference = GLB(path / "soft/male_base_v2.glb")
f = after.a[12].reshape(-1, 3).astype(int)
ids = portrait(f, len(after.a[0]))
faces = f[np.isin(f, ids).all(1)]
edges = np.unique(
    np.sort(np.c_[faces.ravel(), np.roll(faces, 1, axis=1).ravel()], axis=1), axis=0
)


def points(b):
    return b.a[0].astype(float) * 1000


def unit(v):
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


def geometric(p):
    a, b, c = p[faces].transpose(1, 0, 2)
    return unit(np.cross(b - a, c - a))


def measure(b):
    p = points(b)
    n = b.a[1]
    a, c = p[edges.T]
    widths = {}
    for y in [1350, 1355, 1360, 1370, 1375, 1380, 1390, 1400, 1415, 1440, 1470]:
        mask = (a[:, 1] < y) != (c[:, 1] < y)
        l, r = a[mask], c[mask]
        line = l + (r - l) * ((y - l[:, 1]) / (r[:, 1] - l[:, 1]))[:, None]
        widths[y] = round(float(np.ptp(line[:, 0])), 3)
    angles = np.rad2deg(
        np.arccos(np.clip(np.sum(n[edges[:, 0]] * n[edges[:, 1]], axis=1), -1, 1))
    )
    stats = {}
    for label, h, lo, hi in [
        ("jaw", 1375, 40, 100),
        ("chin", 1355, 65, 110),
        ("mouth", 1382, 88, 106),
        ("nose", 1410, 96, 121),
        ("cheeks", 1410, 62, 92),
        ("brow", 1445, 72, 110),
    ]:
        mid = (a + c) * 0.5
        area = (abs(mid[:, 1] - h) < 12) & (mid[:, 2] > lo) & (mid[:, 2] < hi)
        stats[label] = np.round(np.percentile(angles[area], [50, 95, 100]), 3).tolist()
    return dict(
        widthMm=widths,
        chinYmm=round(float(p[ids, 1].min()), 3),
        normalDegreesMedianP95Max=stats,
    )


data = {
    key: measure(b)
    for key, b in [("original", reference), ("before", before), ("after", after)]
}
x, y, z = points(reference)[ids].T
effect = abs(
    0.085 * x * np.exp(-(((y - 1375) / 24) ** 2)) * np.clip((z + 20) / 48, 0, 1)
)
data["legacyNarrowingOver0.01mm"] = ids[effect > 0.01].tolist()
delta = np.linalg.norm(points(after) - points(before), axis=1)
data["changedVertices"] = np.flatnonzero(delta > 0).tolist()
data["maxMm"] = float(delta.max())
assert np.isin(data["changedVertices"], ids).all()
assert not delta[points(before)[:, 1] >= 1412].any()
assert np.all(
    np.sum(geometric(points(after)) * geometric(points(before)), axis=1) > 0.9
)
assert np.allclose(np.linalg.norm(after.a[1], axis=1), 1, atol=1e-5)
for i, arr in enumerate(before.a):
    if i not in (0, 1):
        assert np.array_equal(arr, after.a[i]), i
assert before.images == after.images
for name in ["male_base_v2", "Alex-motion"]:
    a, b = [GLB(folder / (name + ".glb")) for folder in [review / "before", path]]
    assert a.g["nodes"] == b.g["nodes"] and a.g["skins"] == b.g["skins"]
    assert a.g.get("animations") == b.g.get("animations")
    for i, arr in enumerate(a.a):
        if i not in (0, 1):
            assert np.array_equal(arr, b.a[i])
    assert np.array_equal(after.a[0], b.a[0])
for h in (1355, 1360, 1370, 1375, 1380):
    assert (
        data["before"]["widthMm"][h]
        < data["after"]["widthMm"][h]
        < data["original"]["widthMm"][h] * 1.1
    )
for h in (1415, 1440, 1470):
    assert abs(data["before"]["widthMm"][h] - data["after"]["widthMm"][h]) < 0.01
assert (
    data["after"]["normalDegreesMedianP95Max"]["mouth"][1]
    < data["before"]["normalDegreesMedianP95Max"]["mouth"][1]
)
(review / "jaw.json").write_text(json.dumps(data, indent=2))
for k in ["original", "before", "after"]:
    print(k, data[k])
print(
    len(data["legacyNarrowingOver0.01mm"]), len(data["changedVertices"]), data["maxMm"]
)
