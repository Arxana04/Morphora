"""Anya v2 pullover. Pattern dimensions in mm, output in metres."""

from copy import deepcopy
from math import cos, exp, pi, sin

import numpy as np
from build import normals, reduce, set_surface
from glb import GLB, root, save
from phase1_rig import smooth, targets_phase1

folder = root / "assets/clothing/female"
rig = GLB(folder / "crew_tee.glb")
body = GLB(root / "assets/bodies/female/female_base_v2.glb")
assert np.allclose(body.a[body.ibm], rig.a[rig.ibm])
shoulder, elbow, wrist = body.world[[17, 18, 19], :3, 3] * 1000
p, faces, colors, uv, region = [], [], [], [], []


def vertex(x, y, z, u, v, shade=1, part="torso", base=(0.026, 0.0235, 0.026)):
    p.append(np.array([x, y, z]))
    uv.append([u, v])
    colors.append([*(np.array(base) * shade), 1])
    region.append(part)
    return len(p) - 1


def sew(a, b, reverse=False, closed=True):
    for i in range(0 if closed else 1, len(a)):
        for tri in [[a[i - 1], a[i], b[i - 1]], [b[i - 1], a[i], b[i]]]:
            faces.append(tri[::-1] if reverse else tri)


def ribbing(a, b, count, reverse=False):
    rows = []
    for row in [a, b]:
        out = []
        for i, index in enumerate(row):
            out.append(index)
            for sub in range(1, count):
                t = sub / count
                point = (1 - t) * p[index] + t * p[row[(i + 1) % len(row)]]
                out.append(
                    vertex(
                        *point,
                        (i + t) / len(row),
                        uv[index][1],
                        0.57 if sub % 2 else 0.82,
                        region[index],
                    )
                )
        rows.append(out)
    sew(*rows, reverse)


def bell(x):
    return exp(-x * x)


# Ribbed band, gathered waist and softly eased bust.
panels = []
levels = [
    (817, 148, 103, 110, 0.4),
    (813, 152, 106, 114, 0.6),
    (816, 153, 107, 115, 0.8),
    (859, 151, 105, 110, 0.79),
    (862, 150, 104, 110, 0.4),
    (865, 154, 108, 113, 0.63),
    (873, 158, 111, 115, 0.9),
    (886, 158, 110, 113, 1),
    (902, 154, 108, 109, 1),
    (920, 148, 105, 103, 1),
    (940, 141, 103, 97, 1),
    (960, 135, 101, 94, 1),
    (981, 131, 101, 91, 1),
    (1002, 130, 102, 91, 1),
    (1024, 131, 103, 92, 1),
    (1045, 133, 104, 94, 1),
    (1066, 136, 106, 96, 1),
    (1086, 139, 107, 98, 1),
    (1100, 140, 108, 99, 1),
]
for r, (y, w, f, b, shade) in enumerate(levels):
    row = []
    for k in range(64):
        a = k * pi / 32
        c, s = cos(a), sin(a)
        g = bell((y - 889) / 45)
        fold = (
            0
            if r < 5
            else (
                3.4 * sin(9 * a + y * 0.036) * g
                + 4 * sin(5 * a + 0.016 * y) * s * s * bell((y - 971) / 99)
                + 3.2 * sin(y * 0.088 + 4 * s) * bell((y - 922) / 65) * abs(s)
            )
        )
        row.append(
            vertex(
                (w + fold) * s,
                y + (3 * g * sin(6 * a) if r >= 5 else 0),
                ((f if c > 0 else b) + fold) * c * (1 + 0.19 * s * s),
                k / 64,
                y / 1400,
                shade * (1 + 0.029 * fold - 0.12 * s**8),
            )
        )
    if r == 3:
        ribbing(panels[-1], row, 6)
    elif panels:
        sew(panels[-1], row)
    panels.append(row)

