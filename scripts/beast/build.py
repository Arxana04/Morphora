"""Editable bilateral muscle fields in centimetres. Y up, Z forward."""

import numpy as np, trimesh, fast_simplification as fs
from skimage.measure import marching_cubes

step = 0.68
origin = np.array([-88, -4, -38])
field = np.full((260, 360, 112), 100, dtype="f")
bones = {}


def bone(name, parent, *p):
    bones[name] = (parent, np.array(p, dtype=float))


def mass(x, y, z, a, b, c, k=3, tilt=0, pitch=0):
    center = np.array([x, y, z])
    t, u = np.radians([tilt, pitch])
    extent = (
        np.array(
            [
                a + abs(np.sin(t)) * b,
                b + abs(np.sin(t)) * a + abs(np.sin(u)) * c,
                c + abs(np.sin(u)) * b,
            ]
        )
        + k
        + 4
    )
    low = np.maximum(0, ((center - extent - origin) / step).astype(int))
    high = np.minimum(field.shape, ((center + extent - origin) / step).astype(int))
    s = tuple(slice(i, j) for i, j in zip(low, high))
    X, Y, Z = np.ogrid[s]
    X = X * step + origin[0] - x
    Y = Y * step + origin[1] - y
    Z = Z * step + origin[2] - z
    X, Y = X * np.cos(t) - Y * np.sin(t), X * np.sin(t) + Y * np.cos(t)
    Y, Z = Y * np.cos(u) + Z * np.sin(u), Z * np.cos(u) - Y * np.sin(u)
    d = (np.sqrt((X / a) ** 2 + (Y / b) ** 2 + (Z / c) ** 2) - 1) * min(a, b, c)
    v = field[s]
    v[:] = np.minimum(d, v) - np.maximum(k - abs(d - v), 0) ** 2 / (4 * k)


bone("Root", None, 0, 0, 0)
for n, p, y, z in [
    ("Hips", "Root", 108, 0),
    ("Spine", "Hips", 126, 0),
    ("Chest", "Spine", 150, 0),
    ("UpperChest", "Chest", 173, 0),
    ("Neck", "UpperChest", 194, 0),
    ("Head", "Neck", 204, 1),
    ("Jaw", "Head", 210, 5),
]:
    bone(n, p, 0, y, z)
