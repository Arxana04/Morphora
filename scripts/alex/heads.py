"""Bake versioned head primitives with shared attribute bindings and render contact sheets."""

import base64
import hashlib
import json
import struct
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from scipy.interpolate import PchipInterpolator
from scipy.spatial import cKDTree

root = Path(__file__).resolve().parents[2]
# Cross sections from chin through mandible, cheek, temple, forehead and vault.
# Radial offsets in mm, followed by chin drop, projection, occiput and crown.
profiles = {
    "original": [0] * 10,
    "oval": [2, 4, 4, 1, 0, -2, 2, 1, 3, 3],
    "round": [7, 11, 10, 7, 4, 3, -6, -3, 6, -3],
    "square": [8, 15, 11, 3, 3, 1, 1, 4, 2, -2],
    "heart": [-2, -4, -1, 6, 9, 7, 2, 2, 5, 4],
    "diamond": [1, 0, 5, 10, -4, -3, 4, 4, 1, 3],
    "oblong": [4, 5, 1, -3, -4, -3, 9, 1, 4, 9],
    "softAngular": [4, 8, 3, 4, 0, 1, 1, 3, -2, 2],
    "sharpAngular": [1, 8, -1, 6, -2, 1, 5, 6, 3, -1],
    "vShaped": [-2, -5, -4, 2, 4, 2, 6, 4, -3, 2],
    "broad": [9, 14, 14, 9, 6, 4, 3, 5, 7, 2],
}


def encode(a):
    return base64.b64encode(a.tobytes()).decode()


def preserve_orientation(rest, candidate, faces, fade):
    """Project thin triangles back to positive signed area without moving the weld."""
    a, b, c = rest[faces].astype(float).transpose(1, 0, 2)
    normal = np.cross(b - a, c - a)
    area = np.linalg.norm(normal, axis=1)
    normal /= np.maximum(area[:, None], 1e-30)
    for _ in range(100):
        a, b, c = candidate[faces].astype(float).transpose(1, 0, 2)
        signed = (np.cross(b - a, c - a) * normal).sum(1)
        bad = np.where(signed < 0.3 * area)[0]
        if not len(bad):
            return
        for k in bad:
            tri = faces[k]
            verts = candidate[tri].astype(float)
            gradient = np.cross(
                np.roll(verts, -1, axis=0) - np.roll(verts, 1, axis=0), normal[k]
            )
            gradient[fade[tri] == 0] = 0
            delta = gradient * ((0.65 * area[k] - signed[k]) / (gradient**2).sum())
            for i, d in zip(tri, delta):
                candidate[(rest == rest[i]).all(1)] += d
    raise ValueError("Unresolved inverted triangles")


