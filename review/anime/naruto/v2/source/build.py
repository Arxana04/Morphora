"""Build the review-only revision from the immutable naruto@4 studio export."""

from pathlib import Path
from hashlib import sha256
import json, struct
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

out = Path(__file__).resolve().parents[1]
base = out.parents[2] / "studio-cast" / "Naruto.glb"
b = base.read_bytes()
assert (
    sha256(b).hexdigest()
    == "b12895640ddd9cf834393c59a344ee01b70392a4cce2f9e97e72c2cd51043343"
)
l = int.from_bytes(b[12:16], "little")
g = json.loads(b[20 : 20 + l])
data = bytearray(b[28 + l :])


def buf(i):
    v = g["bufferViews"][i]
    a = v.get("byteOffset", 0)
    return memoryview(data)[a : a + v["byteLength"]]


def acc(i):
    a = g["accessors"][i]
    return np.frombuffer(
        buf(a["bufferView"]),
        {5126: "f", 5123: "H", 5125: "I", 5121: "B"}[a["componentType"]],
        offset=a.get("byteOffset", 0),
    ).reshape(a["count"], -1)


def smooth(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def bell(t):
    return np.exp(-t * t)


def attr(i, name):
    return acc(g["meshes"][i]["primitives"][0]["attributes"][name])


def faces(i):
    return acc(g["meshes"][i]["primitives"][0]["indices"]).reshape(-1, 3)


def components(i):
    f = faces(i)
    n = len(attr(i, "POSITION"))
    return connected_components(
        coo_matrix(
            (np.ones(f.size), (f.flatten(), np.roll(f, 1, 1).flatten())), shape=(n, n)
        ),
        directed=False,
    )[1]


# The saved cast includes preview arm rotations and leg length offsets.
# Restore canonical rest transforms only after verifying the actual skin binds.
ref = (out.parents[3] / "styleguard/public/references/male-2.0.0.glb").read_bytes()
length = int.from_bytes(ref[12:16], "little")
canonical = json.loads(ref[20 : 20 + length])
skin = canonical["skins"][0]
view = canonical["bufferViews"][
    canonical["accessors"][skin["inverseBindMatrices"]]["bufferView"]
]
bind = np.frombuffer(
    ref,
    dtype="<f4",
    offset=28 + length + view.get("byteOffset", 0),
    count=16 * len(skin["joints"]),
).reshape(-1, 16)
for source in g["skins"]:
    assert np.allclose(acc(source["inverseBindMatrices"]), bind)
    for target, reference in zip(source["joints"], skin["joints"]):
        node = g["nodes"][target]
        rest = canonical["nodes"][reference]
        assert node["name"] == rest["name"]
        node.pop("matrix", None)
        for channel in ("translation", "rotation", "scale"):
            if channel in rest:
                node[channel] = rest[channel]
g["nodes"][0].pop("matrix")
morphs = dict(
    bodyMass=0.08,
    muscularity=0.14,
    shoulderWidth=0.09,
    chestWidth=0.07,
    waistWidth=0.01,
    hipWidth=0.025,
    neckThickness=0.05,
)
for mesh in g["meshes"]:
    if "weights" in mesh:
        mesh["weights"] = [morphs[key] for key in mesh["extras"]["targetNames"]]


def shape_face(v):
    x, y, z = v.T.copy()
    front = smooth((z - 0.012) / 0.065)
    jaw = bell((y - 1.381) / 0.026) * front
    cheek = bell((y - 1.416) / 0.025) * bell((abs(x) - 0.049) / 0.027) * front
    v[:, 0] *= 1 + 0.043 * jaw - 0.046 * cheek
    v[:, 1] -= 0.004 * bell((y - 1.35) / 0.019) * front
    v[:, 2] += (
        front
        * (
            0.0028 * bell(x / 0.011) * bell((y - 1.43) / 0.024)
            + 0.002 * bell((y - 1.462) / 0.009) * bell((abs(x) - 0.03) / 0.03)
        )
        - 0.002 * cheek
    )
    return v


shape_face(attr(0, "POSITION"))
body = g["nodes"][64]["extras"]
landmarks = body["head_v1"]["landmarks"]
for key, value in landmarks.items():
    landmarks[key] = shape_face(np.array([value], dtype=float))[0].tolist()
body["portraitRevision"] = "naruto-v2.1.0"
# Each authored spike consists of ten rings of thirteen samples, root first.
hair = attr(1, "POSITION")
labels = components(1)
for k in np.unique(labels):
    mask = labels == k
    if mask.sum() != 130:
        continue
    rings = hair[mask].reshape(10, 13, 3)
    center = rings.mean(1, keepdims=True)
    t = np.linspace(0, 1, 10)[:, None, None]
    direction = center[-1] - center[0]
    crown = direction[0, 1] > 0
    length = (
        0.16 * np.cos(k * 2.41) + 0.035 if crown else -0.12 + 0.12 * np.sin(k * 1.7)
    )
    sweep = np.array(
        [0.012 * np.sin(k * 1.93), 0.004 * np.cos(k), -0.008 if crown else 0.002]
    )
    if center[-1, 0, 2] > 0.06 and not crown:
        sweep[1] += 0.019
        sweep[2] += 0.009
    hair[mask] = (
        center
        + (rings - center) * (1.07 - 0.33 * t)
        + t**1.6 * (length * direction + sweep)
    ).reshape(-1, 3)
# Keep temple underlayers inside the fabric band, leave bangs clear.
x, y, z = hair.T.copy()
tuck = (
    smooth((y - 1.472) / 0.012)
    * smooth((1.526 - y) / 0.012)
    * smooth((0.095 - z) / 0.02)
    * smooth((z + 0.04) / 0.035)
)
hair[:, 0] *= 1 - 0.14 * tuck
attr(1, "COLOR_0")[:] *= [0.96, 0.88, 1.65]
# Bring the cloth tails down toward the shoulder blades.
v = attr(5, "POSITION")
v[:, 2] += 0.052 * smooth((1.45 - v[:, 1]) / 0.18) * smooth((-v[:, 2] - 0.09) / 0.05)
# Tailoring in bind space. Keep shared seam coordinates coincident.
v = attr(2, "POSITION")
x, y, z = v.T.copy()
u = abs(x)
sleeve = smooth((u - 0.144) / 0.034) * smooth((1.25 - y) / 0.1)
torso = 1 - smooth((u - 0.129) / 0.032)
axis = 0.222 - 0.132 * (y - 0.89)
side = np.sign(x)
fold = y + 0.36 * z * side + 0.14 * (u - axis)
ease = 0.012 * bell((y - 0.875) / 0.07) + 0.01 * bell((y - 0.98) / 0.065)
wrinkle = (
    0.006 * bell((fold - 0.861) / 0.019)
    - 0.004 * bell((fold - 0.894) / 0.015)
    + 0.006 * bell((fold - 0.966) / 0.018)
    - 0.003 * bell((fold - 0.994) / 0.014)
)
v[:, 0] += side * sleeve * (ease + wrinkle) * np.clip((u - axis) / 0.049, -1, 1)
v[:, 2] += sleeve * (ease + wrinkle) * np.clip(z / 0.055, -1, 1)
# Hem compression releases into looser cloth above the ribbing.
line = y + 0.19 * x + 0.63 * x * x
drape = (
    0.009 * bell((y - 0.88) / 0.061)
    + 0.006 * bell((line - 0.855) / 0.019)
    - 0.004 * bell((line - 0.882) / 0.012)
    + 0.004 * bell((line - 0.935) / 0.022)
)
v[:, 2] += (
    torso * np.clip(z / 0.075, -1, 1) * (drape + 0.008 * bell((y - 1.14) / 0.095))
)
v[:, 0] += side * torso * smooth(u / 0.08) * drape * 0.65
v[:, 1] += 0.009 * smooth((y - 1.293) / 0.047) * torso
color = attr(2, "COLOR_0")
bones = [g["nodes"][j]["name"] for j in g["skins"][2]["joints"]]
arm = np.array(["Arm" in n for n in bones])[attr(2, "JOINTS_0")]
arm_weight = (arm * attr(2, "WEIGHTS_0")).sum(1)
color[(arm_weight > 0.45) & (color[:, 0] > 0.65)] = [0.019, 0.018, 0.032]
color[(color[:, 0] > 0.72) & (color[:, 1] < 0.3)] = [0.82, 0.165, 0.013]
# Red spiral sleeve badges, keep dark piping.
patch = attr(6, "COLOR_0")
patch[patch[:, 0] > 0.45] = [0.59, 0.034, 0.046]
# Garment relief follows the knee and ankle, fading under strapped accessories.
v = attr(3, "POSITION")
x, y, z = v.T.copy()
r = abs(x) - 0.082
line = y + 0.48 * r * np.sign(x) + 0.19 * z
depth = (
    0.009 * bell((y - 0.53) / 0.084)
    + 0.007 * bell((y - 0.39) / 0.04)
    + 0.006 * bell((line - 0.475) / 0.017)
    - 0.003 * bell((line - 0.452) / 0.012)
    + 0.005 * bell((line - 0.37) / 0.014)
)
depth *= 1 - smooth((y - 0.554) / 0.04)
v[:, 0] += np.sign(x) * depth * np.clip(r / 0.073, -1, 1) * smooth(abs(x) / 0.026)
v[:, 2] += depth * np.clip(z / 0.084, -1, 1)
attr(3, "COLOR_0")[:] = [0.82, 0.174, 0.014]
# Bake the Studio thigh correction using the actual joint tables.
for i in (3, 7, 8):
    nodes = g["skins"][i]["joints"]
    names = [g["nodes"][j]["name"] for j in nodes]
    x, y, z = attr(i, "POSITION").T
    mask = (y >= 0.55) & (y <= 0.85)
    leg = (1 - smooth((y - 0.66) / 0.19)) * (
        np.minimum(1, abs(x) / 0.035) if i == 3 else 1
    )
    joints = attr(i, "JOINTS_0")
    weights = attr(i, "WEIGHTS_0")
    joints[mask] = 0
    weights[mask] = 0
    joints[mask, 0] = np.where(
        (x[mask] > 0) & (i == 3),
        names.index("LeftUpperLeg"),
        names.index("RightUpperLeg"),
    )
    joints[mask, 1] = names.index("Hips")
    weights[mask, 0] = leg[mask]
    weights[mask, 1] = 1 - leg[mask]
# Preserve split normals by transporting them through the change of surface frame.
for i, m in enumerate(g["meshes"]):
    p = m["primitives"][0]
    a = g["accessors"][p["attributes"]["POSITION"]]
    v = attr(i, "POSITION")
    f = faces(i)
    a.update(min=v.min(0).tolist(), max=v.max(0).tolist())
    if i in (0, 1, 2, 3, 5):
        old = np.frombuffer(
            b,
            dtype="<f4",
            offset=28 + l + g["bufferViews"][a["bufferView"]]["byteOffset"],
            count=v.size,
        ).reshape(v.shape)

        def normals(v):
            n = np.zeros_like(v)
            u, w, t = v[f].transpose(1, 0, 2)
            cross = np.cross(w - u, t - u)
            for index in f.T:
                np.add.at(n, index, cross)
            return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)

        normal = attr(i, "NORMAL")
        change = normals(v) - normals(old)
        normal += change
        normal /= np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-12)
    weights = attr(i, "WEIGHTS_0")
    joints = attr(i, "JOINTS_0")
    joints[weights == 0] = 0
    weights /= weights.sum(1, keepdims=True)
    for key in ("NORMAL", "WEIGHTS_0", "JOINTS_0", "COLOR_0"):
        accessor = g["accessors"][p["attributes"][key]]
        for bound in ("min", "max"):
            accessor.pop(bound, None)
    if i:
        g["nodes"][64 + 2 * i]["extras"]["sourceRevision"] = "naruto@5"


