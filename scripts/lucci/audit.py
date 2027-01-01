from pathlib import Path
import struct, json, hashlib
import numpy as np


def load(path):
    b = Path(path).read_bytes()
    n = struct.unpack_from("<I", b, 12)[0]
    g = json.loads(b[20 : 20 + n])

    def read(i):
        a = g["accessors"][i]
        v = g["bufferViews"][a["bufferView"]]
        width = dict(VEC2=2, VEC3=3, VEC4=4, MAT4=16, SCALAR=1)[a["type"]]
        dtype = np.dtype(
            {5121: "u1", 5123: "<u2", 5125: "<u4", 5126: "<f4"}[a["componentType"]]
        )
        return np.ndarray(
            (a["count"], width),
            dtype,
            buffer=b,
            offset=28 + n + v.get("byteOffset", 0) + a.get("byteOffset", 0),
            strides=(v.get("byteStride", dtype.itemsize * width), dtype.itemsize),
        ).copy()

    return g, read, hashlib.sha256(b).hexdigest()


def inspect(path):
    g, read, digest = load(path)
    prim = [p for m in g["meshes"] for p in m["primitives"]]
    pos = np.vstack([read(p["attributes"]["POSITION"]) for p in prim])
    weights = [
        read(p["attributes"]["WEIGHTS_0"])
        for p in prim
        if "WEIGHTS_0" in p["attributes"]
    ]
    names = [n.get("name", str(i)) for i, n in enumerate(g["nodes"])]
    return dict(
        sha256=digest,
        meshes=len(g["meshes"]),
        vertices=len(pos),
        triangles=sum(
            len(read(p["indices"])) // 3
            if "indices" in p
            else len(read(p["attributes"]["POSITION"])) // 3
            for p in prim
        ),
        materials=[m.get("name") for m in g["materials"]],
        localBounds=[pos.min(0).tolist(), pos.max(0).tolist()],
        nodes=names,
        hierarchy={
            names[i]: [names[c] for c in n["children"]]
            for i, n in enumerate(g["nodes"])
            if "children" in n
        },
        skinRanges=[[float(w.sum(1).min()), float(w.sum(1).max())] for w in weights],
        inverseBinds=[read(s["inverseBindMatrices"]).tolist() for s in g["skins"]],
        targets=[m.get("extras", {}).get("targetNames", []) for m in g["meshes"]],
        clips=[a["name"] for a in g["animations"]],
    )


if __name__ == "__main__":
    d = {}
    for key in ["Rob_Lucci", "Rob_Lucci_Leopard"]:
        p = Path("submissions/cp9") / (key + ".glb")
        d[key] = inspect(p)
        assert (
            d[key]["sha256"]
            == json.loads(p.with_name("validation.json").read_text())[p.name]["sha256"]
        )
        print(
            key,
            d[key]["vertices"],
            d[key]["triangles"],
            d[key]["nodes"][-14:],
            d[key]["localBounds"],
        )
    Path("review/lucci-hybrid/baseline.json").write_text(json.dumps(d, indent=1))
