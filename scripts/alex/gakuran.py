"""Fit the standalone uniform to the editor's Alex v2 skeleton and collision surface."""

from build import align, normals, finish_asset
from glb import GLB, np, root, save, out, json
from refit import refit
from scipy.spatial import cKDTree

folder = root / "review/gakuran"
b = GLB(folder / "gakuran.glb")
b.bake()
old = b.world.copy()
align(b)
shift = (b.world - old)[:, :3, 3]
b.a[0] += (shift[b.a[4]] * b.a[5][:, :, None]).sum(axis=1)
x, y, z = b.a[0].copy().T


def smooth(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


sleeve = smooth((abs(x) - 0.085) / 0.065) * smooth((y - 1.06) / 0.1)
b.a[0][:, 0] += np.sign(x) * sleeve * 0.009
b.a[0][:, 1] += sleeve * smooth((y - 1.13) / 0.13) * 0.012
b.a[0][:, 2] += z * sleeve * 0.18
save(b, folder / "aligned.glb")
refit("aligned", folder)
fit = GLB(folder / "aligned_fit.glb")
# Leave ease over the rounded deltoid where the coarser sleeve spans the shoulder.
x, y, z = fit.a[0].copy().T
ease = smooth((abs(x) - 0.115) / 0.045) * smooth((y - 1.13) / 0.09)
fit.a[0] += 0.006 * ease[:, None] * fit.a[1]
faces = fit.a[fit.g["meshes"][0]["primitives"][0]["indices"]].reshape(-1, 3)
fit.a[1] = normals(fit.a[0], faces)
# Blend the four strongest local skin influences over the revised shoulder.
body = GLB(out / "creator-dev/male_base_v2.glb")
start = body.g["meshes"][0]["extras"]["cageOffset"]
tree = cKDTree(body.a[0][start:])
for i, point in enumerate(fit.a[0]):
    x, y, z = point
    if y < 1.07 or abs(x) < 0.087:
        continue
    strength = smooth((abs(x) - 0.087) / 0.052) * smooth((y - 1.07) / 0.101)
    d, ids = tree.query(point, k=10)
    influence = np.zeros(62)
    w = 1 / (0.006 + d) ** 2
    np.add.at(
        influence,
        body.a[4][ids + start],
        strength * body.a[5][ids + start] * w[:, None] / w.sum(),
    )
    np.add.at(influence, fit.a[4][i], (1 - strength) * fit.a[5][i])
    top = influence.argsort()[-4:]
    fit.a[4][i] = top
    fit.a[5][i] = influence[top] / influence[top].sum()
finish_asset(fit, folder / "gakuran_v2.glb")
meta = json.loads((folder / "gakuran.json").read_text())
meta.update(
    id="alex_gakuran_v2",
    version="2.0.0",
    requiredMorphs=fit.g["meshes"][0]["extras"]["targetNames"],
)
(folder / "gakuran_v2.json").write_text(json.dumps(meta, indent=2))
