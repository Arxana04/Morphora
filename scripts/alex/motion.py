"""Bake the five local Morphora clips onto Alex's dressed review rig."""

import json

import numpy as np
from glb import GLB, out, root, save
from scipy.spatial.transform import Rotation, Slerp

b = GLB(out / "Alex.glb")
g = b.g
nodes = g["nodes"]
lookup = {node["name"]: i for i, node in enumerate(nodes)}
regions = json.loads((out / "regions.json").read_text())
ids = regions["foot"] + regions["toe"]
p = np.c_[b.a[0][ids], np.ones(len(ids))]
j, w = b.a[4][ids], b.a[5][ids]
ibm = b.a[b.ibm].reshape(-1, 4, 4).transpose(0, 2, 1)


def feet(hips, rotations):
    frames = len(hips)
    world = np.empty((len(nodes), frames, 4, 4))

    def walk(i, parent):
        node = nodes[i]
        name = node["name"]
        m = np.tile(np.eye(4), (frames, 1, 1))
        m[:, :3, 3] = hips if name == "Hips" else node.get("translation", [0, 0, 0])
        if name in rotations:
            m[:, :3, :3] = Rotation.from_quat(rotations[name]).as_matrix()
        m[:, :3, :3] *= np.array(node.get("scale", [1, 1, 1]))
        world[i] = parent @ m
        for child in node.get("children", []):
            walk(child, world[i])

    walk(0, np.eye(4))
    y = np.zeros((frames, len(ids)))
    for k in np.unique(j[w > 0]):
        weight = np.sum(w * (j == k), axis=1)
        y += ((world[k] @ ibm[k])[:, 1, :] @ p.T) * weight
    return y.min(1)


def acc(x, kind):
    i = len(b.a)
    b.a.append(x)
    g["accessors"].append(
        dict(
            type=kind, componentType=5126, min=x.min(0).tolist(), max=x.max(0).tolist()
        )
    )
    return i


clips = json.loads(
    (root / "styleguard/reference-assets/animations/locomotion.json").read_text()
)["male"]["clips"]
g["animations"] = []
report = {}
for clip in clips:
    name = clip["name"]
    frames = clip["frames"]
    source_times = np.arange(frames) / clip["fps"]
    hips = np.array(clip["hips"]).reshape(-1, 3) + nodes[lookup["Hips"]]["translation"]
    rot = {k: np.array(v).reshape(-1, 4) for k, v in clip["rotations"].items()}
    # Also sample fractional sprint frames to catch toe dips between keys.
    times = np.linspace(0, source_times[-1], (frames - 1) * 4 + 1)
    t = acc(times[:, None], "SCALAR")
    rot = {
        k: Slerp(source_times, Rotation.from_quat(q))(times).as_quat()
        for k, q in rot.items()
    }
    hips = np.column_stack([np.interp(times, source_times, v) for v in hips.T])
    y = feet(hips, rot)
    # Correct root height only. Preserve the original horizontal track, timing and flight.
    correction = -np.minimum(y, 0)
    if name in ("Idle", "Walk_Forward"):
        correction = -y
    hips[:, 1] += correction / nodes[0]["scale"][1]
    final = feet(hips, rot)
    report[name] = dict(
        frames=len(times),
        fps=4 * clip["fps"],
        rawMinMm=float(y.min() * 1000),
        finalMinMm=float(final.min() * 1000),
        peakMm=float(final.max() * 1000),
        maxAdjustmentMm=float(abs(correction).max() * 1000),
    )
    anim = dict(name=name, channels=[], samplers=[])
    for key, values in [("Hips", hips), *rot.items()]:
        move = values.shape[1] == 3
        anim["channels"].append(
            dict(
                sampler=len(anim["samplers"]),
                target=dict(
                    node=lookup[key], path="translation" if move else "rotation"
                ),
            )
        )
        anim["samplers"].append(
            dict(
                input=t,
                output=acc(values, "VEC3" if move else "VEC4"),
                interpolation="LINEAR",
            )
        )
    g["animations"].append(anim)
save(b, out / "Alex-motion.glb")
(out / "ground.json").write_text(json.dumps(report, indent=2))
