"""Anya's low twin tails. World-space control points in mm on the v2 bind pose."""

import struct
import zlib
from math import cos, exp, pi, sin

import numpy as np
from build import normals, reduce, set_surface
from glb import GLB, root, save
from phase1_rig import smooth
from scipy.interpolate import PchipInterpolator

rig = GLB(root / "assets/bodies/female/female_base_v2.glb")
# Keep only the canonical skeleton and inverse bind matrices.
rig.g["nodes"][5]["children"].remove(63)
rig.g["nodes"].pop()
rig.g["nodes"][62] = {"name": "AnyaLowTwins", "mesh": 0, "skin": 0}
rig.g["meshes"] = [{"name": "VioletTwins"}]
rig.images = []
for key in ("images", "samplers", "textures"):
    rig.g.pop(key, None)
rig.g["materials"] = [
    {
        "name": "mat_hair_violet_twins",
        "doubleSided": True,
        "pbrMetallicRoughness": {"metallicFactor": 0, "roughnessFactor": 0.82},
    }
]
P, F, C, U, parts = [], [], [], [], []
purple = np.array([0.105, 0.034, 0.137])


def point(q, u, v, shade, part=0):
    P.append(q)
    U.append([u, v])
    parts.append(part)
    pigment = np.array([0.72, 0.49, 0.75]) if abs(part) == 2 else purple
    C.append([*(pigment * shade), 1])
    return len(P) - 1


def bridge(a, b, flip=False):
    for i in range(len(a)):
        for tri in [[a[i - 1], a[i], b[i]], [a[i - 1], b[i], b[i - 1]]]:
            F.append(tri[::-1] if flip else tri)


def unit(v):
    return v / np.linalg.norm(v)


# Oriented closed locks with elliptical sections and tapered ends.
def lock(keys, axis, part=0, light=1, n=12, steps=19):
    curve = PchipInterpolator(np.linspace(0, 1, len(keys)), keys)
    prev = None
    for r, t in enumerate(np.linspace(0, 1, steps)):
        x, y, z, w, d = curve(t)
        tangent = unit(curve(t, 1)[:3])
        width = unit(axis - tangent * np.dot(axis, tangent))
        normal = np.cross(tangent, width)
        row = []
        for i in range(n):
            a = 2 * pi * i / n
            s, c = sin(a), cos(a)
            q = np.array([x, y, z]) + width * s * w + normal * c * d
            shade = (0.21 + 0.83 * abs(c) ** 0.43) * (0.73 + 0.27 * sin(t * pi) ** 0.45)
            if abs(part) != 2:
                band = 1149 if abs(part) == 1 else 1460
                glint = exp(-(((q[1] - band + 5 * sin(8 * s + light * 10)) / 7) ** 2))
                shade += 0.45 * glint * abs(c) * (0.77 + 0.23 * cos(10 * s))
            row.append(point(q, i / n, t, light * shade, part))
        if prev is not None:
            bridge(prev, row, True)
        else:
            first = row
        prev = row
    for row, reverse in [(first, False), (prev, True)]:
        for j in range(1, n - 1):
            tri = [row[0], row[j], row[j + 1]]
            F.append(tri[::-1] if reverse else tri)


# Rounded scalp with a shorter frontal edge. Rear sections feed into each tie.
profiles = PchipInterpolator(
    [0, 0.12, 0.25, 0.4, 0.56, 0.7, 0.83, 1],
    [
        [2, 1517, 2, 0],
        [47, 1504, 54, 0],
        [78, 1470, 90, -1],
        [94, 1416, 108, -2],
        [92, 1368, 102, -6],
        [79, 1323, 81, -12],
        [55, 1298, 54, -18],
        [12, 1270, 13, -18],
    ],
)
prev = None
for r in range(24):
    row = []
    for i in range(72):
        a = i * pi / 36
        s, c = sin(a), cos(a)
        cut = smooth(0.18, 0.78, c)
        t = r / 23 * (1 - 0.635 * cut)
        w, y, d, z = profiles(t)
        gather = smooth(0.52, 1, t)
        side = 1 if i < 36 else -1
        x = w * s + side * 59 * gather
        y += gather * 27 * (1 - abs(s)) ** 4
        ripple = (1.4 * cos(12 * a + 2 * t) + 1.2 * cos(8 * a - 2 * t)) * sin(pi * t)
        q = [x + ripple * s, y, z + (d + ripple) * c]
        shade = (0.84 + 0.055 * ripple) * (0.99 - 0.47 * gather)
        shade += 0.21 * exp(-(((y - 1464 + 4 * cos(19 * a)) / 8) ** 2))
        row.append(point(q, i / 72, t, shade))
    if prev:
        bridge(prev, row, True)
    else:
        top = row
    prev = row
for j in range(1, 71):
    F.append([top[0], top[j], top[j + 1]])

