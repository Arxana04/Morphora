"""Refit legacy garment panels against the lean surface, preserving UVs and trim."""

import numpy as np
from build import normals
from glb import GLB, out, save
from scipy.sparse import coo_matrix
from scipy.spatial import cKDTree

body = GLB(out / "male_base_v2.glb")
start = body.g["meshes"][0]["extras"]["cageOffset"]
p = body.a[0][start:].astype(float)
n = body.a[1][start:].astype(float)
tri = body.a[12].reshape(-1, 3)
tri = tri[tri.min(axis=1) >= start].astype(int) - start
# Densify only the collision samples. Garment panel density is unchanged.
i, j = tri.ravel(), np.roll(tri, 1, axis=1).ravel()
samples = np.vstack([p, p[tri].mean(1), 0.5 * (p[i] + p[j])])
sn = np.vstack([n, n[tri].mean(1), 0.5 * (n[i] + n[j])])
sn /= np.maximum(1e-8, np.linalg.norm(sn, axis=1, keepdims=True))
tree = cKDTree(samples)


def project(points, ease):
    dist, idx = tree.query(points)
    normal = sn[idx]
    depth = np.sum((points - samples[idx]) * normal, axis=1)
    return normal * np.where(dist < 0.032, np.clip(ease - depth, 0, 0.008), 0)[:, None]


def refit(name, directory=out):
    b = GLB(directory / (name + ".glb"))
    a = b.a
    mesh = b.g["meshes"][0]
    prim = mesh["primitives"][0]
    f = a[prim["indices"]].reshape(-1, 3)
    x = a[0].astype(float)
    if name == "academy_shirt":
        # The registry enables this target by default. Fit in that state.
        morph = mesh["extras"]["targetNames"].index("armFit")
        delta = a[prim["targets"][morph]["POSITION"]]
        x += delta
    # Smooth corrections across nearby seams as well as edge neighbours.
    u, v = f.ravel(), np.roll(f, 1, axis=1).ravel()
    a1, b1 = cKDTree(x).query_pairs(0.005, output_type="ndarray").T
    u, v = np.r_[u, a1, b1], np.r_[v, b1, a1]
    count = np.bincount(u, minlength=len(x)).clip(min=1)
    adj = coo_matrix((1 / count[u], (u, v)), shape=(len(x), len(x))).tocsr()
    y = x.copy()
    for cycle in range(9):
        d = project(y, 0.0045)
        # Edge and face centres catch clipping where coarse panels bridge a bulge.
        for ix in [f, f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]:
            corr = project(y[ix].mean(1), 0.002)
            for k in ix.T:
                np.add.at(d, k, corr / 6)
        for _ in range(3):
            d = d * 0.58 + 0.42 * (adj @ d)
        y += d * 0.75
        drift = y - x
        y = x + drift * 0.86 + 0.14 * (adj @ drift)
    shift = y - x
    a[0] += shift
    np.clip(a[3], 0, 1, out=a[3])
    a[1] = normals(a[0], f)
    # Preserve intentional source normals for seam vertices with no face area.
    zero = np.linalg.norm(a[1], axis=1) < 0.5
    if zero.any():
        a[1][zero] = GLB(directory / (name + ".glb")).a[1][zero]
    mesh["extras"]["bodyVersion"] = "male_base_v2"
    save(b, directory / (name + "_fit.glb"))
    print(
        name,
        "max adjustment mm",
        np.linalg.norm(shift, axis=1).max() * 1000,
        flush=True,
    )


if __name__ == "__main__":
    for name in ["trousers", "charcoal", "academy_shirt"]:
        refit(name)
