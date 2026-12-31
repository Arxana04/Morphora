"""Quilted house mules for Alex and Anya V2. Dimensions in mm."""

from math import sin, cos, pi
from types import SimpleNamespace
import numpy as np
from scipy.spatial import cKDTree
from glb import root, save
from ninja_gloves import load


def build(name):
    female = name == "anya"
    body, read = load(
        root
        / (
            "assets/bodies/female/female_base_v2.glb"
            if female
            else "review/alex-v2/creator-dev/male_base_v2.glb"
        )
    )
    points, faces, colors = [], [], []

    def loft(rows, fn, color, n, closed=False, reverse=False):
        for j, row in enumerate(rows):
            for k in range(n):
                i = len(points)
                points.append(fn(row, k / (n if closed else n - 1)))
                colors.append(color)
                if j and (closed or k):
                    a = i - 1 if k else i + n - 1
                    for face in [(a - n, i - n, i), (a - n, i, a)]:
                        faces.append(face[::-1] if reverse else face)

    for side in [-1, 1]:

        def point(x, y, z):
            mid = (72 if female else 76) - 0.026 * z
            return [
                side * (mid + x * (0.89 if female else 1)),
                y * (0.94 if female else 1),
                z * (0.92 if female else 1),
            ]

        # Tapered heel and rounded toe with a gently lifted sole.
        sections = [
            (-57, 0),
            (-54, 18),
            (-46, 33),
            (-32, 40),
            (-12, 43),
            (24, 43),
            (50, 46),
            (82, 53),
            (116, 58),
            (148, 58),
            (172, 55),
            (188, 49),
            (201, 37),
            (209, 20),
            (212, 0),
        ]
        outline = sections + [(z, -w) for z, w in sections[-2:0:-1]]

        def sole(row, t):
            z, x = outline[round(t * len(outline))]
            y, r = row
            return point(x * r, y + 0.0015 * max(z - 174, 0) ** 2, 78 + (z - 78) * r)

        for rows, color in [
            ([(-15, 0.001), (-15, 0.94), (-13, 0.98), (-10, 1), (-6, 1)], "282634"),
            ([(-6, 1), (-5, 1.006), (-2, 1.006), (-1, 1)], "ae967f"),
            ([(-1, 1), (4, 1), (7, 0.97), (8, 0.9)], "e9dcc4"),
            ([(8, 0.9), (5, 0.82), (3, 0.68), (2, 0.001)], "817471"),
        ]:
            loft(rows, sole, color, len(outline), True, side > 0)
        # Soft padded channels across the instep, with a lined open heel.
        profile = np.array(
            [
                (41, 45, 78),
                (68, 49, 65),
                (93, 53, 55),
                (120, 56, 47),
                (146, 56, 40),
                (172, 53, 34),
                (188, 47, 30),
                (201, 35, 24),
                (207, 23, 16),
                (209, 12, 10),
                (210, 0, 0),
            ]
        )

        def vamp(row, t):
            z, pad = row
            w, h = [np.interp(z, profile[:, 0], v) for v in profile.T[1:]]
            a = pi * t
            return point(
                (w + pad * 0.4) * cos(a), 5 + (h + pad) * max(0, sin(a)) ** 0.68, z
            )

        rows = []
        for start, end in [(47, 84), (84, 122), (122, 160), (160, 201)]:
            rows.extend(
                (start + (end - start) * t, 6 * sin(pi * t) ** 0.65)
                for t in np.arange(8) / 8
            )
        rows.extend([(201, 0), (207, 0), (209, 0), (210, 0)])
        loft(rows, vamp, "464354", 41, reverse=side < 0)
        loft(
            [(53, -6), (43, -5), (39, -2), (38, 2), (41, 5), (47, 6), (53, 3)],
            vamp,
            "f2e4cc",
            41,
            reverse=side < 0,
        )
        for z in [84, 122, 160]:
            loft(
                [(z - 1, 1.6), (z, 1), (z + 1, 1.6)],
                vamp,
                "302d3d",
                41,
                reverse=side < 0,
            )
    xyz = np.array(points) / 1000
    tri = np.array(faces)
    normal = np.zeros_like(xyz)
    a, b, c = xyz[tri].transpose(1, 0, 2)
    for col in tri.T:
        np.add.at(normal, col, np.cross(b - a, c - a))
    lengths = np.linalg.norm(normal, axis=1)
    normal[lengths < 1e-10] = [0, 1, 0]
    normal /= np.linalg.norm(normal, axis=1, keepdims=True)
    rgb = np.array([list(bytes.fromhex(c)) for c in colors]) / 255
    dist, ids = cKDTree(read(0)).query(xyz, k=6)
    mix = (dist + 0.004) ** -2
    mix /= mix.sum(1)[:, None]
    weights = np.zeros((len(xyz), len(body["skins"][0]["joints"])))
    for k in range(4):
        np.add.at(
            weights,
            (np.arange(len(xyz))[:, None], read(4)[ids, k]),
            mix * read(5)[ids, k],
        )
    joints = np.argsort(-weights, axis=1)[:, :4]
    weights = np.take_along_axis(weights, joints, axis=1)
    weights /= weights.sum(1)[:, None]
    # Reuse only the corresponding V2 skinned accessory layout and bind rig.
    g, r = load(root / f"assets/accessories/{name}_gloves.glb")
    arrays = [r(i) for i in range(len(g["accessors"]))]
    mesh = g["meshes"][0]
    mesh["name"] = "ModernHomeSlippers"
    for node in g["nodes"]:
        if "mesh" in node:
            node["name"] = mesh["name"]
    g["materials"][0]["name"] = "QuiltedSuede"
    prim = mesh["primitives"][0]
    for key, value in dict(
        POSITION=xyz,
        NORMAL=normal,
        COLOR_0=((rgb + 0.055) / 1.055) ** 2.4,
        JOINTS_0=joints,
        WEIGHTS_0=weights,
    ).items():
        arrays[prim["attributes"][key]] = value
    arrays[prim["indices"]] = tri.reshape(-1, 1)
    for target, source in zip(
        prim["targets"], body["meshes"][0]["primitives"][0]["targets"], strict=True
    ):
        arrays[target["POSITION"]] = (
            read(source["POSITION"])[ids] * mix[:, :, None]
        ).sum(1)
    save(
        SimpleNamespace(g=g, a=arrays, images=[]),
        root / f"assets/footwear/{name}_home_slippers.glb",
    )


if __name__ == "__main__":
    for name in ["alex", "anya"]:
        build(name)
