"""Lucci component authoring in cm. Bake into the existing Studio Cast GLB contract."""

from audit import load
import subprocess
import numpy as np, struct, json, trimesh as tm, hashlib
from pathlib import Path
from scipy.spatial import cKDTree
from scipy.interpolate import CubicSpline
from scipy.spatial.transform import Rotation
from collections import defaultdict
from copy import deepcopy

out = Path("review/lucci-hybrid")
config = json.loads((out / "project.json").read_text())
g, read, digest = load("assets/bodies/beast/beast_hybrid_v1.glb")
assert digest == config["foundation"]["sha256"]
rng = np.random.default_rng(config["seed"])
pal = config["palette"]
skin = g["skins"][0]
nodes = g["nodes"][:-1]
names = [n["name"] for n in nodes]
ib = list(read(skin["inverseBindMatrices"]).reshape(-1, 4, 4))
p = g["meshes"][0]["primitives"][0]
V, N, J, W = [
    read(p["attributes"][k]) for k in ("POSITION", "NORMAL", "JOINTS_0", "WEIGHTS_0")
]


def sculpt(points):
    return np.array(
        json.loads(
            subprocess.check_output(
                ["node", "scripts/lucci/sculpt.mjs", "--points"],
                input=json.dumps(points.tolist()).encode(),
            )
        )
    )


# Keep the original waist band bit-for-bit, including small falloff from chest targets.
previous = json.loads((out / "previous/project.json").read_text())
waist = (V[:, 1] >= 1.20) & (V[:, 1] <= 1.32) & (abs(V[:, 0]) < 0.4)
original = V[waist].copy()
V = sculpt(V * 100) / 100
for key, d in zip(g["meshes"][0]["extras"]["targetNames"], p["targets"]):
    V += read(d["POSITION"]) * config["morphs"].get(key, 0)
    original += read(d["POSITION"])[waist] * previous["morphs"].get(key, 0)
V *= 100
V[waist] = original * 100
F = read(p["indices"]).reshape(-1, 3)
tree = cKDTree(V)
N = tm.Trimesh(V, F, process=False).vertex_normals
chunks = defaultdict(list)


def add(key, mesh, color, bone="Head"):
    if mesh.is_empty:
        return
    if key == "beast_tail_v1":
        mesh = mesh.subdivide().subdivide()
    if key == "inner_skin" and not config["suit"]:
        key = "bareTorso"
    if key in ["ears", "innerEar"]:
        mesh.apply_translation([np.sign(mesh.centroid[0]) * 1.3, -3.9, 4.8])
    if key in ("muzzle", "bridge", "nose", "jaw", "mouth", "beard", "whiskerLines"):
        projection = {
            "muzzle": 3.1,
            "bridge": 1.9,
            "nose": 3.55,
            "jaw": 2.7,
            "mouth": 3.35,
            "beard": 2.8,
            "whiskerLines": 3.1,
        }
        mesh.apply_translation([0, 0, projection[key]])
    chunks[key].append((mesh, color, bone))


def ball(key, c, r, color, bone="Head", tilt=0, detail=2):
    mesh = tm.creation.icosphere(subdivisions=detail)
    mesh.vertices = (mesh.vertices * r) @ Rotation.from_euler(
        "z", tilt, degrees=True
    ).as_matrix().T + c
    add(key, mesh, color, bone)


def tube(key, coords, width, color, bone="Head", sides=10, aspect=1):
    points = np.asarray(coords)
    t = np.arange(len(points))
    u = np.linspace(0, t[-1], max(5, len(t) * 3))
    centers = CubicSpline(t, points)(u)
    radii = np.interp(u, t, width)
    rings = []
    a = np.eye(3)[np.argmin(abs(centers[1] - centers[0]))]
    for center, d, r in zip(centers, np.gradient(centers, axis=0), radii):
        d /= np.linalg.norm(d)
        a -= d * (a @ d)
        a /= np.linalg.norm(a)
        b = np.cross(d, a)
        angle = np.arange(sides) * 2 * np.pi / sides
        rings.append(
            center
            + r * (np.outer(np.cos(angle), a) + aspect * np.outer(np.sin(angle), b))
        )
    loft(key, rings, color, bone)


def loft(key, rings, color, bone):
    rings = np.array(rings)
    m, n, _ = rings.shape
    faces = []
    for k in range(m - 1):
        for i in range(n):
            a = k * n + i
            b = k * n + (i + 1) % n
            faces.extend([[a, b, a + n], [b, b + n, a + n]])
    for i in range(1, n - 1):
        faces.extend(
            [[0, i + 1, i], [n * (m - 1), n * (m - 1) + i, n * (m - 1) + i + 1]]
        )
    mesh = tm.Trimesh(rings.reshape(-1, 3), faces, process=False)
    if mesh.volume < 0:
        mesh.invert()
    add(key, mesh, color, bone)