for side in [-1, 1]:

    def sweep(keys, axis, side=side, **opts):
        lock(
            [[side * x, y, z, w, d] for x, y, z, w, d in keys],
            np.array([axis[0], axis[1] * side, axis[2] * side]),
            **opts,
        )

    # Broad swept rear panels with a central part and nape gathering.
    for k in range(4):
        a = 0.36 + k * 0.415
        keys = []
        for t in [0.025, 0.13, 0.26, 0.4, 0.56, 0.7, 0.84, 1]:
            w, y, d, z = profiles(t)
            u = a + 0.09 * sin(pi * t) - 0.03
            g = smooth(0.52, 1, t)
            keys.append(
                [
                    w * sin(u) + 59 * g,
                    y + 1,
                    z - d * cos(u) - 5 * sin(pi * t),
                    w * (0.34 if k == 0 else 0.27) + 2,
                    3 + 8 * sin(pi * t),
                ]
            )
        sweep(keys, [-cos(a), 0, -sin(a)], light=0.95 + 0.05 * k)
    sweep(
        [
            [8, 1508, -33, 5, 4],
            [18, 1465, -93, 23, 7],
            [24, 1413, -111, 24, 8],
            [38, 1363, -99, 23, 7],
            [53, 1317, -69, 12, 6],
            [55, 1291, -43, 0.35, 0.35],
        ],
        [-0.95, 0, -0.31],
        light=0.96,
    )
    # Loose framing locks in front of ears.
    sweep(
        [
            [4, 1516, 21, 6, 3],
            [45, 1504, 47, 21, 11],
            [77, 1461, 57, 23, 14],
            [88, 1396, 50, 20, 14],
            [85, 1331, 54, 15, 10],
            [64, 1266, 74, 0.45, 0.4],
        ],
        [0.84, 0, -0.55],
        light=1.02,
        steps=25,
    )
    sweep(
        [
            [26, 1507, 34, 5, 4],
            [71, 1468, 61, 13, 10],
            [79, 1416, 68, 14, 10],
            [74, 1362, 75, 8, 6],
            [64, 1320, 86, 0.4, 0.35],
        ],
        [0.83, 0, -0.54],
        light=0.89,
    )
    sweep(
        [
            [40, 1498, 4, 8, 5],
            [90, 1432, 17, 17, 10],
            [97, 1370, 23, 14, 7],
            [90, 1311, 20, 8, 5],
            [69, 1282, 1, 0.5, 0.4],
        ],
        [0.38, 0, -0.92],
        light=0.86,
    )
    # Shoulder drape with separate split tips.
    for k in [0, -1, 1]:
        w = 1 if k == 0 else 0.46
        sweep(
            [
                [60, 1271, -19, 11 * w, 9 * w],
                [63 + k * 5, 1245, 19, 16 * w, 10 * w],
                [65 + k * 11, 1213, 59, 19 * w, 14 * w],
                [73 + k * 15, 1166, 84, 22 * w, 16 * w],
                [78 + k * 16, 1114, 95, 20 * w, 14 * w],
                [79 + k * 16, 1063 + 16 * abs(k), 105, 13 * w, 10 * w],
                [69 + 15 * k, 1010 + 35 * abs(k) - 9 * k, 102 + 5 * k, 0.35, 0.35],
            ],
            [1, 0, 0],
            part=side,
            light=1 if k == 0 else 0.74,
            steps=24,
        )
    # Front accent lock.
    sweep(
        [
            [60, 1268, -10, 5, 6],
            [68, 1214, 67, 6, 6],
            [75, 1164, 101, 9, 6],
            [79, 1105, 109, 9, 5],
            [76, 1049, 114, 0.25, 0.25],
        ],
        [1, 0, 0],
        part=side,
        light=0.94,
    )
    # Lilac gathered fabric ties around the low roots.
    start = len(P)
    sweep(
        [
            [58, 1280, -24, 12, 12],
            [59, 1276, -21, 17, 16],
            [60, 1270, -16, 16, 17],
            [61, 1264, -10, 18, 16],
            [62, 1260, -6, 13, 12],
        ],
        [1, 0, 0],
        part=2 * side,
        n=24,
        steps=9,
    )
    for j in range(start, len(P)):
        a = U[j][0] * 2 * pi
        P[j][1] += 1.6 * sin(5 * a)
        P[j][0] += 1.3 * cos(7 * a)
        C[j][:3] = [v * (0.92 + 0.11 * sin(7 * a)) for v in C[j][:3]]

# Swept fringe. Preserve a clear opening across the irises.
for keys, shade in [
    (
        [
            [-5, 1511, 23, 6, 5],
            [-45, 1486, 69, 18, 11],
            [-63, 1442, 74, 16, 10],
            [-66, 1381, 83, 0.3, 0.3],
        ],
        0.92,
    ),
    (
        [
            [-10, 1513, 26, 9, 6],
            [-37, 1480, 89, 20, 12],
            [-50, 1436, 97, 15, 9],
            [-42, 1396, 102, 0.3, 0.3],
        ],
        1.04,
    ),
    (
        [
            [-6, 1515, 27, 8, 5],
            [-19, 1481, 98, 22, 13],
            [-18, 1428, 109, 19, 11],
            [8, 1383, 110, 0.3, 0.3],
        ],
        1.02,
    ),
    (
        [
            [4, 1512, 26, 10, 6],
            [40, 1485, 75, 21, 11],
            [61, 1434, 80, 22, 12],
            [72, 1375, 80, 0.3, 0.3],
        ],
        0.93,
    ),
    (
        [
            [1, 1516, 31, 10, 6],
            [21, 1480, 96, 24, 14],
            [38, 1429, 103, 21, 10],
            [65, 1381, 97, 0.3, 0.3],
        ],
        1.09,
    ),
    (
        [
            [-8, 1516, 32, 6, 5],
            [-1, 1479, 103, 16, 10],
            [10, 1427, 114, 15, 9],
            [40, 1389, 106, 0.3, 0.3],
        ],
        0.98,
    ),
]:
    lock(keys, np.array([1, 0, 0]), light=shade, steps=22)
