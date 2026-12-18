import json
import struct
from pathlib import Path

import numpy as np

root = Path(__file__).resolve().parents[2]
out = root / "review/alex-v2"


class GLB:
    def __init__(self, path):
        b = path.read_bytes()
        n = struct.unpack_from("<I", b, 12)[0]
        g = self.g = json.loads(b[20 : 20 + n])
        self.a = []
        for a in g["accessors"]:
            v = g["bufferViews"][a["bufferView"]]
            self.a.append(
                np.frombuffer(
                    b,
                    {5123: "<u2", 5125: "<u4", 5126: "<f4", 5121: "u1"}[
                        a["componentType"]
                    ],
                    offset=28 + n + v["byteOffset"],
                    count=a["count"]
                    * {"MAT4": 16, "VEC3": 3, "VEC4": 4, "VEC2": 2, "SCALAR": 1}[
                        a["type"]
                    ],
                )
                .reshape(a["count"], -1)
                .copy()
            )
        self.images = [
            b[28 + n + v["byteOffset"] : 28 + n + v["byteOffset"] + v["byteLength"]]
            for i in g.get("images", [])
            for v in [g["bufferViews"][i["bufferView"]]]
        ]
        self.world = np.zeros((len(g["nodes"]), 4, 4))

        def walk(i, parent):
            node = g["nodes"][i]
            assert "rotation" not in node and "matrix" not in node
            m = np.diag([*node.get("scale", [1.0, 1.0, 1.0]), 1.0])
            m[:3, 3] = node.get("translation", [0] * 3)
            self.world[i] = parent @ m
            for c in node.get("children", []):
                walk(c, self.world[i])

        for i in g["scenes"][0]["nodes"]:
            walk(i, np.eye(4))
        self.ibm = g["skins"][0]["inverseBindMatrices"]
        self.j = g["skins"][0]["joints"]

    def bake(self):
        m = self.world[self.j] @ self.a[self.ibm].reshape(-1, 4, 4).transpose(0, 2, 1)
        p = self.g["meshes"][0]["primitives"][0]
        a = p["attributes"]
        t = (m[self.a[a["JOINTS_0"]]] * self.a[a["WEIGHTS_0"]][:, :, None, None]).sum(1)
        for h in [a, *p.get("targets", [])]:
            x = self.a[h["POSITION"]]
            x[:] = np.einsum("ijk,ik->ij", t[:, :3, :3], x) + (
                t[:, :3, 3] if h is a else 0
            )
        self.rebind()

    def rebind(self):
        self.a[self.ibm] = (
            np.linalg.inv(self.world[self.j]).transpose(0, 2, 1).reshape(-1, 16)
        )


if __name__ == "__main__":
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components

    b = GLB(out / "alex-v1.glb")
    b.bake()
    print(np.round(b.world[:35, :3, 3] * 1000))
    p = b.a[0]
    for prim in b.g["meshes"][0]["primitives"]:
        f = b.a[prim["indices"]].reshape(-1, 3)
        i, j = f.flatten(), np.roll(f, -1, axis=1).flatten()
        n, l = connected_components(
            coo_matrix((np.ones(len(i)), (i, j)), shape=(len(p),) * 2), directed=False
        )
        for k in np.unique(l[i]):
            ids = np.where(l == k)[0]
            x = p[ids] * 1000
            print(ids.min(), ids.max(), len(x), x.min(0).round(1), x.max(0).round(1))


def save(b, path):
    g = b.g
    bin = bytearray()
    g["bufferViews"] = []

    def append(data, target=None):
        i = len(g["bufferViews"])
        v = dict(buffer=0, byteOffset=len(bin), byteLength=len(data))
        if target:
            v["target"] = target
        g["bufferViews"].append(v)
        bin.extend(data)
        bin.extend(bytes(-len(bin) % 4))
        return i

    animation_slots = {
        s[k]
        for anim in g.get("animations", [])
        for s in anim["samplers"]
        for k in ["input", "output"]
    }
    indices = {
        p["indices"]
        for mesh in g["meshes"]
        for p in mesh["primitives"]
        if "indices" in p
    }
    for index, (a, x) in enumerate(zip(g["accessors"], b.a, strict=True)):
        x = x.astype(
            {5123: "<u2", 5125: "<u4", 5126: "<f4", 5121: "u1"}[a["componentType"]]
        ).reshape(-1, x.shape[-1])
        assert np.isfinite(x).all()
        a["bufferView"] = append(
            x.tobytes(),
            None
            if index in animation_slots or a["type"] == "MAT4"
            else 34963
            if index in indices
            else 34962,
        )
        a["count"] = len(x)
        if "min" in a or a["type"] == "VEC3":
            a.update(min=x.min(0).tolist(), max=x.max(0).tolist())
    for i, data in zip(g.get("images", []), b.images, strict=True):
        i["bufferView"] = append(data)
    g["buffers"] = [dict(byteLength=len(bin))]
    h = json.dumps(g, separators=(",", ":")).encode()
    h += b" " * (-len(h) % 4)
    path.write_bytes(
        struct.pack("<4s4I", b"glTF", 2, len(h) + len(bin) + 28, len(h), 0x4E4F534A)
        + h
        + struct.pack("<II", len(bin), 0x004E4942)
        + bin
    )