def rings(key, rows, color, bone="Head", count=40):
    a = np.arange(count) * 2 * np.pi / count
    loft(
        key,
        [
            np.c_[np.cos(a) * x, np.full(count, y), np.sin(a) * z + offset]
            for y, x, z, offset in rows
        ],
        color,
        bone,
    )


def panel(key, points, color, bone):
    v = np.array(points, float)
    m = tm.Trimesh(v, [[0, i, i + 1] for i in range(1, len(v) - 1)], process=False)
    add(key, m, color, bone)


def rgb(c):
    return (np.array(list(bytes.fromhex(pal.get(c, c)))) / 255.0) ** 2.2


def spots(v):
    x, y, z = v.T
    # Object-space rosettes baked on the rest surface, independent of camera and pose.
    # Warp the sampling field continuously across joints. Scale spots on the
    # neck and forearms up relative to the distal paws.
    coords = np.c_[x / 6.8, y / 7.8 + 1.7 * np.tanh((y - 30) / 21), z / 6.6]
    coords += 0.105 * np.sin(coords[:, [2, 0, 1]] * 1.77 + coords * 0.63)
    cell = np.floor(coords).astype(int)
    distances = np.full(len(x), 99.0)
    for delta in np.ndindex(3, 3, 3):
        q = cell + np.array(delta) - 1
        noise = (
            np.sin(
                q
                @ np.array([[23.0, 53.0, 71.0], [73.0, 19.0, 43.0], [41.0, 29.0, 89.0]])
                * 3.7
            )
            * 10875
        )
        center = q + 0.18 + 0.64 * (noise % 1)
        v0 = coords - center
        angle = np.arctan2(v0[:, 0] + 0.4 * v0[:, 2], v0[:, 1] - 0.65 * v0[:, 2])
        phase = noise[:, 0] % 6.28
        radius = 0.32 + 0.13 * (noise[:, 1] % 1)
        radius *= (
            1 + 0.14 * np.sin(3 * angle + phase) + 0.08 * np.cos(5 * angle - phase)
        )
        d = np.linalg.norm(v0, axis=1) / radius
        broken = (noise[:, 2] % 1 > 0.3) & (y > 21)
        notch = 0.28 * np.maximum(0, np.cos(2 * angle + phase)) ** 4
        edge = np.where(broken, np.maximum(d - 1, 0.43 + notch - d), d - 0.84)
        distances = np.minimum(distances, edge)
    amount = np.clip(0.58 - distances * 5, 0, 1)
    gold = rgb("fur") * (1 - 0.28 * np.clip((-z - 2) / 17, 0, 1)[:, None])
    return gold * (1 - amount[:, None]) + rgb("spot") * amount[:, None]


def cut(faces, vertices=V):
    ids, local = np.unique(faces.ravel(), return_inverse=True)
    return tm.Trimesh(vertices[ids], local.reshape(-1, 3), process=False), ids


x, y, z = V[F].mean(1).T
# Partition along shared edges, preserving a removable inner skin.
arm = (abs(x) > 40) & (y < 168) & (y > 75)
exposed = (arm & (y < 140)) | (y < 48) | ((y > 180) & (abs(x) < 22))
body = y < 203
for key, mask in [("beast_fur_v1", body & exposed), ("inner_skin", body & ~exposed)]:
    mesh, ids = cut(F[mask])
    if key == "beast_fur_v1":
        for _ in range(2):
            mesh = mesh.subdivide()
    add(key, mesh, spots, None)
