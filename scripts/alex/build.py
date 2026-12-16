"""Build isolated review assets. Never write into the production registry."""

import hashlib
import subprocess
import tempfile

from cage import build
from glb import GLB, Path, json, np, out, root, save


def reduce(a, start, idx, count):
    with tempfile.TemporaryDirectory() as d:
        for k, x in [
            ("p", a[start]),
            ("a", np.c_[a[start + 1], a[start + 2]]),
            ("f", idx),
        ]:
            x.astype("uint32" if k == "f" else "float32").tofile(Path(d) / k)
        subprocess.run(
            ["node", Path(__file__).with_name("reduce.mjs"), d, str(count)], check=True
        )
        f = np.fromfile(Path(d) / "result", dtype="uint32").reshape(-1, 3)
        x, y, z = a[start][f].transpose(1, 0, 2)
        f = f[np.linalg.norm(np.cross(y - x, z - x), axis=1) > 1e-12]
        ids, inv = np.unique(f.ravel(), return_inverse=True)
        return ids, inv.reshape(-1, 3)


def normals(p, f):
    x, y, z = p[f].transpose(1, 0, 2)
    n = np.zeros_like(p)
    np.add.at(n, f, np.cross(y - x, z - x)[:, None, :])
    return n / np.maximum(1e-12, np.linalg.norm(n, axis=1)[:, None])


def targets(p, r):
    x, y, z = p.T
    arm = np.isin(r, ["arm", "shoulder"]) & (abs(x) > 136)
    leg = np.isin(r, ["leg", "hip"]) & (y < 811)
    core = np.isin(r, ["torso", "hip", "shoulder"]) & ~(arm | leg)
    dx = x - np.sign(x) * np.where(
        arm, np.interp(y, [759, 996, 1279], [231, 207, 180]), np.where(leg, 76, 0)
    )
    d = np.c_[dx, np.zeros(len(x)), z]
    d /= np.maximum(22, np.linalg.norm(d, axis=1))[:, None]

    def g(h, w):
        return np.exp(-(((y - h) / w) ** 2))

    upper = g(1110, 100) + 0.68 * g(936, 80)
    lower = g(690, 135) + 0.7 * g(355, 105)
    mass = core * 16 + arm * 6 * upper + leg * 8 * lower
    muscle = core * g(1170, 95) * 11 + arm * 7 * upper + leg * 9 * lower
    shoulder = np.c_[
        np.sign(x)
        * (arm | core)
        * np.clip((abs(x) - 43) / 92, 0, 1)
        * g(1260, 142)
        * 23,
        np.zeros((len(x), 2)),
    ]
    return [
        a * 0.001
        for a in [
            d * mass[:, None],
            d * muscle[:, None],
            shoulder,
            *[
                d * (core * g(h, w) * size)[:, None]
                for h, w, size in [(1170, 96, 21), (1000, 76, 23), (868, 74, 18)]
            ],
        ]
    ]


def strip(b, keep):
    # Compact accessors when separating clothing from the source.
    g = b.g
    remap = {old: new for new, old in enumerate(keep)}
    g["accessors"] = [g["accessors"][i] for i in keep]
    b.a = [b.a[i] for i in keep]
    g["skins"][0]["inverseBindMatrices"] = remap[b.ibm]
    for mesh in g["meshes"]:
        for p in mesh["primitives"]:
            p["indices"] = remap[p["indices"]]
            for d in [p["attributes"], *p.get("targets", [])]:
                for k, v in d.items():
                    d[k] = remap[v]


def finish_asset(b, path):
    # Emit only weighted joint references and add an independent neck delta.
    a = b.a
    a[4][a[5] == 0] = 0
    mesh = b.g["meshes"][0]
    names = mesh["extras"]["targetNames"]
    if "neckThickness" not in names:
        names.append("neckThickness")
        mesh["weights"].append(0)
        x, y, z = a[0].T
        strength = np.exp(-(((y - 1.337) / 0.035) ** 2)) * np.clip(
            (0.090 - abs(x)) / 0.035, 0, 1
        )
        if "cageOffset" in mesh["extras"]:
            strength[: mesh["extras"]["cageOffset"]] = 0
        else:
            strength *= 0.25
        delta = np.c_[x * strength, np.zeros_like(y), (z + 0.006) * strength] * 0.13
        mesh["primitives"][0]["targets"].append({"POSITION": len(a)})
        a.append(delta)
        b.g["accessors"].append(dict(componentType=5126, type="VEC3"))
    mesh["extras"]["bodyVersion"] = "male_base_v2"
    save(b, path)


