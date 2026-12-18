"""Non-destructive art pass in rest space on the fitted developer preview."""

from glb import GLB, np, save, out
from build import normals
from portrait import correct, planes, portrait

folder = out / "creator-dev"


def bell(x, r):
    return np.exp(-((x / r) ** 2))


def shape(kind, a, f):
    p = a.astype(float) * 1000
    x, y, z = p.T
    u = abs(x)
    if kind == "mat_body_skin":
        original = p.copy()
        front = np.clip((z - 10) / 48, 0, 1)
        jaw = bell(y - 1375, 24) * np.clip((z + 20) / 48, 0, 1)
        x *= 1 - 0.085 * jaw + 0.02 * front * bell(y - 1417, 14)
        y -= front * bell(y - 1350, 16) * bell(x, 24) * 3.2
        z += front * (
            3.4 * bell(x, 7) * bell(y - 1420, 17)
            + 1.8 * bell(y - 1356, 14) * bell(x, 23)
            - 2.6 * bell(u - 34, 16) * bell(y - 1439, 10)
            + 1.6 * bell(u - 34, 21) * bell(y - 1455, 7)
            + 1.6 * bell(u - 44, 14) * bell(y - 1415, 11)
        )
        correct(p, original, portrait(f, len(p)), f)
        # Shallow planes for patella, tibial crest, elbow and knuckles.
        z += (
            np.clip(z / 30, 0, 1)
            * bell(u - 76, 19)
            * (2.7 * bell(y - 474, 20) + 1.2 * bell(y - 364, 76))
        )
        z -= np.clip(-z / 22, 0, 1) * bell(y - 998, 16) * bell(u - 207, 24) * 2.1
        x += (
            np.sign(x)
            * np.clip((u - 232) / 12, 0, 1)
            * (
                1.6 * bell(y - 697, 7)
                + 0.85 * bell(y - 668, 5)
                + 0.65 * bell(y - 649, 4)
            )
        )
        x += (
            np.sign(x)
            * bell(u - 204, 27)
            * (0.9 * bell(y - 953, 28) - 0.8 * bell(y - 774, 9))
        )
        # Reshape the illustrated eye aperture around its iris, lifting outer corners.
    elif kind == "mat_outfit_tshirt":
        flank = np.clip((u - 37) / 58, 0, 1)
        hem = bell(y - 970, 59)
        fold = (
            1.9 * np.sin((y + 0.49 * u) / 10) + 1.35 * np.sin((y - 0.23 * u) / 6)
        ) * hem
        fold += bell(y - 1140, 51) * flank * 1.8 * np.cos((y - 0.72 * u) / 12)
        z += np.clip(z / 55, -1, 1) * np.clip((150 - u) / 27, 0, 1) * (fold + 1.2 * hem)
        x += (
            np.sign(x)
            * np.clip((u - 175) / 30, 0, 1)
            * bell(y - 1168, 28)
            * 1.45
            * np.cos((y + z * 0.4) / 9)
        )
    elif kind == "mat_outfit_shorts":
        z += (
            np.clip(z / 52, -1, 1)
            * bell(y - 738, 58)
            * (1.5 + 1.5 * np.sin((y + 0.54 * u) / 10))
        )
    elif kind == "mat_hair_alex":
        return
    a[:] = p * 0.001


for name in ["male_base_v2", "crew_tee", "shorts", "Alex-motion"]:
    b = GLB(folder / "soft" / (name + ".glb"))
    for mesh in b.g["meshes"]:
        prim = mesh["primitives"][0]
        attr = prim["attributes"]
        kind = b.g["materials"][prim["material"]]["name"]
        a = b.a[attr["POSITION"]]
        f = b.a[prim["indices"]].reshape(-1, 3)
        n = b.a[attr["NORMAL"]]
        if kind == "mat_hair_alex":
            # Taper each connected lock around its own curved centreline.
            from scipy.sparse import coo_matrix
            from scipy.sparse.csgraph import connected_components

            rows = f.ravel()
            graph = coo_matrix(
                (np.ones(len(rows)), (rows, np.roll(f, 1, axis=1).ravel())),
                shape=(len(a), len(a)),
            )
            count, group = connected_components(graph, directed=False)
            v = b.a[attr["TEXCOORD_0"]][:, 1]
            cap = np.bincount(group).argmax()
            for g in range(count):
                ids = np.where(group == g)[0]
                if g == cap or len(ids) < 6:
                    continue
                for t in np.unique(v[ids]):
                    ring = ids[v[ids] == t]
                    if len(ring) > 1:
                        a[ring] += (a[ring].mean(0) - a[ring]) * (
                            0.34 * max(0, (t - 0.55) / 0.45) ** 1.5
                        )
        else:
            shape(kind, a, f)
            if kind in ("mat_outfit_tshirt", "mat_outfit_shorts"):
                # Distance to the turned returns in metres for a stable stitched edge.
                from scipy.spatial import cKDTree

                col = b.a[attr["COLOR_0"]][:, 0]
                edge = col < (0.8 if kind == "mat_outfit_tshirt" else 0.011)
                if kind == "mat_outfit_shorts":
                    edge &= a[:, 1] < 0.68
                assert edge.any()
                uv = b.a[attr["TEXCOORD_0"]]
                uv[:, 0] = cKDTree(a[edge]).query(a)[0]
                uv[:, 1] = 1.0
            if kind == "mat_body_skin":
                uv = b.a[attr["TEXCOORD_0"]]
                s, t = uv.T
                r = np.abs(s - 0.5)
                eye = bell((r - 0.19) ** 2, 0.022) * bell((t - 0.351) ** 2, 0.011)
                t += eye * ((t - 0.35) * 0.23 + (r - 0.19) * 0.123)
                t += 0.009 * bell(t - 0.22, 0.03) * bell(r - 0.105, 0.075)
        updated = normals(a.astype(float), f)
        valid = np.linalg.norm(updated, axis=1) > 0.5
        n[valid] = n[valid] * 0.42 + updated[valid] * 0.58
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-8)
        if kind == "mat_body_skin":
            planes(b, prim, a, n, portrait(f, len(a)))
            mesh.setdefault("extras", {})["portraitRevision"] = "alex-jaw-2.1"
        mesh.setdefault("extras", {})["visualProfile"] = "morphora-anime-v2"
    save(b, folder / (name + ".glb"))
