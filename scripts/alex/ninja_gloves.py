"""Build the wearable pair and render isolated hand cards with Playwright."""

import subprocess
from glb import root, save
from types import SimpleNamespace
from math import sin, cos, pi

import numpy as np, json, struct
from pathlib import Path


def load(f):
    b = Path(f).read_bytes()
    n = struct.unpack_from("<I", b, 12)[0]
    g = json.loads(b[20 : 20 + n])

    def read(i):
        a = g["accessors"][i]
        v = g["bufferViews"][a["bufferView"]]
        return np.frombuffer(
            b,
            {5126: "<f4", 5123: "<u2", 5125: "<u4", 5121: "u1"}[a["componentType"]],
            offset=28 + n + v["byteOffset"],
            count=v["byteLength"]
            // {5126: 4, 5123: 2, 5125: 4, 5121: 1}[a["componentType"]],
        ).reshape(a["count"], -1)

    return g, read


def frame(g, r, h):
    s = g["skins"][0]
    w = np.linalg.inv(r(s["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1))[
        :, :3, 3
    ]

    def unit(x):
        return x / np.linalg.norm(x)

    along = unit(w[h + 7] - w[h])
    across = unit(w[h + 4] - w[h + 13])
    up = unit(np.cross(across, along)) * (1 if h == 19 else -1)
    return w[h], np.array([along, np.cross(along, up) * (1 if h == 19 else -1), up])


def build(female):
    avatar = "anya" if female else "alex"
    g, r = load(
        root
        / (
            "assets/bodies/female/female_base_v2.glb"
            if female
            else "review/alex-v2/creator-dev/male_base_v2.glb"
        )
    )
    mesh = g["meshes"][0]
    prim = mesh["primitives"][0]
    rig = r(g["skins"][0]["inverseBindMatrices"])
    pos = r(0)
    norm = r(1)
    joints = r(4)
    weights = r(5)
    triangles = r(prim["indices"]).reshape(-1, 3)
    verts = []
    cols = []
    faces = []
    bindings = []
    preview = []
    for h in (19, 42):
        origin, basis = frame(g, r, h)
        local = (pos - origin) @ basis.T * 1000
        center = 94 if female else 34
        across = -11 if female else -4
        x, y, z = local.T
        inside = (x > center - 75) & (x < center + 51) & (abs(y) < 59) & (abs(z) < 42)
        ids, tri = np.unique(triangles[inside[triangles].all(1)], return_inverse=True)
        start = len(verts)
        faces.extend(tri.reshape(-1, 3) + start)

        def add(v, c, idx):
            verts.append(v)
            cols.append(c)
            bindings.append(idx)
            u, w, t = (v - origin) @ basis.T * 1000
            preview.append(
                [
                    (w - across) * (1 if h == 19 else -1) + (50 if h == 19 else -50),
                    center - u,
                    t,
                ]
            )

        for i in ids:
            add(
                pos[i] + norm[i] * (0.0019 if x[i] > center + 27 else 0.0028),
                "343440" if x[i] < center - 25 else "181923",
                i,
            )
        nearest = ids[
            np.argmin(np.linalg.norm(local[ids] - [center, across, 16], axis=1))
        ]

        def point(u, v, d, color):
            add(
                origin + (np.array([center + u, across + v, d]) @ basis) * 0.001,
                color,
                nearest,
            )

        def strip(rows, color):
            for j, row in enumerate(rows):
                for k, xyz in enumerate(row):
                    i = len(verts)
                    point(*xyz, color)
                    if j and k:
                        a = i - len(row)
                        for t in [(a - 1, a, i), (a - 1, i, i - 1)]:
                            faces.append(t if h == 42 else t[::-1])

        # Chamfered steel plate on a dark leather backing, four inset rivets.
        def plate(w, l, d):
            return [
                (a, b, d - 0.005 * b * b)
                for a, b in [
                    (-l, -w + 4),
                    (-l + 4, -w),
                    (l - 4, -w),
                    (l, -w + 4),
                    (l, w - 4),
                    (l - 4, w),
                    (-l + 4, w),
                    (-l, w - 4),
                    (-l, -w + 4),
                ]
            ]

        strip([plate(22, 24, 10), plate(22, 24, 22), plate(20, 22, 23)], "0d0e16")
        strip([plate(19, 21, 22), plate(18, 20, 24), [(0, 0, 24)] * 9], "9c9dac")
        for u in (-15, 15):
            for v in (-13, 13):
                strip(
                    [
                        [
                            (u + rad * cos(a), v + rad * sin(a), d)
                            for a in np.linspace(0, 2 * pi, 11)
                        ]
                        for rad, d in [(2.25, 22), (2, 24.4), (0.01, 25)]
                    ],
                    "464853",
                )
        # Engraved spiral and trailing point.
        strip(
            [
                [(rad * cos(a), rad * sin(a), 24.3) for rad in [rr - 1, rr + 1]]
                for a, rr in zip(np.linspace(0, 3.7 * pi, 48), np.linspace(1, 11, 48))
            ],
            "282938",
        )
        strip(
            [
                [(u, v - 1, 24.4), (u, v + 1, 24.4)]
                for u, v in [(-9, -2), (-13, -11), (3, -10), (8, -7)]
            ],
            "282938",
        )
    xyz = np.array(verts)
    tris = np.array(faces)
    normals = np.zeros_like(xyz)
    a, b, c = xyz[tris].transpose(1, 0, 2)
    for col in tris.T:
        np.add.at(normals, col, np.cross(b - a, c - a))
    normals /= np.maximum(1e-10, np.linalg.norm(normals, axis=1, keepdims=True))
    rgb = np.array([list(bytes.fromhex(c)) for c in cols]) / 255
    targets = [r(t["POSITION"])[bindings] for t in prim["targets"]]
    arrays = []
    g["accessors"] = []

    def put(data, kind, fmt=5126):
        arrays.append(data)
        g["accessors"].append(dict(componentType=fmt, type=kind))
        return len(arrays) - 1

    prim["attributes"] = dict(
        POSITION=put(xyz, "VEC3"),
        NORMAL=put(normals, "VEC3"),
        COLOR_0=put(((rgb + 0.055) / 1.055) ** 2.4, "VEC3"),
        JOINTS_0=put(joints[bindings], "VEC4", 5123),
        WEIGHTS_0=put(weights[bindings], "VEC4"),
    )
    prim["indices"] = put(tris.reshape(-1, 1), "SCALAR", 5123)
    prim["targets"] = [dict(POSITION=put(t, "VEC3")) for t in targets]
    prim["material"] = 0
    template, _ = load(
        root
        / (
            "assets/clothing/female/crew_tee.glb"
            if female
            else "review/alex-v2/upper-r1/models/crew_tee.glb"
        )
    )
    template["accessors"] = g["accessors"]
    template["skins"][0]["inverseBindMatrices"] = put(rig, "MAT4")
    template["meshes"] = [
        dict(
            name="ShinobiGloves",
            primitives=[prim],
            weights=[0] * len(targets),
            extras=dict(targetNames=mesh["extras"]["targetNames"]),
        )
    ]
    for node in template["nodes"]:
        if "mesh" in node:
            node["name"] = "ShinobiGloves"
    template["materials"] = [
        dict(
            name="ShinobiLeather",
            doubleSided=True,
            pbrMetallicRoughness=dict(metallicFactor=0, roughnessFactor=0.78),
        )
    ]
    for k in ["images", "textures", "samplers"]:
        template.pop(k, None)
    obj = SimpleNamespace(g=template, a=arrays, images=[])
    save(obj, root / f"assets/accessories/{avatar}_gloves.glb")
    arrays[0] = np.array(preview) / 1000
    save(obj, root / f".{avatar}_gloves.glb")


if __name__ == "__main__":
    try:
        for female in [False, True]:
            build(female)
        subprocess.run(
            ["node", "scripts/render-wardrobe.mjs", "--gloves"], cwd=root, check=True
        )
    finally:
        for avatar in ["alex", "anya"]:
            (root / f".{avatar}_gloves.glb").unlink(missing_ok=True)