if config["suit"]:
    trousers = body & (y < 119) & ~arm & (y > 43)
    opening = (abs(x) < 6) & (abs(y - 110) < 6) & (z < -11)
    jacket = body & ~trousers & (y >= 119) & (y < 196) & (~arm | (y > 135))
    # Region-specific ease on the fitted surface. Preserve chest shape while softening garment folds.
    for key, mask, ease, color in [
        ("trousers", trousers & ~opening, 1.8, "trousers"),
        ("jacket", jacket, 2.1, "jacket"),
    ]:
        mesh, ids = cut(F[mask], V + N * ease)
        tm.smoothing.filter_taubin(mesh, iterations=3)
        add(key, mesh, color, None)
    rings(
        "jacket",
        [
            (109, 26, 18, 0),
            (111, 27, 19, 0),
            (128, 24, 17, 0),
            (144, 27, 22, 0),
            (161, 35, 26, 0),
            (170, 36, 27, 0),
            (180, 36, 25, 0),
            (186, 31, 21, 0),
        ],
        "jacket",
        None,
    )
    for s in [-1, 1]:
        panel(
            "lapels",
            [
                (s * a, b, c)
                for a, b, c in [
                    (25, 180, 31),
                    (18, 174, 33),
                    (23, 172, 33),
                    (0, 148, 26),
                    (6, 165, 32),
                    (13, 181, 32),
                ]
            ],
            "45414d",
            None,
        )
        tube(
            "lapels",
            [(s * 23, 172, 33.3), (s * 13, 162, 32), (0, 148, 26.3)],
            [0.32, 0.33, 0.2],
            "100f15",
            None,
        )
        tube(
            "cuffs",
            [(s * 59, 141, 2), (s * 60, 139, 2), (s * 62, 134, 3), (s * 63, 130, 4)],
            [14.6, 15.4, 15.6, 15.2],
            "52484a",
            None,
            28,
        )
        tube(
            "trousers",
            [(s * 33, 51, 0), (s * 33, 46, -3), (s * 34, 41, -6), (s * 34, 39, -7)],
            [13.8, 14, 13, 12],
            "trousers",
            None,
            28,
        )
    panel("shirt", [(-13, 180, 29), (0, 153, 26), (13, 180, 29)], "e8dbce", None)
    ball("tie", (0, 169, 30), (3, 3, 1.8), "fff8ef", None)
    panel(
        "tie",
        [(0, 169, 31), (-2.5, 160, 30), (0, 156, 29), (2.5, 160, 30)],
        "fff8ef",
        None,
    )
    panel("pocket", [(19, 167, 32), (25, 171, 31), (27, 167, 30)], "fff6ee", None)
    for yy, zz in [(148, 24), (138, 21), (128, 17.5), (118, 18.5)]:
        ball("buttons", (0, yy, zz), (1.3, 1.3, 0.7), "121118", None)
