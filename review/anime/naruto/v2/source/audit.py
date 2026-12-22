"""Compare the two exports directly without mutating the authoring input."""

from hashlib import sha256
from pathlib import Path
import json
import numpy as np

out = Path(__file__).resolve().parents[1]


def digest(data):
    return sha256(data).hexdigest()


def audit(path, stage):
    raw = path.read_bytes()
    length = int.from_bytes(raw[12:16], "little")
    gltf = json.loads(raw[20 : 20 + length])

    def read(index):
        a = gltf["accessors"][index]
        view = gltf["bufferViews"][a["bufferView"]]
        offset = 28 + length + view.get("byteOffset", 0) + a.get("byteOffset", 0)
        count = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}[a["type"]]
        dtype = {5121: "u1", 5123: "<u2", 5125: "<u4", 5126: "<f4"}[a["componentType"]]
        return np.frombuffer(raw, dtype, count * a["count"], offset).reshape(-1, count)

    nodes = gltf["nodes"]
    meshes = {}
    binds = []
    for node in nodes:
        if "mesh" not in node:
            continue
        mesh = gltf["meshes"][node["mesh"]]
        prim = mesh["primitives"][0]
        at = prim["attributes"]
        pos = read(at["POSITION"])
        weights = read(at["WEIGHTS_0"])
        skin = gltf["skins"][node["skin"]]
        joints = read(at["JOINTS_0"])
        binds.append(digest(read(skin["inverseBindMatrices"])))
        assert np.isfinite(pos).all() and np.allclose(weights.sum(axis=1), 1)
        assert joints.max() < len(skin["joints"]) and weights.min() >= 0
        meshes[node["name"]] = dict(
            vertices=len(pos),
            triangles=len(read(prim["indices"])) // 3,
            indices=digest(read(prim["indices"])),
            weights=digest(weights),
            morphs=mesh.get("extras", {}).get("targetNames", []),
        )
    assert len(set(binds)) == 1
    body = next(n for n in nodes if n["name"] == "AlexBody")
    skeleton = {
        nodes[i]["name"]: [nodes[j]["name"] for j in nodes[i].get("children", [])]
        for i in gltf["skins"][0]["joints"]
    }
    evidence = out / "evidence" / stage
    assert digest(raw) == (evidence / "sha256.txt").read_text().strip()
    metrics = dict(
        glb=digest(raw),
        sidecar=digest(path.with_suffix(".json").read_bytes()),
        bytes=len(raw),
        meshes=meshes,
        materials=len(gltf["materials"]),
        joints=skeleton,
        inverseBinds=binds[0],
        landmarks=body["extras"]["head_v1"]["landmarks"],
        faceUV=digest(
            read(gltf["meshes"][0]["primitives"][0]["attributes"]["TEXCOORD_0"])
        ),
        embeddedClips=len(gltf.get("animations", [])),
    )
    (evidence / "geometry.json").write_text(json.dumps(metrics, indent=2) + "\n")
    return metrics


old = audit(out.parents[2] / "studio-cast/Naruto.glb", "before")
new = audit(out / "Naruto.glb", "after")
for key in ("joints", "inverseBinds", "faceUV", "embeddedClips"):
    assert new[key] == old[key], key
assert old["meshes"].keys() == new["meshes"].keys()
for name, stats in new["meshes"].items():
    for key in ("vertices", "indices", "morphs"):
        assert stats[key] == old["meshes"][name][key], (name, key)