def revision(obj):
    if isinstance(obj, list):
        for item in obj:
            revision(item)
    elif isinstance(obj, dict):
        if obj.get("assetId", "").startswith("cast_male_naruto_"):
            obj["assetVersion"] = "2.1.0"
        for item in obj.values():
            revision(item)


revision(g["nodes"][0]["extras"])
g["nodes"][0]["extras"]["equipped"]["face"]["expression"] = "determined"
texture = (out / "source/face.png").read_bytes()
image = g["bufferViews"][g["images"][0]["bufferView"]]
assert image["byteOffset"] + image["byteLength"] == len(data)
binary = bytes(data[: image["byteOffset"]]) + texture
image["byteLength"] = len(texture)
g["buffers"][0]["byteLength"] = len(binary)


def chunk(content, tag, padding):
    content += padding * (-len(content) % 4)
    return struct.pack("<I4s", len(content), tag) + content


def encode(doc, raw):
    # glTF ignores parent transforms for skins. Make each mesh a scene root.
    from copy import deepcopy

    doc = deepcopy(doc)
    old = doc["nodes"]
    doc["nodes"] = old[:64] + [n for n in old[64:] if "mesh" in n]
    doc["nodes"][0]["children"] = [1]
    doc["nodes"][1]["children"] = [2]
    doc["scenes"][0]["nodes"] = [0, *range(64, len(doc["nodes"]))]
    payload = chunk(
        json.dumps(doc, separators=(",", ":")).encode(), b"JSON", b" "
    ) + chunk(raw, b"BIN\0", b"\0")
    return struct.pack("<4sII", b"glTF", 2, len(payload) + 12) + payload