# Feline skull and forward planes
rings(
    "beast_head_feline_v1",
    [
        (199, 6, 7, 6),
        (201, 9, 10, 5),
        (207, 12, 12, 4),
        (213, 14, 13, 3),
        (221, 13, 12, 2),
        (227, 11, 10, 1),
        (230, 6, 6, 1),
    ],
    "fur",
)
for s in [-1, 1]:

    def path(coords):
        return [(s * x, y, z) for x, y, z in coords]

    ball(
        "cheeks", (s * 8.5, 210.7, 11), (6.45, 6.4, 6.1), spots, tilt=-s * 30, detail=4
    )
    ball(
        "muzzle",
        (s * 4.05, 208.25, 16.4),
        (5.94, 3.75, 5.35),
        "cream",
        tilt=s * 12,
        detail=3,
    )
    tube(
        "ears",
        path([(10, 217, 1), (14, 220, 2), (17, 225, 1)]),
        [4.8, 4, 0.2],
        "fur",
        sides=18,
    )
    panel(
        "innerEar",
        path([(11, 218, 6), (15, 220, 6.3), (16, 224, 3), (11, 222, 5)]),
        "673a29",
        "Head",
    )
    # Connect the brow ridge to the cheek and forehead in profile.
    ball(
        "cheeks",
        (s * 5.9, 215.45, 12.95),
        (5.85, 4.05, 4.86),
        "cf761d",
        tilt=s * 23,
        detail=3,
    )
    # Swept orbital rim with a sliver of gold exposed under the brow.
    tube(
        "eyeLiner",
        path(
            [
                (2.1, 213.6, 17),
                (5.5, 214.6, 16.95),
                (8.7, 215.85, 15.2),
                (12.1, 218.5, 11),
            ]
        ),
        [0.16, 2.26, 1.78, 0.04],
        "110e13",
        sides=16,
    )
    tube(
        "eyes",
        path(
            [
                (2.65, 213.65, 18.5),
                (5.6, 214.6, 18.62),
                (8.5, 215.6, 17),
                (10.45, 217.15, 14.3),
            ]
        ),
        [0.045, 1.34, 1.06, 0.025],
        "fff1bb",
        sides=16,
    )
    ball("iris", (s * 5.28, 214.53, 19.83), (1.08, 1.24, 0.49), "ffad0b", detail=3)
    ball("pupil", (s * 5.28, 214.53, 20.22), (0.31, 1.18, 0.22), "0e090d")
    ball("catchlight", (s * 4.88, 214.85, 20.46), (0.18, 0.17, 0.085), "ffffff")
    tube(
        "brows",
        path(
            [
                (1.8, 213.7, 19.25),
                (4.7, 215.76, 19.45),
                (8.8, 218.2, 16.45),
                (13.5, 219.9, 9.8),
            ]
        ),
        [0.17, 1.03, 1.38, 0.025],
        "160f15",
        sides=14,
    )
    tube(
        "markings",
        path([(1, 222.3, 14), (3.8, 219.3, 15.5), (2.4, 216.2, 18.65)]),
        [1.1, 0.82, 0.045],
        "spot",
    )
    tube(
        "markings",
        path([(11.6, 217, 12.6), (9.25, 213.45, 16.9), (7.6, 210.7, 18.6)]),
        [1.04, 0.8, 0.05],
        "140d13",
    )
    tube(
        "markings",
        path([(3.1, 213.4, 18.55), (4.35, 212.65, 18.5), (6.6, 211, 18.6)]),
        [0.48, 0.55, 0.025],
        "281519",
    )
    tube(
        "cheeks",
        path([(8, 211.3, 15.9), (11.8, 211.9, 14.6), (15.6, 213.4, 9.9)]),
        [1.45, 2.13, 0.035],
        "e78c22",
    )
    # Nose folds, whisker pores and curled upper lip.
    for i in range(2):
        tube(
            "bridge",
            path(
                [
                    (0.2, 213.2 + i * 0.88, 20.24),
                    (1.5, 213.45 + i * 0.88, 19.97),
                    (3.45, 214.65 + i * 0.88, 17.35),
                ]
            ),
            [0.04, 0.24, 0.025],
            "8c481e",
        )
    for x, y in [(4, 208.7), (5.55, 208.35), (7, 208.9), (4.65, 207.62), (6, 207.55)]:
        z = 16.4 + 5.35 * np.sqrt(
            1 - ((x - 4.05) / 5.94) ** 2 - ((y - 208.25) / 3.75) ** 2
        )
        ball("whiskerLines", (s * x, y, z), (0.18, 0.145, 0.13), "563227")
    tube(
        "mouth",
        path([(7.2, 205.1, 19.6), (9.4, 206.5, 16.6), (10.4, 208.55, 13.7)]),
        [0.44, 0.56, 0.03],
        "261419",
        "Jaw",
    )
    # Upper canines follow the skull while the jaw curls under them.
    tube(
        "canines",
        path(
            [
                (6.14, 205.67, 22.75),
                (6.1, 204.45, 23.03),
                (5.87, 202.65, 22.69),
                (5.38, 201.57, 21.93),
            ]
        ),
        [1.06, 0.97, 0.58, 0.035],
        "fff2d0",
        sides=16,
    )
    tube(
        "canines",
        path([(7.68, 206, 21.95), (7.65, 204.75, 22.05), (7.23, 203.42, 21.74)]),
        [0.64, 0.56, 0.025],
        "e8d6b7",
        sides=12,
    )
    for a, b, c in [
        (10, 212, 16),
        (11, 210, 15.7),
        (8.3, 211.4, 16.4),
        (12, 214, 14),
        (7, 220, 13.4),
        (9, 219, 12.4),
        (5, 221, 14),
        (11, 217, 12),
    ]:
        ball("markings", (s * a, b, c), (0.86, 1.03, 0.55), "spot", tilt=s * 25)
    for i in range(3):
        tube(
            "whiskerLines",
            path(
                [
                    (4, 207 + i * 0.75, 21.48),
                    (7, 207 + i * 0.65, 20.6),
                    (10, 206 + i, 18),
                ]
            ),
            [0.09, 0.115, 0.025],
            "49332a",
        )
    tube(
        "beard",
        path([(8, 205, 18), (9, 203, 16), (6, 199, 14), (3, 198, 14), (0, 199, 15)]),
        [0.15, 0.82, 1.35, 1.95, 1.4],
        "16131a",
        "Jaw",
    )
rings(
    "jaw",
    [
        (197.6, 3.8, 3.1, 13),
        (199, 6.2, 4.7, 13),
        (202, 7.9, 5.7, 13.5),
        (205, 8.8, 6.3, 13),
        (207, 7.5, 5, 12),
    ],
    "cream",
    "Jaw",
)
ball("bridge", (0, 213, 15.7), (3.55, 6, 4.5), "fur")
rings(
    "nose",
    [
        (208.8, 0.5, 0.6, 21),
        (210.8, 4.35, 2.4, 20.7),
        (212.2, 4.45, 1.9, 20.5),
        (212.7, 2, 1, 20),
    ],
    "151219",
    count=18,
)
# Dark oral recess follows the curved bite line in three dimensions.
arc = np.linspace(0, 2 * np.pi, 18, endpoint=False)
sections = []
for x in np.linspace(-9.35, 9.35, 45):
    u = abs(x) / 9.35
    high = 205.28 + 1.6 * u**3 - 0.5 * np.sin(np.pi * u)
    low = 201.88 + 4.88 * u**3
    z = 19.05 - 3.7 * u**3
    sections.append(
        np.c_[
            np.full(len(arc), x),
            (high + low) / 2 + (high - low) / 2 * np.cos(arc),
            z - 1.15 + 1.15 * np.sin(arc),
        ]
    )