lock(
    [
        [-7, 1513, 21, 3, 2],
        [-16, 1534, 21, 4, 2],
        [-2, 1549, 20, 3, 2],
        [22, 1554, 17, 2, 1.5],
        [48, 1547, 12, 0.15, 0.15],
    ],
    np.array([0, 0, 1]),
    n=8,
    steps=22,
)

P = np.array(P)
J = np.zeros((len(P), 4), int)
W = np.zeros_like(J, float)
delta = np.zeros((7, len(P), 3))
for i, (x, y, z) in enumerate(P):
    side = parts[i]
    J[i, :3] = [5, 58, 3]
    t = smooth(1267, 1160, y) if abs(side) == 1 else 0
    low = smooth(1150, 1050, y)
    W[i, :3] = [1 - t, t * (1 - low), t * low]
    if abs(side) == 1:
        delta[int(side > 0), i, 0] = 0.029 * smooth(1250, 1010, y)
        delta[2, i, 2] = 0.038 * smooth(-25, 60, z) * smooth(1090, 1230, y) + 0.026 * t
        delta[2, i, 1] = 0.042 * smooth(1150, 1240, y)
        # Raise the retreating lock over the shoulder during yaw.
        relief = smooth(-16, 46, z) * (1 - t)
        delta[5 + int(side > 0), i] = np.array([-side * 0.019, 0.027, 0.063]) * relief
        delta[3, i, 2] = 0.016 * t
        delta[4, i, 2] = 0.018 * t
    if abs(side) == 2:
        delta[2, i, 1] = 0.042
names = [
    "swingRight",
    "swingLeft",
    "hoodClearance",
    "bodyMass",
    "chestWidth",
    "turnRight",
    "turnLeft",
]
F = np.array(F)
ids, F = reduce(
    P, normals(P, F) * 0.12, np.c_[np.array(C)[:, 0] * 0.18, W[:, 0] * 0.025], F, 11600
)
P = P[ids]
U = np.array(U)[ids]
set_surface(rig, P, F, J[ids], W[ids], np.array(C)[ids], delta[:, ids], names)
rig.g["meshes"][0]["primitives"][0]["attributes"]["TEXCOORD_0"] = len(rig.a)
rig.g["accessors"].append({"componentType": 5126, "type": "VEC2", "count": len(P)})
rig.a.append(np.array(U))


# A pigment ramp in mesh space keeps the notched highlight fixed to the locks.
# Retain the first UV set for painting individual strands.
def png_chunk(kind, data):
    return (
        struct.pack(">I", len(data))
        + kind
        + data
        + struct.pack(">I", zlib.crc32(kind + data))
    )


h, w = 256, 256
v, u = np.mgrid[:h, :w] / 256
wave = 2 * np.abs(2 * (u * 11 % 1) - 1) - 1
line = 0.5 + 0.09 * wave + 0.05 * np.sin(u * 30 * pi)
band = np.clip((0.09 + 0.055 * np.cos(12 * pi * u) - abs(v - line)) * 65, 0, 1)
color = np.array([188, 185, 192]) + band[:, :, None] * np.array([48, 45, 44])
pixels = b"".join(b"\0" + row.tobytes() for row in color.astype("uint8"))
rig.images = [
    b"\x89PNG\r\n\x1a\n"
    + png_chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
    + png_chunk(b"IDAT", zlib.compress(pixels))
    + png_chunk(b"IEND", b"")
]
rig.g["images"] = [{"mimeType": "image/png"}]
rig.g["textures"] = [{"source": 0, "sampler": 0}]
rig.g["samplers"] = [{"wrapS": 10497, "wrapT": 33071}]
rig.g["materials"][0]["pbrMetallicRoughness"]["baseColorTexture"] = {
    "index": 0,
    "texCoord": 1,
}
rig.g["meshes"][0]["primitives"][0]["attributes"]["TEXCOORD_1"] = len(rig.a)
rig.g["accessors"].append({"componentType": 5126, "type": "VEC2", "count": len(P)})
x, y, z = P.T
tail = np.abs(np.array(parts)[ids]) == 1
rig.a.append(np.c_[(x + 0.43 * z) / 120, 0.5 + (y - np.where(tail, 1147, 1462)) / 54])
rig.a[2][:, :3] = np.minimum(1, rig.a[2][:, :3] * 1.96)
save(rig, root / "assets/hair/anya_low_twins.glb")
print(len(P), len(F))