def source():
    path = out / "alex-v1.glb"
    assert (
        hashlib.sha256(path.read_bytes()).hexdigest()
        == "5ef142680d4a3085b182e2996fb19767035a79c9ce681cf0ecd4f1eedd882266"
    )
    b = GLB(path)
    b.bake()
    return b


def align(b):
    # Recompute local offsets in scaled parent space, preserving the humanoid hierarchy.
    for sign, k in [(1, 0), (-1, 23)]:
        b.world[17 + k, :2, 3] = [sign * 0.172, 1.253]
        b.world[18 + k, 0, 3] += sign * 0.016
        b.world[19 + k : 35 + k, 0, 3] += sign * 0.030
        b.world[23 + k : 35 + k, 0, 3] -= sign * 0.003
        for i in range(17 + k, 35 + k):
            parent = next(
                a
                for a, node in enumerate(b.g["nodes"])
                if i in node.get("children", [])
            )
            b.g["nodes"][i]["translation"] = (
                np.linalg.inv(b.world[parent]) @ b.world[i]
            )[:3, 3].tolist()
    b.rebind()


def body():
    b = source()
    align(b)
    a = b.a
    g = b.g
    c = build()
    p, f, j, w, r = c.finish()
    with (out / "cage.obj").open("w") as file:
        np.savetxt(file, p * 0.001, fmt="v %.7f %.7f %.7f")
        np.savetxt(file, c.quads + 1, fmt="f %d %d %d %d")
    tri = a[12].reshape(-1, 3)
    ids, head = reduce(
        a,
        0,
        tri[(tri.max(1) < 34161) | ((tri.min(1) >= 36521) & (tri.max(1) < 48621))],
        5050,
    )
    hair, hf = reduce(a, 15, a[19], 4250)
    print("body, head, hair triangles", len(f), len(head), len(hf))
    for i in range(15, 19):
        a[i] = a[i][hair]
    a[19] = hf.reshape(-1, 1)
    n = normals(p, f)
    color = np.ones((len(p), 4))
    color[:, :3] *= (1 - 0.16 * np.clip((p[:, 1] - 1300) / 60, 0, 1))[:, None]
    for i, v in enumerate(
        [p * 0.001, n, np.tile([0.032, 0.05], (len(p), 1)), color, j, w, *targets(p, r)]
    ):
        a[i] = np.vstack((a[i][ids] if i < 6 else np.zeros((len(ids), 3)), v))
    a[12] = np.vstack((head, f + len(ids))).reshape(-1, 1)
    g["meshes"][0]["primitives"].pop()
    g["materials"].pop(1)
    g["meshes"][1]["primitives"][0]["material"] = 1
    g["meshes"][0]["extras"].update(bodyVersion="male_base_v2", cageOffset=len(ids))
    strip(b, [*range(13), *range(14, 20)])
    finish_asset(b, out / "male_base_v2.glb")
    masks = {key: (np.where(r == key)[0] + len(ids)).tolist() for key in np.unique(r)}
    (out / "regions.json").write_text(json.dumps(masks))


def set_surface(b, p, f, j, w, color, delta):
    a = b.a
    for i, v in enumerate(
        [p * 0.001, normals(p, f), np.zeros((len(p), 2)), color, j, w, *delta]
    ):
        a[i] = v
    a[12] = f.reshape(-1, 1)