loft("mouth", sections, "200f17", "Jaw")
tube(
    "nose",
    [(0, 209, 21.9), (0, 207, 21.32), (0, 205.12, 20.05)],
    [0.24, 0.18, 0.38],
    "301c19",
)
for x in [-3.55, -2.15, -0.72, 0.72, 2.15, 3.55]:
    tube(
        "canines",
        [(x, 205.28, 22.64), (x, 204.7, 22.7), (x * 0.98, 204.22, 22.5)],
        [0.83, 0.75, 0.57],
        "f7e7c7",
        sides=10,
    )
tube(
    "beard",
    [(0, 202, 19), (0, 200, 18), (0, 197, 16)],
    [1.2, 1.35, 2.2],
    "15131a",
    "Jaw",
)
if config["mane"]:
    ball("beast_mane_lucci_v1", (0, 222, -2), (13, 7, 12), "hair")
    for layer in range(3):
        for i, a in enumerate(np.linspace(-1.8, 1.8, 17)):
            side = np.sin(a)
            back = -np.cos(a)
            base = 11 + layer * 3.1
            points = []
            for k in range(8):
                r = base + 2.45 * k + 1.7 * np.sin(k * 3 + i)
                points.append(
                    (
                        side * r + np.sin(k * 2 + i) * 1.65,
                        220 - k * (5.7 + layer * 0.55) - rng.uniform(0, 1.7),
                        back * r - 1.28 * k + 1,
                    )
                )
            tube(
                "beast_mane_lucci_v1",
                points,
                [1, 3.9, 4.4, 4.6, 4.9, 4.3, 3.4, 0.08],
                rng.choice(["312932", "17151c", "3f3541", "211d23"]),
                sides=8,
            )
for s in [-1, 1]:
    # Broad overlapping locks. Flatten the cross section towards the chest
    # and sweep the tips out over the lapels.
    tube(
        "ruff",
        [(s * 20, 190, 13), (s * 16, 189, 21), (s * 9, 185, 26), (0, 182, 27)],
        [3.8, 5.7, 5.6, 5.2],
        "f3dabc",
        "UpperChest",
        16,
    )
    for row in range(2):
        for i in range(6):
            u = (i + 0.48 * row) / 5.5
            x0 = 25 * (1 - u)
            y0 = 195 - 8 * u - 4 * row + rng.uniform(-1.1, 1.1)
            z0 = 19 + 10 * u + row * 3
            dx = 6 - 11 * u + rng.uniform(-2, 2)
            length = 9 + 4 * u + rng.uniform(-3, 3)
            tip = np.array([s * (x0 + dx), y0 - length, z0 + 9])
            root = np.array([s * x0 * 0.83, y0 - 1, z0 - 11])
            mid = np.array([s * x0, y0, z0 + 4])
            sections = []
            for t, width in [
                (0, 3.7),
                (0.27, 5.4),
                (0.52, 4.8),
                (0.76, 3.1),
                (0.94, 1),
                (1, 0.035),
            ]:
                c = root * (1 - t) ** 2 + 2 * t * (1 - t) * mid + t * t * tip
                c[2] += 5.2 * np.sin(t * np.pi)
                angles = np.arange(12) * np.pi / 6
                sections.append(
                    c
                    + width * np.outer(np.cos(angles), [s, 0.22, 0.03])
                    + width * np.outer(np.sin(angles), [0, 0.49, 0.66])
                )
            loft(
                "ruff",
                sections,
                rng.choice(["fff1da", "ecd1b0", "ffe7c5"]),
                "UpperChest",
            )
    for i in range(3):
        tube(
            "ruff",
            [
                (s * 14, 187, 9 - i * 5),
                (s * 21, 190, 12 - i * 5),
                (s * (31 + i), 194 - i * 2, 14 - i * 5),
            ],
            [4.6, 4.8, 0.08],
            "ffebcd",
            "UpperChest",
            12,
        )
    side = "Left" if s == 1 else "Right"
    for i in range(4):
        x0 = s * (28.5 + 7 * i)
        tube(
            "toeClaws",
            [(x0, 5, 22), (x0, 5, 25), (x0, 3, 28), (x0, 0.3, 29)],
            [2.2, 2.1, 1.4, 0.07],
            "261e21",
            side + "Toe" + str(i),
        )
    for i, d in enumerate(["Index", "Middle", "Ring", "Little", "Thumb"]):
        pos = -ib[names.index(side[0] + d + "2")][3, :3] * 100
        tube(
            "handClaws",
            [
                pos,
                pos + [-s * 1.8, -2.6, 0],
                pos + [-s * 4.5, -3.7, 0],
                pos + [-s * 6.6, -3, 0],
                pos + [-s * 7.6, -1.5, 0],
            ],
            [1.72, 1.53, 1.02, 0.47, 0.035],
            "201921",
            side[0] + d + "Claw",
        )