# Split the upper yoke at each armhole, weld the shoulder ridges.
split = panels[-1]
yoke = [dict(enumerate(split))]
for r in range(1, 11):
    t = r / 10
    row = {}
    for front in [True, False]:
        ids = []
        for i in range(-10, 11):
            k = (i if front else 32 + i) % 64
            j = abs(i)
            if r == 10 and not front and j >= 5:
                idx = row[(-i) % 64]
            else:
                a = min(j, 5) * pi / 10
                h = max(0, j - 5) / 5
                target = np.array(
                    [
                        np.sign(i if front else -i) * (64 * sin(a) + 90 * h),
                        1261 - 26 * h - (52 if front else 6) * cos(a) ** 2,
                        -6 + (72 if front else -73) * cos(a),
                    ]
                )
                point = (1 - t) * p[split[k]] + t * target
                point[0] += np.sign(point[0]) * 6 * h * sin(pi * t)
                point[2] += (
                    (1 if front else -1) * ((19 if front else 27) + 9 * h) * sin(pi * t)
                )
                idx = vertex(
                    *point,
                    k / 64,
                    point[1] / 1400,
                    1 - 0.32 * t**4,
                    "shoulder" if j >= 5 else "torso",
                )
            row[k] = idx
            ids.append(k)
        sew([yoke[-1][i] for i in ids], [row[i] for i in ids], closed=False)
    yoke.append(row)

for side in [1, -1]:
    hole = (
        [split[(side * i) % 64] for i in range(10, 23)]
        + [yoke[r][side * 22 % 64] for r in range(1, 11)]
        + [yoke[r][side * 10 % 64] for r in range(9, 0, -1)]
    )
    prev = hole
    for ri, d in enumerate(
        [
            15,
            30,
            45,
            60,
            75,
            90,
            *range(105, 334, 12),
            340,
            348,
            354,
            358,
            360,
            363,
            398,
            401,
            398,
        ]
    ):
        row = []
        for k in range(32):
            a = (k - 6) * pi / 16
            h, z = -cos(a), -sin(a)
            t = min(1, d / 90)
            center = (
                shoulder
                + (elbow - shoulder) * min(d / 208, 1)
                + (wrist - elbow) * max(0, (d - 208) / 193)
            )
            fold = (
                5 * sin(0.147 * d + 2 * h + 1.5 * z) * bell((d - 318) / 51)
                + 4 * sin(0.112 * d + 2 * z) * bell((d - 213) / 43)
                + 2 * sin(4 * a + 0.021 * d)
            )
            rad = 55 - 6 * smooth(90, 200, d) + fold - 9 * smooth(346, 358, d)
            shade = 0.98 + 0.025 * fold
            if d >= 360:
                rad = 29 if ri == 34 else 33
                shade = 0.42 if d == 360 or rad == 29 else 0.76
            q = center + np.array([0.594 * h * rad, 0.805 * h * rad, (rad + 3) * z])
            q[1] -= 5 * bell((d - 285) / 90)
            q = (1 - t) * (p[hole[k]] * [side, 1, 1]) + t * q
            q += np.array([5, 1, 5 * z]) * sin(pi * t) * (1 + h)
            row.append(
                vertex(
                    side * q[0],
                    q[1],
                    q[2],
                    k / 32,
                    d / 401,
                    shade * (1 - 0.22 * max(0, -h) ** 2),
                    "edge" if ri == 34 else "arm",
                )
            )
        if ri == 32:
            ribbing(prev, row, 4, side < 0)
        else:
            sew(prev, row, side < 0)
        prev = row

# Double rolled hood with dark inner facing and centre-back seam.
prev = []
profiles = [
    (66, 1206, 1251, 1221, 75, 100, 0.35),
    (98, 1201, 1240, 1132, 94, 120, 0.5),
    (111, 1203, 1245, 1107, 99, 134, 0.82),
    (121, 1209, 1252, 1115, 102, 146, 1),
    (123, 1213, 1262, 1144, 103, 151, 0.96),
    (119, 1216, 1268, 1176, 102, 150, 0.84),
    (111, 1218, 1270, 1197, 102, 146, 0.65),
    (112, 1220, 1277, 1222, 102, 144, 0.91),
    (110, 1223, 1287, 1250, 101, 141, 1),
    (107, 1226, 1294, 1281, 98, 137, 0.98),
    (105, 1227, 1296, 1286, 96, 135, 0.6),
    (104, 1228, 1299, 1292, 95, 133, 1),
    (101, 1229, 1302, 1298, 93, 129, 1.14),
    (94, 1227, 1299, 1295, 89, 122, 0.73),
    (86, 1222, 1288, 1280, 83, 113, 0.39),
    (68, 1205, 1251, 1241, 74, 84, 0.25),
]
for r, (w, f, s, b, fz, bz, shade) in enumerate(profiles):
    row = []
    for i in range(64):
        a = i * pi / 32
        c, h = cos(a), sin(a)
        y = (
            s
            + (f - s) * max(c, 0) ** 2 * (1 - 0.91 * abs(h))
            + (b - s) * max(-c, 0) ** 3
        )
        y -= 13 * max(c, 0) ** 2 + 6
        rear = bz - 17 * smooth(1230, 1110, y)
        row.append(
            vertex(
                w * h,
                y,
                c * (fz if c > 0 else rear) - 24 * h * h,
                i / 64,
                r / 15,
                shade * (0.57 if i == 32 else 1),
                "hood",
            )
        )
    if prev:
        sew(prev, row)
    prev = row