def bake(name, path, eye, pivot):
    data = (root / path).read_bytes()
    n = struct.unpack_from("<I", data, 12)[0]
    g = json.loads(data[20 : 20 + n])
    prim = g["meshes"][0]["primitives"][0]

    def read(i):
        a = g["accessors"][i]
        v = g["bufferViews"][a["bufferView"]]
        assert "byteStride" not in v
        return np.frombuffer(
            data,
            {5126: "<f4", 5123: "<u2", 5121: "u1", 5125: "<u4"}[a["componentType"]],
            offset=28 + n + v["byteOffset"] + a.get("byteOffset", 0),
            count=a["count"] * {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[a["type"]],
        ).reshape(a["count"], -1)

    attrs = prim["attributes"]
    p, j, w = [read(attrs[k]) for k in ["POSITION", "JOINTS_0", "WEIGHTS_0"]]
    f = read(prim["indices"]).reshape(-1, 3)
    bones = [g["nodes"][i]["name"] for i in g["skins"][0]["joints"]]
    mask = (
        (
            w
            * np.isin(
                j,
                [
                    bones.index(k)
                    for k in ["Head", "LeftEye", "RightEye", "Jaw"]
                    if k in bones
                ],
            )
        ).sum(1)
        > 0.49
    )[f].all(1)
    ids, local = np.unique(f[mask].flatten(), return_inverse=True)
    seam = np.intersect1d(ids, f[~mask])
    q = p[ids]
    x, y, z = q.T
    h = (y - y.min()) / np.ptp(y)
    # Lock the shared collar and fade displacements into adjacent rings.
    distance = cKDTree(p[seam]).query(q)[0]
    fade = np.minimum(1, distance / 0.046)
    fade = fade * fade * (3 - 2 * fade)
    shapes = {}
    sheet = Image.new("RGB", (6 * 150, len(profiles) * 180), "#242433")
    for row, (key, profile) in enumerate(profiles.items()):
        drop, tip, rear, top = profile[6:]
        width = PchipInterpolator([0, 0.16, 0.31, 0.45, 0.61, 0.88], profile[:6])(
            np.minimum(h, 0.88)
        )
        dx = width * np.tanh(x / 0.047)
        dy = top * h**3 - drop * (1 - h) ** 3
        dz = (
            tip * np.maximum(z / 0.09, 0) * (1 - h) ** 3
            + width * 0.28 * np.tanh(z / 0.06)
            - rear * np.clip(-z / 0.08, 0, 1) * np.sin(np.pi * h)
        )
        result = (q + np.column_stack([dx, dy, dz]) * fade[:, None] * 0.001).astype(
            "<f4"
        )
        if key != "original":
            preserve_orientation(q, result, local.reshape(-1, 3), fade)
        shapes[key] = encode(result)
        for col, angle in enumerate([0, -45, -90, 180, 90, 45]):
            a = np.deg2rad(angle)
            c, s = np.cos(a), np.sin(a)
            points = (result - [0, eye, 0]) @ np.array(
                [[c, 0, -s], [0, 1, 0], [s, 0, c]]
            )
            draw = ImageDraw.Draw(sheet)
            triangles = points[local.reshape(-1, 3)]
            normals = np.cross(
                triangles[:, 1] - triangles[:, 0], triangles[:, 2] - triangles[:, 0]
            )
            light = (
                normals
                @ [-0.42, 0.58, 0.68]
                / np.maximum(np.linalg.norm(normals, axis=1), 1e-10)
            )
            for k in triangles[:, :, 2].mean(1).argsort():
                shade = int(126 + 92 * max(0, light[k]))
                draw.polygon(
                    list(
                        map(
                            tuple,
                            triangles[k, :, :2] * [590, -590]
                            + [75 + 150 * col, 89 + 180 * row],
                        )
                    ),
                    (shade, shade, shade + 13),
                )
        draw.text((6, row * 180 + 159), key)
        sheet.crop((0, row * 180, 150, row * 180 + 158)).save(
            thumb / f"{name}-{key}.webp", quality=90
        )
    sheet.save(review / f"{name}.webp", quality=92)
    return dict(
        name=name,
        revision=hashlib.sha256(data).hexdigest(),
        eye=eye,
        pivot=pivot,
        count=len(p),
        indexCount=f.size,
        vertices=ids.tolist(),
        triangles=np.flatnonzero(mask).tolist(),
        indices=encode(local.astype("<u2")),
        boundary=seam.tolist(),
        fade=encode(fade.astype("<f4")),
        shapes=shapes,
    )


thumb = root / "apps/creator/public/heads"
review = root / "review/heads"
for folder in [thumb, review]:
    folder.mkdir(parents=True, exist_ok=True)
packs = {
    "body_male_alex_v2": bake(
        "alex", "review/alex-v2/creator-dev/male_base_v2.glb", 1.448275, 1.368475
    ),
    "body_female_anya_v2": bake(
        "anya", "assets/bodies/female/female_base_v2.glb", 1.37314749, 1.29796749
    ),
}
(root / "packages/character-assembler/src/heads.json").write_text(
    json.dumps(packs, indent=1) + "\n"
)