if config["hat"]:
    rings(
        "brim",
        [(222, 21, 19, 1), (222.8, 22, 20, 1), (223.5, 22, 20, 1), (224, 20, 18, 1)],
        "16151b",
    )
    rings(
        "topHat",
        [
            (223, 14, 13, 1),
            (225, 14, 13, 1),
            (241, 15.8, 14, 1),
            (243, 16.3, 14.4, 1),
            (243.6, 16, 14, 1),
        ],
        "19181f",
    )
    rings("ribbon", [(224, 14.4, 13.3, 1), (229, 14.9, 13.6, 1)], "band")
if config["tail"]:
    if config["suit"]:
        arc = np.linspace(0, 2 * np.pi, 20)
        tube(
            "tailSeam",
            np.c_[6.4 * np.cos(arc), 110 + 6.2 * np.sin(arc), np.full(20, -21)],
            np.full(20, 0.8),
            "39333c",
            "Hips",
        )
    path = np.array(
        [
            [0, 110, -13],
            [0, 106, -23],
            [-2, 95, -32],
            [-6, 79, -38],
            [-11, 61, -40],
            [-17, 45, -42],
            [-27, 31, -39],
            [-41, 23, -33],
            [-54, 20, -23],
            [-62, 21, -10],
            [-66, 26, 1],
            [-66, 32, 7],
        ],
        float,
    )
    for i, c in enumerate(path):
        parent = names.index("Hips") if not i else len(nodes) - 1
        nodes[parent].setdefault("children", []).append(len(nodes))
        names.append("Tail%02d" % i)
        nodes.append(
            dict(name=names[-1], translation=(c / 100 + ib[parent][3, :3]).tolist())
        )
        mat = np.eye(4)
        mat[3, :3] = -c / 100
        ib.append(mat)
    tube("beast_tail_v1", path, np.linspace(5.1, 3.3, len(path)), spots, "tail", 20)
    tube(
        "tailTip",
        [path[-2], path[-1], [-63, 37, 10]],
        [3.6, 3.7, 0.2],
        "spot",
        "tail",
        18,
    )
# All skinned parts use the same master skeleton. Transfer only within the authored body revision.
buf = bytearray()
claws = []
for prefix in ["L", "R"]:
    for digit in ["Index", "Middle", "Ring", "Little", "Thumb"]:
        stem = prefix + digit
        parent = names.index(stem + "2")
        nodes[parent].setdefault("children", []).append(len(nodes))
        names.append(stem + "Claw")
        nodes.append(dict(name=names[-1], translation=[0, 0, 0]))
        ib.append(ib[parent].copy())
        claws.append(stem)
doc = dict(
    asset=dict(version="2.0", generator="Morphora"),
    scenes=[dict(nodes=[0])],
    scene=0,
    nodes=nodes,
    accessors=[],
    bufferViews=[],
    meshes=[],
    materials=[
        dict(
            name="StudioPigment",
            doubleSided=True,
            pbrMetallicRoughness=dict(metallicFactor=0, roughnessFactor=0.81),
        )
    ],
    animations=[],
)


def put(a, kind="VEC3", dtype="<f4"):
    a = np.asarray(a, dtype=dtype)
    i = len(doc["accessors"])
    doc["bufferViews"].append(dict(buffer=0, byteOffset=len(buf), byteLength=a.nbytes))
    buf.extend(a.tobytes())
    buf.extend(bytes(-len(buf) % 4))
    entry = dict(
        bufferView=i,
        componentType={"<f4": 5126, "<u2": 5123, "<u4": 5125}[dtype],
        count=len(a),
        type=kind,
    )
    if kind in ["VEC3", "SCALAR"]:
        entry.update(
            min=np.atleast_1d(a.min(0)).tolist(), max=np.atleast_1d(a.max(0)).tolist()
        )
    doc["accessors"].append(entry)
    return i


doc["skins"] = [
    dict(
        joints=list(range(len(names))), skeleton=0, inverseBindMatrices=put(ib, "MAT4")
    )
]


def weights(pts, bone):
    js = np.zeros((len(pts), 4), int)
    ws = np.zeros_like(js, float)
    ws[:, 0] = 1
    if bone == "tail":
        dist, idx = cKDTree(path).query(pts, k=2)
        js[:, :2] = idx + names.index("Tail00")
        ws[:, :2] = 1 / (dist + 0.1) ** 2
        ws /= ws.sum(1, keepdims=True)
    elif bone:
        js[:, 0] = names.index(bone)
    else:
        dist, idx = tree.query(pts, k=4)
        for i in range(len(pts)):
            data = np.bincount(
                J[idx[i]].flatten(),
                (W[idx[i]] / (dist[i, :, None] + 0.01) ** 2).flatten(),
                minlength=len(names),
            )
            js[i] = np.argsort(-data)[:4]
            ws[i] = data[js[i]] / data[js[i]].sum()
    return js, ws