# Pouch follows each lower panel, with paired rows of topstitching.
prev = []
for r, (level, width) in enumerate(
    zip(range(5, 15), [116, 119, 123, 124, 113, 101, 91, 83, 77, 74])
):
    row = []
    for i in range(-20, 21):
        u = i / 20
        x = u * width
        ring = panels[level]
        j = 1
        while p[ring[j]][0] < abs(x):
            j += 1
        a, b = [p[ring[q if x >= 0 else -q]] for q in [j - 1, j]]
        q = a + (b - a) * (x - a[0]) / (b[0] - a[0])
        edge = min(20 - abs(i), r, 9 - r)
        q[2] += 3 + min(edge, 1) * 4 + 7 * (1 - u * u) * sin(pi * r / 9)
        row.append(
            vertex(
                *q,
                (u + 1) / 2,
                r / 9,
                0.39 if not edge else 0.74 if abs(i) == 18 else 1.07,
            )
        )
    if prev:
        sew(prev, row, closed=False)
    prev = row

for side in [-1, 1]:
    prev = []
    for y, rad, z in [
        (1054, 0.6, 117),
        (1055, 3.4, 117),
        (1080, 3.4, 117),
        (1081, 3, 117),
        (1082, 2.8, 117),
        (1110, 2.8, 117),
        (1145, 2.8, 114),
        (1180, 2.8, 106),
        (1210, 2.8, 101),
        (1229, 2.8, 97),
    ]:
        color = (0.62, 0.59, 0.58) if y <= 1081 else (0.047, 0.043, 0.046)
        row = [
            vertex(
                side * (29 + 4 * smooth(1241, 1060, y)) + rad * sin(i * pi / 6),
                y,
                z + rad * cos(i * pi / 6),
                i / 12,
                y / 1400,
                1 + 0.35 * cos(i * pi / 6),
                "torso",
                color,
            )
            for i in range(12)
        ]
        if prev:
            sew(prev, row)
        prev = row
    prev = []
    for rad, z in [(6, 93), (5.5, 99), (3.5, 99), (3, 93)]:
        row = [
            vertex(
                side * 29 + rad * cos(i * pi / 10),
                1229 + rad * sin(i * pi / 10),
                z,
                i / 20,
                z / 100,
                1,
                "hood",
                (0.19, 0.18, 0.19),
            )
            for i in range(20)
        ]
        if prev:
            sew(prev, row)
        prev = row

P = np.array(p)
# Relax the joined sleeve heads over the deltoids.
src, dst = np.array(faces).ravel(), np.roll(faces, 1, axis=1).ravel()
rate = np.array(
    [
        0.5 * smooth(60, 118, abs(x)) * smooth(254, 174, abs(x)) * smooth(1070, 1150, y)
        if part in ("arm", "shoulder", "torso")
        else 0
        for (x, y, z), part in zip(P, region)
    ]
)[:, None]
for _ in range(8):
    sums = np.zeros_like(P)
    np.add.at(sums, src, P[dst])
    P += rate * (sums / np.bincount(src)[:, None] - P)