from copy import deepcopy


def standalone(i):
    # The source rig occupies nodes 2..63. Keep its joint numbering intact.
    doc = deepcopy(g)
    nodes = doc["nodes"]
    doc["nodes"] = nodes[:64] + [nodes[64 + 2 * i]]
    nodes[0]["children"] = [1]
    nodes[0]["extras"] = {}
    nodes[1]["children"] = [2, 64]
    node = doc["nodes"][64]
    node["mesh"] = node["skin"] = 0
    doc["skins"] = [doc["skins"][i]]
    doc["meshes"] = [doc["meshes"][i]]
    p = doc["meshes"][0]["primitives"][0]
    doc["materials"] = [doc["materials"][p["material"]]]
    p["material"] = 0
    raw = bytearray()
    doc["accessors"] = []
    doc["bufferViews"] = []

    def copy_view(obj):
        v = deepcopy(g["bufferViews"][obj["bufferView"]])
        start = v["byteOffset"]
        raw.extend(bytes(-len(raw) % 4))
        v["byteOffset"] = len(raw)
        raw.extend(binary[start : start + v["byteLength"]])
        obj["bufferView"] = len(doc["bufferViews"])
        doc["bufferViews"].append(v)

    def copy_accessor(obj, key):
        a = deepcopy(g["accessors"][obj[key]])
        copy_view(a)
        obj[key] = len(doc["accessors"])
        doc["accessors"].append(a)

    for fields in [p["attributes"], *p.get("targets", [])]:
        for key in fields:
            copy_accessor(fields, key)
    copy_accessor(p, "indices")
    copy_accessor(doc["skins"][0], "inverseBindMatrices")
    if i:
        for key in ("textures", "images", "samplers"):
            del doc[key]
    else:
        copy_view(doc["images"][0])
    doc["buffers"][0]["byteLength"] = len(raw)
    return encode(doc, bytes(raw))


