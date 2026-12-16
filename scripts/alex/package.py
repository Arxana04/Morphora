"""Assemble a one-skeleton dressed preview without flattening garment slots."""

from copy import deepcopy

from glb import GLB, json, np, out, save

b = GLB(out / "male_base_v2.glb")
g = b.g
bones = {
    g["nodes"][i]["name"]: (b.world[i, :3, 3] * 1000).round(3).tolist() for i in b.j
}
caps = []


def capsule(bone, a, z, r):
    caps.append(
        dict(
            bone=bone,
            a=bones[a] if isinstance(a, str) else a,
            b=bones[z] if isinstance(z, str) else z,
            radius=r,
        )
    )


capsule("Head", [0, 1427, 7], [0, 1499, 7], 76)
capsule("Neck", [0, 1300, -6], [0, 1360, -6], 38)
capsule("Chest", [-53, 1177, 0], [53, 1177, 0], 75)
capsule("Spine", [0, 970, 2], [0, 1094, 2], 77)
capsule("Hips", [-49, 878, -6], [49, 878, -6], 83)
for side, s in [("Left", 1), ("Right", -1)]:
    for joint, end, r in [
        ("UpperArm", "LowerArm", 30),
        ("LowerArm", "Hand", 21),
        ("UpperLeg", "LowerLeg", 49),
        ("LowerLeg", "Foot", 29),
    ]:
        capsule(side + joint, side + joint, side + end, r)
    capsule(side + "Shoulder", side + "Shoulder", side + "UpperArm", 29)
    capsule(side + "Hand", side + "Hand", [231 * s, 692, 0], 19)
    capsule(side + "Foot", [76 * s, 29, -13], [76 * s, 24, 113], 24)
    capsule(side + "Toes", [49 * s, 13, 152], [104 * s, 13, 150], 12)
(out / "collision_proxies.json").write_text(
    json.dumps(
        dict(
            version="male_base_v2",
            units="world_rest_mm",
            landmarks=bones,
            capsules=caps,
        ),
        indent=2,
    )
)
for garment in ["crew_tee", "shorts"]:
    src = GLB(out / (garment + ".glb"))
    assert np.allclose(src.world[:62], b.world[:62])
    mesh = deepcopy(src.g["meshes"][0])
    prim = mesh["primitives"][0]

    def copy(i):
        g["accessors"].append(src.g["accessors"][i])
        b.a.append(src.a[i])
        return len(b.a) - 1

    prim["indices"] = copy(prim["indices"])
    for d in [prim["attributes"], *prim["targets"]]:
        for k, i in d.items():
            d[k] = copy(i)
    prim["material"] = len(g["materials"])
    g["materials"].append(src.g["materials"][0])
    g["scenes"][0]["nodes"].append(len(g["nodes"]))
    g["nodes"].append(dict(name=garment, mesh=len(g["meshes"]), skin=0))
    g["meshes"].append(mesh)
hair = g["meshes"][1]["primitives"][0]["attributes"]["POSITION"]
scale = 1.70 / max(
    (b.a[hair][:, 1] * b.world[5, 1, 1] + b.world[5, 1, 3]).max(), b.a[0][:, 1].max()
)
g["nodes"][0]["scale"] = [float(x * scale) for x in g["nodes"][0]["scale"]]
g["asset"]["extras"] = dict(revision="male_base_v2", status="review")
save(b, out / "Alex.glb")
