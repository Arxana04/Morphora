"""Fit the standalone hoodie to the editor's Alex v2 skeleton and collision surface."""

import sys
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from build import align, normals, finish_asset
from glb import GLB, np, root, save, out, json
from refit import refit
from scipy.spatial import cKDTree

audit = "--stages" in sys.argv
folder = out / "upper-r1/stages" if audit else root / "review/hoodie"
folder.mkdir(parents=True, exist_ok=True)


def stage(b, name):
    if audit:
        save(b, folder / (name + ".glb"))


with TemporaryDirectory() as tmp:
    source = Path(tmp) / "sleeve-fit.glb"
    subprocess.run(["node", "scripts/hoodie.mjs", str(source)], cwd=root, check=True)
    b = GLB(source)
stage(b, "source")
b.bake()
old = b.world.copy()
align(b)
shift = (b.world - old)[:, :3, 3]
b.a[0] += (shift[b.a[4]] * b.a[5][:, :, None]).sum(axis=1)
stage(b, "alignment")
x, y, z = b.a[0].copy().T


def smooth(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


waist = smooth((0.985 - y) / 0.08) * smooth((0.192 - abs(x)) / 0.018)
b.a[0][:, 0] += x * 0.046 * waist
b.a[0][:, 2] += z * 0.035 * waist
sleeve = smooth((abs(x) - 0.085) / 0.065) * smooth((y - 1.06) / 0.1)
b.a[0][:, 0] += np.sign(x) * sleeve * 0.009
b.a[0][:, 1] += sleeve * smooth((y - 1.13) / 0.13) * 0.012
b.a[0][:, 2] += z * sleeve * 0.18
stage(b, "expansion")
save(b, folder / "aligned.glb")
refit("aligned", folder)
fit = GLB(folder / "aligned_fit.glb")
stage(fit, "collision")
# Leave ease over the rounded deltoid where the coarser sleeve spans the shoulder.
x, y, z = fit.a[0].copy().T
ease = smooth((abs(x) - 0.115) / 0.045) * smooth((y - 1.13) / 0.09)
fit.a[0] += 0.007 * ease[:, None] * fit.a[1]
faces = fit.a[fit.g["meshes"][0]["primitives"][0]["indices"]].reshape(-1, 3)
fit.a[1] = normals(fit.a[0], faces)
if audit:
    stage(fit, "ease")
    from upper_fit import metrics, write, models

    data = {}
    previous = None
    for key in ["source", "alignment", "expansion", "collision", "ease", "final"]:
        m = GLB(models / "hoodie.glb" if key == "final" else folder / (key + ".glb"))
        xyz = m.a[0] * 1000
        data[key] = metrics(m, xyz)
        if previous is not None:
            data[key]["maxStepMm"] = float(np.linalg.norm(xyz - previous, axis=1).max())
        previous = xyz
    write(folder / "measurements.json", data)
    for temporary in ["aligned.glb", "aligned_fit.glb"]:
        (folder / temporary).unlink(missing_ok=True)
    sys.exit()
# Blend the four strongest local skin influences over the revised shoulder.
body = GLB(out / "creator-dev/male_base_v2.glb")
start = body.g["meshes"][0]["extras"]["cageOffset"]
tree = cKDTree(body.a[0][start:])
for i, point in enumerate(fit.a[0]):
    x, y, z = point
    # The upper and lower sleeve share a gradual bend across this rig’s elbow.
    if (
        0.86 < y < 1.08
        and abs(x) > 0.14
        and any(j in [17, 18, 40, 41] for j in fit.a[4][i])
    ):
        k = 17 if x > 0 else 40
        t = smooth((1.09 - y) / 0.18)
        fit.a[4][i] = [k, k + 1, 0, 0]
        fit.a[5][i] = [1 - t, t, 0, 0]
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
finish_asset(fit, folder / "hoodie_v2.glb")
meta = json.loads((folder / "hoodie.json").read_text())
meta.update(
    id="alex_hoodie_v2",
    version="2.0.0",
    requiredMorphs=fit.g["meshes"][0]["extras"]["targetNames"],
)
(folder / "hoodie_v2.json").write_text(json.dumps(meta, indent=2))