parts = out
parts.mkdir(exist_ok=True)
assets = []
rig = "humanoid_v1"
version = "2.1.0"
for i, m in enumerate(g["meshes"]):
    node = g["nodes"][64 + 2 * i]
    slot = node["extras"].get("layer", "body")
    node["extras"].update(morphoraSlot=slot, component=slot)
    filename = "Naruto_" + slot + ".glb"
    raw = standalone(i)
    (parts / filename).write_bytes(raw)
    digest = sha256(raw).hexdigest()
    topology = sha256(faces(i).tobytes()).hexdigest()
    asset = dict(
        slot=slot,
        id="Naruto_" + slot,
        version=version,
        sha256=digest,
        topology=topology,
        rig=rig,
        approval="review",
        source=filename,
    )
    if i:
        asset["fit"] = dict(body=assets[0]["sha256"], rig=rig, profile="male_lean")
    assets.append(asset)
project = json.loads(base.with_suffix(".json").read_text())
revision(project)
project["sharedLook"]["recipe"] = "naruto@5"
project["slots"]["face"]["expression"] = "determined"
config = project["body"]
config["morphs"] = morphs
config["proportions"]["legProportion"] = 1
joints = [g["nodes"][n]["name"] for n in g["skins"][0]["joints"]]
desc = dict(
    version="1.0.0",
    runtime=">=1.0.0 <2.0.0",
    id="Naruto",
    name=project["name"],
    assetVersion=version,
    mode="review",
    coordinates="m/+Y-up/+Z-forward/+X-left/floor/A",
    body=dict(
        id=assets[0]["id"],
        revision=assets[0]["sha256"],
        topology=assets[0]["topology"],
        preset=config["preset"],
        height=config["height"],
        proportions=config["proportions"],
        morphs=config["morphs"],
    ),
    rig=dict(
        id=rig, version="1.0.0", bones={name: name for name in joints}, sockets={}
    ),
    geometry="sculpt-evaluated/morphs-live",
    assets=assets,
    materials=[m["name"] for m in g["materials"]],
    textures=["Naruto_face"],
    rendering=dict(
        profile="morphora-anime-v2",
        fallback="glTF-PBR",
        faceMask="_FACEZONE",
        parameters=dict(portrait=body["portraitRevision"]),
    ),
    animations=[],
    facial=["atlas-blink"],
    physics=dict(hair="hair-animation-v1", cloth=None),
    required=["skinning"],
    optional=["anime-v2", "morphs"],
    exporter="naruto-review@2.1.0",
)
g["nodes"][0]["extras"]["morphora"] = desc
g["textures"][0]["name"] = "Naruto_face"
raw = encode(g, binary)
(out / "Naruto.glb").write_bytes(raw)
(out / "Naruto.manifest.json").write_text(
    json.dumps(
        dict(character=desc, files={"character.glb": sha256(raw).hexdigest()}), indent=2
    )
    + "\n"
)
(out / "Naruto.project.json").write_text(json.dumps(project, indent=2) + "\n")
profiles = [
    "skin",
    "hair",
    "fabric",
    "fabric",
    "leather",
    "fabric",
    "fabric",
    "fabric",
    "leather",
    "fabric",
    "fabric",
]
meta = dict(
    schemaVersion=1,
    id="Naruto",
    name="Naruto Uzumaki",
    category="body",
    version="2.1.0",
    bodyTypes=["male_lean"],
    skeleton="humanoid_v1",
    sockets=[],
    materialProfile="mixed",
    materialProfiles={m["name"]: p for m, p in zip(g["materials"], profiles)},
    physicsProfile="none",
    requiredMorphs=body["targetNames"],
    contributor="Morphora",
    source="Studio naruto@4, Alex V2 male_lean. Editable review layer in source/build.py.",
    license="Character study for review only. No franchise or redistribution rights asserted.",
    bodyRevision="2.0.0",
)
(out / "Naruto.json").write_text(json.dumps(meta, indent=2) + "\n")

categories = {
    "upperClothing": "upper-clothing",
    "lowerClothing": "lower-clothing",
    "hair": "hair",
    "body": "body",
    "footwear": "footwear",
}
for i, asset in enumerate(assets):
    part = dict(
        meta,
        id=asset["id"],
        name="Naruto • " + asset["slot"],
        category=categories.get(asset["slot"], "accessory"),
        materialProfile=profiles[i],
        requiredMorphs=g["meshes"][i].get("extras", {}).get("targetNames", []),
    )
    part.pop("materialProfiles")
    (out / (asset["id"] + ".json")).write_text(json.dumps(part, indent=2) + "\n")