mass(0, 110, 0, 23, 21, 15)
mass(0, 132, 0, 21, 28, 15, 6)
mass(0, 161, 0, 33, 32, 20, 6)
mass(0, 177, 0, 39, 19, 20, 5)
mass(0, 196, 0, 13, 19, 12, 6)
mass(0, 219, 1, 10.8, 13.5, 11.5, 2)
mass(0, 211, 6, 9, 10, 8, 2)
mass(0, 213, 13, 1.7, 4, 2.2, 1)
mass(0, 204, 10, 5, 4, 4, 2)
for sign, side in [(1, "Left"), (-1, "Right")]:

    def m(x, y, z, a, b, c, k=3, t=0, r=0):
        mass(sign * x, y, z, a, b, c, k, t * sign, r)

    def joint(n, p, x, y, z):
        bone(
            side + n,
            side + p if p not in ["Hips", "Head", "UpperChest"] else p,
            x * sign,
            y,
            z,
        )

    joint("Eye", "Head", 4, 216, 11)
    m(4, 218, 11, 5, 1.7, 2, 1, -8)
    m(17, 187, -4, 11, 24, 12, 4, -61)
    m(7, 192, 7, 4, 13, 5, 3, -13)
    m(17, 172, 15, 18, 14, 12, 1.6, 3)
    m(21, 161, -9, 14, 29, 12, 4, 25)
    m(12, 175, -15, 10, 24, 9, 2, 28)
    m(27, 169, -15, 9, 15, 7, 2, -39)
    m(18, 154, -13, 8, 17, 8, 2, 32)
    m(7, 143, -11, 6, 25, 6, 2)
    m(17, 139, 5, 6, 21, 9, 2, 12)
    for i in range(3):
        m(7, 154 - i * 10, 16 - i * 1.45, 7.5, 6.4, 5, 1.35, 4)
        m(20 - i * 2, 155 - i * 7, 11, 4, 10, 5, 1.6, 41)
    m(7, 119, 11, 8, 16, 5, 3, 15)
    m(11, 104, -10, 13, 16, 12, 2)
    joint("Shoulder", "UpperChest", 12, 184, 0)
    joint("UpperArm", "Shoulder", 39, 178, 0)
    joint("LowerArm", "UpperArm", 57, 146, 1)
    joint("Hand", "LowerArm", 68, 115, 6)
    m(40, 175, 0, 15, 17, 16, 4, -35)
    m(49, 159, -5, 11, 21, 11, 3, -29)
    m(49, 157, 6, 10, 17, 10, 2, -28)
    m(57, 145, 0, 9, 12, 9, 3, -22)
    m(63, 134, 3, 11, 18, 11, 3, -19, -9)
    m(66, 124, 5, 8, 16, 8, 3, -14, -13)
    m(65, 132, 10, 5, 16, 5, 2, -20)
    m(68, 115, 6, 7, 10, 7)
    m(68, 106, 7, 7, 11, 10, 2)
    for i, digit in enumerate(["Index", "Middle", "Ring", "Little", "Thumb"]):
        z = 14 - 4.7 * i
        length = [14, 16, 15, 12, 12][i]
        if i == 4:
            z = 16
        for j in range(3):
            x = (69 - [0, 1, 4][j]) if i != 4 else 63 - 4 * j
            y = (101 - length * j / 3) if i != 4 else 109 - 3 * j
            h = side[0] + digit
            bone(h + str(j), h + str(j - 1) if j else side + "Hand", sign * x, y, z)
            m(
                x - (1 if i != 4 else 1.5),
                y - 2,
                z,
                2.35 - j * 0.2,
                4,
                2.1,
                0.85,
                12 + 17 * j if i != 4 else 47 - j * 22,
            )
    joint("UpperLeg", "Hips", 14, 108, 0)
    joint("LowerLeg", "UpperLeg", 30, 69, 9)
    joint("Hock", "LowerLeg", 34, 32, -10)
    joint("Metatarsal", "Hock", 35, 21, -5)
    joint("Foot", "Metatarsal", 38, 9, 5)
    joint("Toes", "Foot", 39, 5, 13)
    m(21, 90, 0, 14, 27, 15, 4, -21, -9)
    m(24, 88, 9, 10, 23, 10, 2, -19, -9)
    m(30, 87, 3, 8, 20, 10, 2, -14)
    m(20, 79, 9, 7, 15, 8, 2, -21)
    m(30, 68, 9, 9, 11, 10)
    m(32, 51, 0, 10, 20, 10, 3, -7, 29)
    m(34, 51, -5, 10, 16, 10, 2, -8, 28)
    m(34, 34, -9, 7, 14, 7, 2, -4, 20)
    m(36, 22, -4, 7.5, 17, 8, 3, -9, -32)
    m(38, 10, 6, 11, 10, 13, 2, -5, -40)
    m(39, 6, 11, 14, 7, 11, 2)
    for i in range(4):
        x = 28.5 + 7 * i
        m(x, 4, 19 - abs(i - 1.5), 3.9, 5.3, 8, 0.95)
        joint("Toe" + str(i), "Toes", x, 4, 16)
print("extract", flush=True)
v, f, *_ = marching_cubes(field, 0, allow_degenerate=False)
v, f = fs.simplify(v * step + origin, f, target_count=19800)
mesh = trimesh.Trimesh(v, f)
mesh.fix_normals()
trimesh.smoothing.filter_taubin(mesh, iterations=6)
v = mesh.vertices.copy()
v[:, 1] = np.maximum(0, v[:, 1])
mesh.vertices = v
print(mesh.is_watertight, mesh.body_count, mesh.euler_number, mesh.bounds, flush=True)
from export import write

write(v, mesh.faces, bones)