components = []
# Allow project overrides without modifying the shared foundation.
aliases = {
    "beast_head_feline_v1": [
        "beast_head_feline_v1",
        "bridge",
        "cheeks",
        "jaw",
        "muzzle",
        "canines",
        "nose",
        "ears",
        "innerEar",
        "eyes",
        "iris",
        "pupil",
        "catchlight",
        "eyeLiner",
        "brows",
        "markings",
        "mouth",
        "whiskerLines",
        "beard",
    ],
    "beast_fur_v1": ["beast_fur_v1", "inner_skin"],
    "beast_mane_lucci_v1": ["beast_mane_lucci_v1"],
    "beast_spots_lucci_v1": ["markings", "beast_fur_v1"],
    "beast_claws_v1": ["handClaws", "toeClaws"],
    "beast_digitigrade_v1": ["beast_fur_v1", "toeClaws"],
    "beast_tail_v1": ["beast_tail_v1", "tailTip", "tailSeam"],
    "lucci_suit_v2": [
        "jacket",
        "trousers",
        "buttons",
        "cuffs",
        "lapels",
        "shirt",
        "tie",
        "pocket",
    ],
    "lucci_hat_v2": ["brim", "ribbon", "topHat"],
    "lucci_ruff_v2": ["ruff"],
}

if config["suit"]:
    garments = [m for k in ("jacket", "trousers") for m, _, _ in chunks[k]]
    # Transfer the torso correction to the existing trim and waist loft.
    trim = [
        m
        for k in ("lapels", "tie", "shirt", "buttons", "pocket", "ruff")
        for m, _, _ in chunks[k]
    ]
    trim.append(chunks["jacket"][-1][0])
    shaped = sculpt(np.vstack([m.vertices for m in trim]))
    for m in trim:
        n = len(m.vertices)
        m.vertices, shaped = shaped[:n], shaped[n:]
    # Keep the pocket square and lapel folds clear of the projected pectorals.
    for key, offset in [("pocket", 4.6), ("lapels", 2.3), ("tie", 1.6), ("shirt", 1.2)]:
        for part, _, _ in chunks[key]:
            part.vertices[:, 2] += offset * np.clip(
                (part.vertices[:, 1] - 148) / 15, 0, 1
            )
    fitted = (
        np.array(
            json.loads(
                subprocess.check_output(
                    ["node", "scripts/lucci/fit.mjs"],
                    input=json.dumps(
                        (np.vstack([m.vertices for m in garments]) / 100).tolist()
                    ).encode(),
                )
            )
        )
        * 100
    )
    for m in garments:
        count = len(m.vertices)
        m.vertices, fitted = fitted[:count], fitted[count:]
for key, items in chunks.items():
    mesh = tm.util.concatenate([m for m, _, _ in items])
    c = np.vstack(
        [
            color(m.vertices)
            if callable(color)
            else np.tile(rgb(color), (len(m.vertices), 1))
            for m, color, _ in items
        ]
    )
    js, ws = map(np.vstack, zip(*(weights(m.vertices, bone) for m, _, bone in items)))
    attrs = dict(
        POSITION=put(mesh.vertices / 100),
        NORMAL=put(mesh.vertex_normals),
        COLOR_0=put(c),
        JOINTS_0=put(js, "VEC4", "<u2"),
        WEIGHTS_0=put(ws, "VEC4"),
    )
    doc["scenes"][0]["nodes"].append(len(nodes))
    nodes.append(
        dict(name=key, skin=0, mesh=len(doc["meshes"]), extras=dict(component=key))
    )
    doc["meshes"].append(
        dict(
            name=key,
            primitives=[
                dict(
                    attributes=attrs,
                    indices=put(mesh.faces.flatten(), "SCALAR", "<u4"),
                    material=0,
                )
            ],
        )
    )
    components.append(
        dict(
            id=key,
            version="1.2.0"
            if key in aliases["beast_head_feline_v1"]
            else "1.1.0"
            if key
            not in (
                "beast_mane_lucci_v1",
                "topHat",
                "brim",
                "ribbon",
                "tailTip",
                "tailSeam",
                "beast_tail_v1",
            )
            else "1.0.0",
            compatibleWith=digest,
            source="scripts/lucci/build.py",
            vertices=len(mesh.vertices),
            triangles=len(mesh.faces),
        )
    )
