import numpy as np, json, struct, hashlib, trimesh
from pathlib import Path
from scipy.sparse import diags
from scipy.spatial.transform import Rotation


def write(v, f, bones):
    mesh = trimesh.Trimesh(v, f, process=False)
    names = list(bones)
    nodes = []
    buf = bytearray()
    g = dict(
        asset=dict(version="2.0"),
        scene=0,
        scenes=[dict(nodes=[0, len(names)])],
        nodes=nodes,
        accessors=[],
        bufferViews=[],
        animations=[],
    )

    def put(a, kind="VEC3", dtype="<f4"):
        a = np.asarray(a, dtype=dtype)
        i = len(g["accessors"])
        g["bufferViews"].append(
            dict(buffer=0, byteOffset=len(buf), byteLength=a.nbytes)
        )
        buf.extend(a.tobytes())
        buf.extend(bytes(-len(buf) % 4))
        entry = dict(
            bufferView=i,
            componentType=5126 if dtype == "<f4" else 5123,
            count=len(a),
            type=kind,
        )
        if kind in ["VEC3", "SCALAR"]:
            entry.update(
                min=np.atleast_1d(a.min(0)).tolist(),
                max=np.atleast_1d(a.max(0)).tolist(),
            )
        g["accessors"].append(entry)
        return i

    ib = []
    scores = []
    x, y, z = v.T
    for n, (parent, p) in bones.items():
        p = np.array(p)
        kids = [i for i, b in enumerate(names) if bones[b][0] == n]
        nodes.append(
            dict(
                name=n,
                translation=(
                    (p - (np.array(bones[parent][1]) if parent else 0)) / 100
                ).tolist(),
            )
        )
        if kids:
            nodes[-1]["children"] = kids
        mat = np.eye(4)
        mat[3, :3] = -p / 100
        ib.append(mat)
        ends = [
            np.array(bones[names[i]][1])
            for i in kids
            if "Eye" not in names[i] and names[i] != "Jaw"
        ]
        if n == "Root" or "Eye" in n:
            scores.append(np.zeros(len(v)))
            continue
        if not ends:
            ends = [p + [0, -3, 0]]
        dist = np.full(len(v), 1e6)
        for e in ends:
            d = e - p
            t = np.clip((v - p) @ d / (d @ d), 0.08, 0.92)
            dist = np.minimum(dist, np.linalg.norm(v - p - t[:, None] * d, axis=1))
        if n == "Head":
            dist = np.linalg.norm(v - [0, 217, 2], axis=1) * 0.65
        if n == "Jaw":
            dist += 5
        if n == "Hips":
            dist = np.minimum(dist, np.linalg.norm(v - [0, 107, 0], axis=1))
        scores.append((dist + 1.4) ** -6)
    w = np.array(scores).T
    # Exclude nearby but anatomically unrelated influences across the axilla and groin.
    for i, n in enumerate(names):
        arm = any(
            k in n
            for k in ("Arm", "Hand", "Thumb", "Middle", "Ring", "Index", "Little")
        )
        if arm:
            w[:, i] *= np.clip((abs(x) - 27) / 14, 0, 1) ** 3
        if n.endswith("Shoulder"):
            w[:, i] *= np.clip((y - 147) / 20, 0, 1)
        if "Leg" in n:
            w[:, i] *= np.clip((125 - y) / 18, 0, 1) * np.clip((42 - abs(x)) / 7, 0, 1)
        if n.startswith(("Left", "Right")):
            w[:, i] *= np.clip((x * (1 if n.startswith("Left") else -1) + 8) / 16, 0, 1)
    w /= w.sum(1, keepdims=True)
    A = mesh.vertex_adjacency_graph
    from networkx import to_scipy_sparse_array

    a = to_scipy_sparse_array(A, nodelist=range(len(v)), dtype=float)
    a = diags(1 / a.sum(1)) @ a
    for _ in range(18):
        w = 0.65 * w + 0.35 * (a @ w)
    blend = np.clip((y - 60) / 30, 0, 1) * np.clip((50 - abs(x)) / 20, 0, 1)
    for _ in range(55):
        w += 0.5 * blend[:, None] * (a @ w - w)
    # Remove low-weight discontinuities at the four-influence cutoff.
    cut = np.sort(w, axis=1)[:, -5]
    w = np.maximum(0, w - cut[:, None])
    j = np.argsort(-w, axis=1)[:, :4]
    w = np.take_along_axis(w, j, axis=1)
    w /= w.sum(1, keepdims=True)
    norm = mesh.vertex_normals
    attrs = dict(
        POSITION=put(v / 100),
        NORMAL=put(norm),
        TEXCOORD_0=put(
            np.c_[0.5 + np.arctan2(x, z) / (2 * np.pi), 1 - y / 233], "VEC2"
        ),
        JOINTS_0=put(j, "VEC4", "<u2"),
        WEIGHTS_0=put(w, "VEC4"),
    )
    targets = {}
    # A smooth spatial vector field keeps neighbouring folds moving together.
    from scipy.spatial import cKDTree

    tree = cKDTree(v)
    kernel = tree.sparse_distance_matrix(tree, 16, output_type="coo_matrix").tocsr()
    kernel.data = np.exp(-(kernel.data**2) / 32)
    flow = (kernel @ norm) / np.asarray(kernel.sum(1))

    def region(name, c, r, axis=(1, 1, 1), length=2):
        d = np.c_[abs(x), y, z] - c
        targets[name] = flow * axis * np.exp(-((d / r) ** 2).sum(1))[:, None] * length

    for name, c, r in [
        ("chestWidth", (29, 170, 2), (10, 15, 20)),
        ("chestDepth", (9, 174, 22), (23, 15, 12)),
        ("pectoralVolume", (17, 169, 23), (14, 11, 8)),
        ("shoulderWidth", (47, 176, 0), (15, 16, 20)),
        ("deltoidVolume", (41, 176, 2), (13, 13, 17)),
        ("trapeziusVolume", (19, 191, -5), (17, 10, 16)),
        ("upperBackWidth", (29, 164, -9), (9, 21, 12)),
        ("armVolume", (51, 158, 0), (13, 13, 15)),
        ("forearmVolume", (63, 134, 3), (12, 11, 12)),
        ("ribcageWidth", (26, 153, 1), (10, 15, 18)),
        ("abdominalVolume", (6, 141, 17), (12, 17, 8)),
        ("obliqueDefinition", (18, 141, 9), (6, 15, 6)),
        ("waistWidth", (20, 128, 0), (9, 11, 16)),
        ("lumbarDepth", (7, 133, -13), (13, 17, 7)),
        ("pelvicWidth", (19, 111, 0), (8, 10, 12)),
        ("hipVolume", (11, 104, -14), (13, 11, 10)),
        ("thighVolume", (22, 89, 3), (15, 15, 15)),
        ("kneeWidth", (30, 68, 8), (10, 9, 10)),
        ("calfVolume", (33, 50, -4), (13, 12, 11)),
        ("hockProportion", (35, 31, -10), (11, 10, 10)),
    ]:
        region(name, c, r)
    foot = np.clip((22 - y) / 14, 0, 1)
    targets.update(
        footSize=np.c_[x - 39 * np.sign(x), y, z] * foot[:, None] * 0.1,
        toeSpread=np.c_[
            (x - 39 * np.sign(x)) * foot * np.clip((z - 9) / 14, 0, 1) * 0.2,
            y * 0,
            y * 0,
        ],
        height=v * 0.035,
        muscularity=flow * 0.65,
        bodyMass=flow * np.clip((y - 5) / 20, 0, 1)[:, None],
        proportion=np.c_[0 * x, np.maximum(y - 109, 0) * 0.04, z * 0],
        stance=np.c_[np.tanh(x / 14) * np.clip((108 - y) / 70, 0, 1) * 4, 0 * y, 0 * y],
    )
    for d in targets.values():
        d[:, 1] *= np.minimum(y / 5, 1)
    prim = dict(
        attributes=attrs,
        indices=put(f.flatten(), "SCALAR", "<u2"),
        material=0,
        targets=[dict(POSITION=put(d / 100)) for d in targets.values()],
    )
    g["meshes"] = [
        dict(
            name="BeastHybrid",
            primitives=[prim],
            weights=[0] * len(targets),
            extras=dict(targetNames=list(targets)),
        )
    ]
    g["materials"] = [
        dict(
            name="mat_body_skin",
            pbrMetallicRoughness=dict(
                baseColorFactor=[0.72, 0.55, 0.42, 1],
                metallicFactor=0,
                roughnessFactor=0.84,
            ),
        )
    ]
    nodes.append(
        dict(
            name="BeastHybridSkin",
            mesh=0,
            skin=0,
            extras=dict(rigExtension="digitigrade_v1", headSocket="Head"),
        )
    )
    g["skins"] = [
        dict(
            joints=list(range(len(names))),
            skeleton=0,
            inverseBindMatrices=put(ib, "MAT4"),
        )
    ]
    for clip, amount in [
        ("Walk", 20),
        ("Run", 35),
        ("Crouch", 40),
        ("Jump", 32),
        ("Land", 28),
    ]:
        anim = dict(name=clip, channels=[], samplers=[])
        t = np.linspace(0, 1, 25)
        time = put(t, "SCALAR")

        def track(n, val, path="rotation"):
            anim["channels"].append(
                dict(
                    sampler=len(anim["samplers"]),
                    target=dict(node=names.index(n), path=path),
                )
            )
            anim["samplers"].append(
                dict(
                    input=time,
                    output=put(val, "VEC4" if path == "rotation" else "VEC3"),
                )
            )

        cycle = clip in ["Walk", "Run"]
        h = np.sin(np.pi * t) ** 2
        dy = (
            (0.24 if clip == "Jump" else -0.12) * h
            if not cycle
            else 0.025 * np.sin(2 * np.pi * t) ** 2
        )
        track("Hips", np.c_[0 * t, 1.08 + dy, 0 * t], "translation")
        for side, s in [("Left", 1), ("Right", -1)]:
            phase = s * np.sin(2 * np.pi * t) if cycle else h
            for joint, angle in [
                ("UpperLeg", -phase),
                ("LowerLeg", np.maximum(phase, 0) * 1.3),
                ("Hock", -np.maximum(phase, 0) * 0.55),
                ("Foot", phase * 0.25),
                ("Toes", -0.22 * phase),
                ("UpperArm", phase),
                ("LowerArm", -0.5 * abs(phase)),
            ]:
                track(
                    side + joint,
                    Rotation.from_euler(
                        "x", (angle * amount)[:, None], degrees=True
                    ).as_quat(),
                )
        # Recover root height from the evaluated soles at each sample.
        for frame in range(len(t)):
            matrices = np.tile(np.eye(4), (len(names), 1, 1))
            for i, node in enumerate(nodes[:-1]):
                matrices[i, :3, 3] = node["translation"]
            for ch in anim["channels"][1:]:
                acc = anim["samplers"][ch["sampler"]]["output"]
                q = np.frombuffer(
                    buf,
                    dtype="<f4",
                    offset=g["bufferViews"][acc]["byteOffset"] + frame * 16,
                    count=4,
                ).copy()
                matrices[ch["target"]["node"], :3, :3] = Rotation.from_quat(
                    q
                ).as_matrix()
            for i, name in enumerate(names[1:], 1):
                matrices[i] = matrices[names.index(bones[name][0])] @ matrices[i]
            sk = matrices @ np.array(ib).transpose(0, 2, 1)
            footmask = y < 30
            floor = np.einsum(
                "nik,nk,ni->n",
                sk[j[footmask], 1, :],
                np.c_[v[footmask] / 100, np.ones(footmask.sum())],
                w[footmask],
            ).min()
            acc = anim["samplers"][0]["output"]
            struct.pack_into(
                "<f",
                buf,
                g["bufferViews"][acc]["byteOffset"] + 12 * frame + 4,
                1.08 - floor + (0.29 * h[frame] if clip == "Jump" else 0),
            )
        g["animations"].append(anim)
    g["buffers"] = [dict(byteLength=len(buf))]
    b = json.dumps(g, separators=(",", ":")).encode()
    b += b" " * (-len(b) % 4)
    out = (
        struct.pack("<4sIII4s", b"glTF", 2, 28 + len(b) + len(buf), len(b), b"JSON")
        + b
        + struct.pack("<I4s", len(buf), b"BIN\0")
        + buf
    )
    url = "/assets/bodies/beast/beast_hybrid_v1.glb"
    Path(url[1:]).write_bytes(out)
    p = Path("assets/registry.json")
    entry = dict(
        id="beast_hybrid_v1",
        version="1.0.0",
        name="Beast Hybrid V1",
        category="body",
        gender=["male", "female"],
        modelUrl=url,
        sha256=hashlib.sha256(out).hexdigest(),
        rigVersion="humanoid_v1",
        attachmentType="skinned",
        compatibleBodyPresets=[],
        supportedMorphs=list(targets),
        defaultMorphs=dict.fromkeys(targets, 0),
        supportedProportions=[],
        assetQuality="temporary_dev",
        limitations=[
            "non_human_humanoid / digitigrade_v1. Neutral head, claw-compatible hands, elevated hocks. Experimental. Human garments require refitting."
        ],
        license=dict(type="MIT", source="Morphora original procedural anatomy"),
        status="available",
    )
    s = p.read_text()
    marker = ',\n    {\n      "id": "beast_hybrid_v1"'
    if marker in s:
        # Drop only the Beast record. Others may follow it.
        start = s.index(marker)
        _, end = json.JSONDecoder().raw_decode(s, s.index("{", start))
        s = s[:start] + s[end:]
    p.write_text(
        s.rstrip().removesuffix("\n  ]\n}")
        + ",\n    "
        + json.dumps(entry, indent=2).replace("\n", "\n    ")
        + "\n  ]\n}\n"
    )