# Reserve a gusset at the underarm for adduction against the torso.
for i, (x, y, z) in enumerate(P):
    if region[i] in ("arm", "shoulder", "torso"):
        ease = bell((abs(x) - 138) / 42) * bell((y - 1111) / 51)
        P[i, 2] += 13 * ease * np.tanh(z / 23)
        P[i, 1] -= 10 * ease
J = np.zeros((len(p), 4), int)
W = np.zeros((len(p), 4))
for i, (x, y, z) in enumerate(P):
    part = region[i]
    o = 0 if x >= 0 else 23
    d = (abs(x) - 140) * 0.806 - (y - 1188) * 0.592
    if part == "hood":
        a, b, t = 3, 58, smooth(1105, 1170, y)
    elif part in ("arm", "edge"):
        a, b, t = o + 17, o + 18, smooth(173, 239, d)
        if d < 60:
            a, b, t = o + 16, o + 17, smooth(-12, 53, d)
    elif part == "shoulder" and abs(x) > 112 and d > 0:
        a, b, t = o + 16, o + 17, smooth(-12, 53, d)
    elif part == "shoulder":
        a, b, t = 58, o + 16, smooth(49, 120, abs(x))
    elif y < 995:
        a, b, t = 1, 2, smooth(850, 955, y)
    elif y < 1105:
        a, b, t = 2, 3, smooth(995, 1100, y)
    else:
        a, b, t = 3, 58, smooth(1105, 1170, y)
    J[i, :2] = [a, b]
    W[i, :2] = [1 - t, t]
# Ease the clavicle to sleeve weight transition over the armhole.
weights = np.zeros((len(p), 62))
np.add.at(weights, (np.arange(len(p))[:, None], J), W)
rate = np.array(
    [
        0.67
        * smooth(65, 108, abs(x))
        * smooth(254, 180, abs(x))
        * smooth(1030, 1090, y)
        if part in ("arm", "shoulder", "torso")
        else 0
        for (x, y, z), part in zip(P, region)
    ]
)[:, None]
for _ in range(5):
    sums = np.zeros_like(weights)
    np.add.at(sums, src, weights[dst])
    weights += rate * (sums / np.bincount(src)[:, None] - weights)
for i, (x, y, z) in enumerate(P):
    if region[i] in ("arm", "shoulder", "torso"):
        blend = smooth(200, 127, abs(x)) * smooth(1190, 1110, y) * smooth(1010, 1100, y)
        weights[i] *= 1 - blend
        weights[i, 58] += blend
J = weights.argsort(axis=1)[:, -4:]
W = np.take_along_axis(weights, J, axis=1)
W /= W.sum(axis=1)[:, None]
regions = np.array(["arm" if r == "edge" else r for r in region])
delta = targets_phase1(P, regions)
names = rig.g["meshes"][0]["extras"]["targetNames"]
rig.g["nodes"][62]["name"] = "AnyaBasicHoodie"
rig.g["meshes"][0]["name"] = "AnyaBasicHoodieMesh"
rig.g["materials"] = [
    {
        "name": "mat_hoodie_fleece",
        "doubleSided": True,
        "pbrMetallicRoughness": {"roughnessFactor": 0.94, "metallicFactor": 0},
    }
]
# Keep the fleece shading and elbow weights in the simplifier's error metric.
faces = np.array(faces)
features = np.c_[
    np.array(colors)[:, 0] * 1.25, (weights[:, 17] + weights[:, 40]) * 0.04
]


def export(path, ids, triangles):
    garment = deepcopy(rig)
    set_surface(
        garment,
        P[ids],
        triangles,
        J[ids],
        W[ids],
        np.array(colors)[ids],
        [d[ids] for d in delta],
        names,
    )
    garment.g["meshes"][0]["primitives"][0]["attributes"]["TEXCOORD_0"] = len(garment.a)
    garment.g["accessors"].append(
        {"componentType": 5126, "type": "VEC2", "count": len(ids)}
    )
    garment.a.append(np.array(uv)[ids])
    save(garment, path)
    print(path.name, len(ids), len(triangles))


review = root / "review/anya-hoodie"
review.mkdir(exist_ok=True, parents=True)
export(review / "hoodie-detail.glb", np.arange(len(P)), faces)
export(
    folder / "hoodie.glb", *reduce(P, normals(P, faces) * 0.16, features, faces, 5980)
)