sprint = deepcopy(next(a for a in g["animations"] if a["name"] == "Run"))
sprint["name"] = "Sprint"
for source in [*g["animations"], sprint]:
    clip = dict(
        name={"Run": "Run_Forward", "Walk": "Walk_Forward"}.get(
            source["name"], source["name"]
        ),
        channels=deepcopy(source["channels"]),
        samplers=[],
    )
    for channel, sampler in zip(source["channels"], source["samplers"]):
        time = read(sampler["input"]).flatten()
        if source is sprint:
            time = time / 1.28
        clip["samplers"].append(
            dict(
                input=put(time, "SCALAR"),
                output=put(
                    read(sampler["output"]),
                    "VEC4" if channel["target"]["path"] == "rotation" else "VEC3",
                ),
            )
        )
    if config["tail"]:
        for i in range(len(path)):
            phase = time / time[-1] * np.pi * 2 - i * 0.45
            q = Rotation.from_euler(
                "xy", np.c_[np.sin(phase) * 0.75, np.cos(phase) * 1.75], degrees=True
            ).as_quat()
            if i == 0 and source["name"] in ("Crouch", "Land"):
                lift = 13 if source["name"] == "Crouch" else 6
                q = (
                    Rotation.from_euler(
                        "z",
                        (-lift * np.sin(np.pi * time / time[-1]) ** 2)[:, None],
                        degrees=True,
                    )
                    * Rotation.from_quat(q)
                ).as_quat()
            clip["channels"].append(
                dict(
                    sampler=len(clip["samplers"]),
                    target=dict(node=names.index("Tail00") + i, path="rotation"),
                )
            )
            clip["samplers"].append(
                dict(input=put(time, "SCALAR"), output=put(q, "VEC4"))
            )
    doc["animations"].append(clip)
# Breathing and tail follow-through use the hybrid pivots.
idle = dict(name="Idle", channels=[], samplers=[])
for joint, scale in [("UpperChest", 1.15), ("Head", -1.4)] + (
    [(f"Tail{i:02}", 1.4) for i in range(12)] if config["tail"] else []
):
    t = np.linspace(0, 3, 61)
    q = Rotation.from_euler(
        "xy",
        np.c_[
            np.sin(2 * np.pi * t / 3) * scale,
            np.cos(2 * np.pi * t / 3 - names.index(joint) * 0.36) * scale,
        ],
        degrees=True,
    ).as_quat()
    idle["channels"].append(
        dict(
            sampler=len(idle["samplers"]),
            target=dict(node=names.index(joint), path="rotation"),
        )
    )
    idle["samplers"].append(dict(input=put(t, "SCALAR"), output=put(q, "VEC4")))
doc["animations"].insert(0, idle)
grip = deepcopy(idle)
grip["name"] = "Grip"
t = np.linspace(0, 3, 61)
for stem in claws:
    for suffix, angle in [("0", 14), ("1", 24), ("2", 18), ("Claw", 24)]:
        curl = np.sin(t * np.pi / 3) ** 2 * angle * (-1 if stem[0] == "L" else 1)
        if "Thumb" in stem:
            curl *= -0.6
        q = Rotation.from_euler("z", curl[:, None], degrees=True).as_quat()
        grip["channels"].append(
            dict(
                sampler=len(grip["samplers"]),
                target=dict(node=names.index(stem + suffix), path="rotation"),
            )
        )
        grip["samplers"].append(dict(input=put(t, "SCALAR"), output=put(q, "VEC4")))
doc["animations"].append(grip)
doc["buffers"] = [dict(byteLength=len(buf))]


def encode():
    b = json.dumps(doc, separators=(",", ":")).encode()
    b += b" " * (-len(b) % 4)
    return (
        struct.pack("<4sIII4s", b"glTF", 2, 28 + len(b) + len(buf), len(b), b"JSON")
        + b
        + struct.pack("<I4s", len(buf), b"BIN\0")
        + buf
    )


clearance = json.loads(
    subprocess.check_output(["node", "scripts/lucci/contact.mjs"], input=encode())
)
for clip in doc["animations"]:
    if clip["name"] not in clearance:
        continue
    hips = next(
        c
        for c in clip["channels"]
        if c["target"] == dict(node=names.index("Hips"), path="translation")
    )
    accessor = doc["accessors"][clip["samplers"][hips["sampler"]]["output"]]
    view = doc["bufferViews"][accessor["bufferView"]]
    positions = np.frombuffer(
        buf, dtype="<f4", count=accessor["count"] * 3, offset=view["byteOffset"]
    ).reshape(-1, 3)
    positions[:, 1] += clearance[clip["name"]]
    accessor.update(min=positions.min(0).tolist(), max=positions.max(0).tolist())
data = encode()
asset = out / (config["id"] + ".glb")
asset.write_bytes(data)
(out / "recipe.json").write_text(
    json.dumps(
        dict(
            **config,
            modules={
                key: [part for part in parts if part in chunks]
                for key, parts in aliases.items()
                if any(part in chunks for part in parts)
            },
            components=components,
            sha256=hashlib.sha256(data).hexdigest(),
        ),
        indent=2,
    )
)
