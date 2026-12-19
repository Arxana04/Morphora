"""Independent candidate preflight. Does not issue StyleGuard approvals."""

import base64
import json
import hashlib
import struct
from pathlib import Path
import numpy as np

root = Path(__file__).resolve().parents[3]
sources = {
    "body_male_alex_v2": "review/alex-v2/creator-dev/male_base_v2.glb",
    "body_female_anya_v2": "assets/bodies/female/female_base_v2.glb",
}


def require(condition, detail):
    if not condition:
        raise ValueError(detail)


def check(key, pack):
    data = (root / sources[key]).read_bytes()
    require(
        hashlib.sha256(data).hexdigest() == pack["revision"], "Body revision mismatch"
    )
    n = struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20 : 20 + n])
    prim = doc["meshes"][0]["primitives"][0]

    def read(name):
        a = doc["accessors"][
            prim["indices"] if name == "indices" else prim["attributes"][name]
        ]
        view = doc["bufferViews"][a["bufferView"]]
        return np.frombuffer(
            data,
            {5126: "<f4", 5123: "<u2", 5125: "<u4", 5121: "u1"}[a["componentType"]],
            count=a["count"] * dict(SCALAR=1, VEC2=2, VEC3=3, VEC4=4)[a["type"]],
            offset=28 + n + view["byteOffset"] + a.get("byteOffset", 0),
        ).reshape(a["count"], -1)

    ids = np.array(pack["vertices"])
    triangles = read("indices").reshape(-1, 3)
    local = np.frombuffer(base64.b64decode(pack["indices"]), "<u2").reshape(-1, 3)
    faces = pack["triangles"]
    require(
        len(set(faces)) == len(faces) and np.array_equal(ids[local], triangles[faces]),
        "Face ownership",
    )
    boundary = np.intersect1d(ids, np.delete(triangles, faces, axis=0))
    require(
        len(boundary) > 2 and np.array_equal(boundary, pack["boundary"]),
        "Missing interface",
    )
    seam = np.isin(ids, boundary)
    source = read("POSITION")[ids]
    weights = read("WEIGHTS_0")[ids]
    require(
        np.allclose(weights.sum(1), 1, atol=0.0001) and weights.min() >= 0,
        "Skin weights",
    )
    require(
        read("JOINTS_0")[ids].max() < len(doc["skins"][0]["joints"]), "Invalid joint"
    )
    require(np.isfinite(read("TEXCOORD_0")[ids]).all(), "UV")
    require(
        np.allclose(np.linalg.norm(read("NORMAL")[ids], axis=1), 1, atol=0.01),
        "Normals",
    )

    def normals(p):
        a, b, c = p[local].transpose(1, 0, 2)
        return np.cross(b - a, c - a)

    rest = normals(source)
    report = {}
    for name, encoded in pack["shapes"].items():
        p = np.frombuffer(base64.b64decode(encoded), "<f4").reshape(-1, 3)
        require(
            np.isfinite(p).all() and np.array_equal(p[seam], source[seam]),
            name + " seam",
        )
        if name == "original":
            require(np.array_equal(p, source), "Rest pose mismatch")
        else:
            require(
                np.all(np.ptp(p - source, axis=0) > 0.0005),
                name + " insufficient 3D change",
            )
        dot = (normals(p) * rest).sum(1)
        report[name] = dict(
            extents_mm=(np.ptp(p, axis=0) * 1000).round(2).astype(float).tolist(),
            reversed=int((dot < 0).sum()),
            collapsed=int(((dot == 0) & (np.linalg.norm(rest, axis=1) > 0)).sum()),
        )
    return dict(
        revision=pack["revision"],
        sharedVertices=len(boundary),
        headFaces=len(faces),
        shapes=report,
    )


if __name__ == "__main__":
    path = root / "packages/character-assembler/src/heads.json"
    packs = json.loads(path.read_text())
    report = {k: check(k, packs[k]) for k in sources}
    print(json.dumps(report, indent=2))
    require(
        all(
            not (r["reversed"] or r["collapsed"])
            for model in report.values()
            for r in model["shapes"].values()
        ),
        "Triangle orientation failed",
    )
