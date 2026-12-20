"""Independent GLB rest checks and orthographic review. No approval authority."""

import numpy as np, json, struct, hashlib, trimesh
from pathlib import Path
from PIL import Image, ImageDraw
from scipy.spatial.transform import Rotation

root = Path(__file__).resolve().parents[1]
out = root / "review/beast"
profile = json.loads(
    (root / "styleguard/standards/beast-hybrid.standard.json").read_text()
)
r = next(
    i
    for i in json.loads((root / "assets/registry.json").read_text())["assets"]
    if i["id"] == profile["id"]
)
b = (root / r["modelUrl"][1:]).read_bytes()
digest = hashlib.sha256(b).hexdigest()
n = struct.unpack_from("<I", b, 12)[0]
g = json.loads(b[20 : 20 + n])


def read(i):
    a = g["accessors"][i]
    v = g["bufferViews"][a["bufferView"]]
    return np.frombuffer(
        b,
        dtype="<f4" if a["componentType"] == 5126 else "<u2",
        offset=28 + n + v["byteOffset"],
        count=v["byteLength"] // (4 if a["componentType"] == 5126 else 2),
    ).reshape(a["count"], -1)


p = g["meshes"][0]["primitives"][0]
v, norm, j, w = [
    read(p["attributes"][k]) for k in ["POSITION", "NORMAL", "JOINTS_0", "WEIGHTS_0"]
]
f = read(p["indices"]).reshape(-1, 3)
mesh = trimesh.Trimesh(v, f, process=False)
names = [g["nodes"][i]["name"] for i in g["skins"][0]["joints"]]
inverse = (
    read(g["skins"][0]["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1)
)
points = np.linalg.inv(inverse)[:, :3, 3]
parent = {k: i for i, node in enumerate(g["nodes"]) for k in node.get("children", [])}
checks = dict(
    digest=digest == r["sha256"],
    singleSurface=mesh.body_count == 1,
    closed=mesh.is_volume,
    normals=np.allclose(np.linalg.norm(norm, axis=1), 1),
    weights=np.allclose(w.sum(1), 1) and j.max() < len(names),
    noTailChannels="tail" not in json.dumps(g).lower(),
    nonDegenerate=mesh.area_faces.min() > 0,
)
checks["triangleBudget"] = (
    len(f)
    <= json.loads((root / "styleguard/standards/body.standard.json").read_text())[
        "maxTriangles"
    ]
)
for side in ["Left", "Right"]:
    leg = [names.index(side + x) for x in profile["leg"]]
    checks[side + "Leg"] = all(
        parent[c] == a and points[a, 1] > points[c, 1] for a, c in zip(leg, leg[1:])
    )
    checks[side + "Digits"] = all(
        side[0] + d + str(i) in names for d in profile["digits"] for i in range(3)
    )
    checks[side + "Contact"] = (
        np.sum(
            (v[:, 1] == 0)
            & (v[:, 2] > 0.09)
            & (v[:, 0] * (1 if side == "Left" else -1) > 0)
        )
        > 3
    )
checks["morphs"] = all(np.isfinite(read(t["POSITION"])).all() for t in p["targets"])


def span(y):
    return np.ptp(v[(abs(v[:, 1] - y) < 0.02) & (abs(v[:, 0]) < 0.37), 0])


checks["taper"] = span(1.7) > span(1.3)


def evaluate(animation, k):
    local = np.tile(np.eye(4), (len(names), 1, 1))
    for i in range(len(names)):
        local[i, :3, 3] = g["nodes"][i]["translation"]
    for channel in animation["channels"]:
        target = channel["target"]
        i = target["node"]
        val = read(animation["samplers"][channel["sampler"]]["output"])[k]
        if target["path"] == "rotation":
            local[i, :3, :3] = Rotation.from_quat(val).as_matrix()
        else:
            local[i, :3, 3] = val
    for i in range(1, len(names)):
        local[i] = local[parent[i]] @ local[i]
    matrices = local @ inverse
    return np.einsum("nijk,nk,ni->nj", matrices[j, :3, :], np.c_[v, np.ones(len(v))], w)


checks["bind"] = np.allclose(evaluate(g["animations"][0], 0), v, atol=1e-6)


def render(coords, angle, title, mode="", size=400):
    a = np.radians(angle)
    c, s = np.cos(a), np.sin(a)
    rot = np.array([[c, 0, -s], [0, 1, 0], [s, 0, c]])
    q = coords @ rot
    im = Image.new("RGB", (size, round(size * 1.55)), "#28282f")
    d = ImageDraw.Draw(im)
    scale = size * 0.58

    def screen(x):
        return x[:, :2] * [scale, -scale] + [size * 0.5, size * 1.43]

    xy = screen(q)
    normal = np.cross(q[f[:, 1]] - q[f[:, 0]], q[f[:, 2]] - q[f[:, 0]])
    light = (normal @ [-0.43, 0.72, 0.53]) / np.maximum(
        np.linalg.norm(normal, axis=1), 1e-12
    )
    weight = w.max(1)[f].mean(1)
    for i in q[f, 2].mean(1).argsort():
        if normal[i, 2] <= 0:
            continue
        hue = round(125 + 100 * light[i])
        color = (hue, int(0.87 * hue), int(0.77 * hue))
        if mode == "weight":
            color = (int(weight[i] * 240), 100, int(245 - weight[i] * 230))
        d.polygon(
            list(map(tuple, xy[f[i]])),
            color,
            outline="#433835" if mode == "wire" else None,
        )
    if mode == "rig":
        piv = screen(points @ rot)
        for i, k in parent.items():
            d.line([tuple(piv[i]), tuple(piv[k])], "#42eeed", 3)
    d.text((14, im.height - 28), title)
    return im


def sheet(images, path):
    width, height = images[0].size
    result = Image.new("RGB", (len(images) * width, height))
    for i, im in enumerate(images):
        result.paste(im, (i * width, 0))
    result.save(out / path)


sheet([render(v, a, t) for a, t in zip(profile["angles"], profile["views"])], "six.png")
sheet(
    [
        render(v, 0, t, m, 600)
        for t, m in [
            ("Triangles", "wire"),
            ("Joint hierarchy", "rig"),
            ("Dominant influence", "weight"),
        ]
    ],
    "technical.png",
)
details = Image.new("RGB", (1600, 800))
for idx, (name, angle, x, y) in enumerate(
    [
        ("Pectorals", 0, 0, 1.72),
        ("Shoulder / traps", 0, 0.28, 1.85),
        ("Upper back", 180, 0, 1.72),
        ("Arm", 0, 0.55, 1.48),
        ("Hand", -90, -0.08, 1.04),
        ("Waist", 0, 0, 1.39),
        ("Pelvis", 0, 0, 1.06),
        ("Thigh", 0, 0.24, 0.9),
        ("Hock", -90, 0.03, 0.50),
        ("Forefoot", 0, 0.38, 0.19),
    ]
):
    im = render(v, angle, "", size=1140)
    cx, cy = round(570 + 661 * x), round(1630 - 661 * y)
    panel = im.crop((cx - 190, cy - 237, cx + 190, cy + 237)).resize((320, 400))
    ImageDraw.Draw(panel).text((10, 375), name)
    details.paste(panel, (320 * (idx % 5), 400 * (idx // 5)))
details.save(out / "details.png")
motion = {}
images = []
for anim in g["animations"]:
    frames = [evaluate(anim, i) for i in range(25)]
    edges = mesh.edges_unique

    def lengths(x):
        return np.linalg.norm(x[edges[:, 0]] - x[edges[:, 1]], axis=1)

    rest = lengths(v)

    motion[anim["name"]] = dict(
        minFloorM=min(x[:, 1].min() for x in frames),
        peakStretch=max((lengths(x) / rest).max() for x in frames),
    )
    images.append(
        render(frames[6 if anim["name"] in ["Walk", "Run"] else 12], -55, anim["name"])
    )
sheet(images, "motion.png")


def area_vectors(coords):
    a, b, c = coords[f].transpose(1, 0, 2)
    return np.cross(b - a, c - a)


base_area = area_vectors(v)
deltas = [read(target["POSITION"]) for target in p["targets"]]
morph_checks = {}
for name, delta in zip(r["supportedMorphs"] + ["combined"], deltas + [sum(deltas)]):
    face_area = area_vectors(v + delta)
    morph_checks[name] = dict(
        nonPositive=int(((face_area * base_area).sum(1) <= 0).sum()),
        floorM=float((v + delta)[:, 1].min()),
    )
checks["orientedMorphs"] = all(row["nonPositive"] == 0 for row in morph_checks.values())
checks["controlNames"] = g["meshes"][0]["extras"]["targetNames"] == r["supportedMorphs"]
checks["jointWeights"] = bool((w >= 0).all() and (w <= 1).all())
checks["uvFinite"] = bool(np.isfinite(read(p["attributes"]["TEXCOORD_0"])).all())
record = dict(
    morphChecks=morph_checks,
    rig={
        name: names[parent[i]] if i in parent else None for i, name in enumerate(names)
    },
    weightedVertices={
        name: int(((j == i) & (w > 0)).sum()) for i, name in enumerate(names)
    },
    sha256=digest,
    vertices=len(v),
    triangles=len(f),
    bounds=mesh.bounds.tolist(),
    landmarks=dict(zip(names, points.tolist())),
    checks={k: bool(x) for k, x in checks.items()},
    motion=motion,
    unverified=profile["requiresReview"],
)
(out / "report.json").write_text(json.dumps(record, indent=2) + "\n")
print(record["checks"], motion)
if not all(checks.values()):
    raise ValueError("Rest preflight failure")