def tailor(b, tee):
    c = build()
    p, f, j, w, r = c.finish()
    x, y, z = p.T
    if tee:
        valid = (
            np.isin(r, ["torso", "shoulder", "arm", "hip"])
            & (y > 910)
            & ((r != "arm") | (y > 1130))
        )
    else:
        valid = (
            (y > 635) & (y < 965) & (abs(x) < 149) & np.isin(r, ["leg", "hip", "torso"])
        )
    q = c.quads[valid[c.quads].all(1)]
    ids, inv = np.unique(q.ravel(), return_inverse=True)
    q = inv.reshape(-1, 4)
    # Outer panels use the same deformation samples as the fitting body.
    P = p[ids].copy()
    R = r[ids]
    X, Y, Z = P.T
    N = normals(p, f)[ids]
    if tee:
        sleeve = (R == "arm") | ((R == "shoulder") & (abs(X) > 138))
        ease = np.where(sleeve, 10, 11) + 6 * np.exp(-(((Y - 970) / 72) ** 2))
        ease += (
            1.5
            * np.cos(7 * np.arctan2(Z, X) + Y * 0.023)
            * np.exp(-(((Y - 980) / 65) ** 2))
        )
        inner = (abs(X) > 96) & (abs(X) < 166) & (Y > 1100) & (Y < 1210)
        ease[inner] = np.minimum(ease[inner], 6.1 + 0.005 * Z[inner] ** 2)
        P += N * ease[:, None]
        # Let the shirt hang clear below the rib cage.
        hem = Y < 940
        Y[hem] = 906 + 4 * (X[hem] / 140) ** 2 + 22 * np.maximum(0, Z[hem] / 105) ** 2
        X[hem] *= 1.060
        Z[hem] *= 1.105
        color = np.tile([0.89, 0.89, 0.93, 1.0], (len(P), 1))
    else:
        N[:, 0] *= np.clip(abs(X) / 34, 0, 1)
        P += N * 9
        Y[Y < 660] = 621
        X[Y < 720] *= 1.018
        Z[Y < 720] *= 1.05
        color = np.tile([0.013, 0.015, 0.023, 1.0], (len(P), 1))
        color[Y > 940, :3] *= 0.65
    # Smooth the cloth across tight underarm and inseam turns.
    src, dst = q.ravel(), np.roll(q, 1, axis=1).ravel()
    rate = (inner if tee else ((abs(X) < 46) & (Y > 730) & (Y < 828)))[:, None] * 0.25
    for _ in range(4):
        avg = np.zeros_like(P)
        np.add.at(avg, src, P[dst])
        P += rate * (avg / np.bincount(src)[:, None] - P)
    # Finish open edges with a narrow turned return.
    edges = {}
    for face in q:
        for a, d in zip(face, np.roll(face, -1)):
            if (d, a) in edges:
                del edges[d, a]
            else:
                edges[a, d] = 1
    boundary = np.unique(list(edges))
    dup = {i: len(P) + k for k, i in enumerate(boundary)}
    extra = P[boundary] - N[boundary] * (1.8 if tee else 3)
    if tee:
        collar = extra[:, 1] > 1250
        extra[collar, 1] += 3
        extra[collar, 0] *= 0.96
    new = np.array([[d, a, dup[a], dup[d]] for a, d in edges])
    q = np.vstack((q, new))
    P = np.vstack((P, extra))
    color = np.vstack((color, color[boundary] * [0.78, 0.78, 0.78, 1]))
    ids = np.r_[ids, ids[boundary]]
    set_surface(
        b,
        P,
        q[:, [0, 1, 2, 0, 2, 3]].reshape(-1, 3),
        j[ids],
        w[ids],
        color,
        [v[ids] for v in targets(p, r)],
    )


def clothing():
    b = source()
    align(b)
    a = b.a
    g = b.g
    ids, idx = np.unique(a[13].ravel(), return_inverse=True)
    for i in range(12):
        a[i] = a[i][ids]
    a[13] = idx.reshape(-1, 1)
    g["meshes"].pop()
    g["nodes"].pop()
    g["nodes"][5]["children"].remove(63)
    g["meshes"][0]["primitives"].pop(0)
    g["meshes"][0]["primitives"][0]["material"] = 0
    g["materials"] = [g["materials"][1]]
    g["meshes"][0]["name"] = "AlexShortsV2"
    g["nodes"][62]["name"] = "AlexShortsV2"
    for k in ["textures", "images", "samplers"]:
        g.pop(k, None)
    b.images = []
    strip(b, [*range(12), 13, 14])
    tailor(b, False)
    finish_asset(b, out / "shorts.glb")
    for name in ["crew_tee", "academy_shirt", "charcoal", "trousers"]:
        b = GLB(root / f"assets/clothing/male/{name}.glb")
        b.bake()
        if name == "crew_tee":
            align(b)
            tailor(b, True)
        if name == "crew_tee":
            finish_asset(b, out / (name + ".glb"))
        else:
            # Apply the revised shoulder and arm offsets to each garment's rest vertices.
            old = b.world.copy()
            align(b)
            shift = (b.world - old)[:, :3, 3]
            b.a[0] += (shift[b.a[4]] * b.a[5][:, :, None]).sum(axis=1)
            b.a[4][b.a[5] == 0] = 0
            save(b, out / (name + ".glb"))


if __name__ == "__main__":
    body()
    clothing()
