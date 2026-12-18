"""Alex portrait adjustments in bind-space millimetres."""

import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree


def fade(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def portrait(f, count):
    i = f.ravel()
    graph = coo_matrix(
        (np.ones(len(i)), (i, np.roll(f, 1, axis=1).ravel())), shape=(count, count)
    )
    _, groups = connected_components(graph, directed=False)
    ids = np.flatnonzero(groups == groups[0])
    assert len(ids) == 1798, "Review portrait topology before applying the Alex mask"
    return ids


def correct(p, original, ids, f, release=0.88, tip_lift=1.65):
    # Keep the original bridge, lips, ears and skull. Ease off the earlier
    # compression at the mandibular angle, then round the central chin.
    old = p.copy()
    x, y, z = original[ids].T
    jaw = np.exp(-(((y - 1375) / 24) ** 2)) * np.clip((z + 20) / 48, 0, 1)
    side = fade(9, 32, abs(x))
    lower = fade(1377, 1357, y)
    weight = fade(1412, 1380, y) * (side + (1 - side) * lower)
    p[ids, 0] += x * 0.085 * jaw * release * weight
    tip = fade(1372, 1347, y) * fade(50, 89, z) * np.exp(-((x / 20) ** 2))
    p[ids, 1] += tip_lift * tip
    p[ids, 2] += tip * 0.55
    # Decimation left sliver triangles on the underside. Carry the middle
    # vertex along the same interpolated displacement as the longest edge.
    tri = f[np.isin(f, ids).all(1)]
    for _ in range(6):
        v = old[tri]
        e = np.linalg.norm(v - np.roll(v, -1, axis=1), axis=2)
        a, b, c = np.take_along_axis(
            tri, (e.argmax(1)[:, None] + np.arange(3)) % 3, axis=1
        ).T
        ab = old[b] - old[a]
        ac = old[c] - old[a]
        t = (ac * ab).sum(1) / (ab * ab).sum(1)
        sliver = np.linalg.norm(ac - t[:, None] * ab, axis=1) < 0.055 * e.max(1)
        for i in np.flatnonzero(sliver & (old[c, 1] < 1400)):
            d = (p[a[i]] - old[a[i]]) * (1 - t[i]) + (p[b[i]] - old[b[i]]) * t[i]
            p[c[i]] = old[c[i]] + d


def planes(b, prim, p, n, ids):
    # Filter only the connected portrait. Preserve geometric planes toward the
    # profile and blend the high-frequency lip / nose relief for lighting.
    mm = p[ids].astype(float) * 1000
    x, y, z = mm.T
    zone = fade(-10, 48, z) * fade(1338, 1357, y)
    front = fade(28, 84, z)
    d, k = cKDTree(mm).query(mm, k=60)
    w = np.exp(-((d / 12) ** 2))
    w /= w.sum(axis=1, keepdims=True)
    smooth = np.einsum("ij,ijk->ik", w, n[ids][k])
    smooth /= np.linalg.norm(smooth, axis=1, keepdims=True)
    # Broad convex planes avoid threshold islands on each lip and nostril.
    plane = np.c_[x / 69, (y - 1435) / 165, np.clip((z + 5) / 104, 0.08, 1)]
    plane /= np.linalg.norm(plane, axis=1, keepdims=True)
    central = front * fade(1350, 1372, y) * fade(68, 34, abs(x))
    curved = n[ids] * (1 - 0.68 * zone[:, None]) + smooth * (0.68 * zone[:, None])
    v = curved + (0.81 * central[:, None]) * (plane - curved)
    n[ids] = v / np.linalg.norm(v, axis=1, keepdims=True)
    # Attribute travels with the skinned vertices. No position checks in the shader.
    mask = np.zeros((len(p), 1), dtype=np.float32)
    mask[ids, 0] = zone
    prim["attributes"]["_FACEZONE"] = len(b.a)
    b.a.append(mask)
    b.g["accessors"].append(dict(componentType=5126, type="SCALAR"))
