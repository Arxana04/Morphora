"""Offline pose-space correction and reproducible isolated arm stress probe."""

from glb import GLB, out, save, np, json
from scipy.spatial.transform import Rotation

sources = {
    name: out / folder / (name + ".glb")
    for folder, names in [
        ("creator-dev", ["male_base_v2", "academy_shirt"]),
        ("upper-r1/models", ["crew_tee", "hoodie", "charcoal", "gakuran"]),
    ]
    for name in names
}


class Surface:
    def __init__(self, path):
        b = self.b = GLB(path)
        self.mesh = b.g["meshes"][0]
        self.prim = self.mesh["primitives"][0]
        attr = self.prim["attributes"]
        self.p, self.ids, self.w = (
            b.a[attr[k]] for k in ("POSITION", "JOINTS_0", "WEIGHTS_0")
        )
        self.names = [b.g["nodes"][i]["name"] for i in b.j]
        self.pivots = b.world[b.j, :3, 3]
        self.faces = b.a[self.prim["indices"]].reshape(-1, 3)
        f = self.faces
        self.i, self.j = np.unique(
            np.sort(np.c_[f.ravel(), np.roll(f, -1, axis=1).ravel()]), axis=0
        ).T
        self.targets = {
            k: b.a[t["POSITION"]]
            for k, t in zip(
                self.mesh["extras"]["targetNames"], self.prim["targets"], strict=True
            )
        }

    def skin(self, side, angle, shrug=0, joint="UpperArm", sagittal=False):
        a = self.names.index(side + joint)
        c = self.names.index(side + "Shoulder")
        sign = 1 if side == "Left" else -1
        descendants = {self.b.j[a]}
        for i in self.b.j:
            if i in descendants:
                descendants.update(self.b.g["nodes"][i].get("children", []))
        arm = np.isin(self.b.j, list(descendants))
        mat = np.repeat(np.eye(4)[None], len(arm), axis=0)
        for mask, pivot, rad in [
            (arm, a, angle - shrug),
            (arm | (np.arange(len(arm)) == c), c, shrug),
        ]:
            m = np.eye(4)
            m[:3, :3] = Rotation.from_rotvec(
                [-rad, 0, 0] if sagittal else [0, 0, sign * rad]
            ).as_matrix()
            m[:3, 3] = self.pivots[pivot] - m[:3, :3] @ self.pivots[pivot]
            mat[mask] = m @ mat[mask]
        return (mat[self.ids] * self.w[:, :, None, None]).sum(1)[:, :3]

    def pose(self, side, angle, shrug=0, joint="UpperArm", sagittal=False):
        m = self.skin(side, angle, shrug, joint, sagittal)
        p = self.p.astype(float)
        t = np.clip((angle - shrug - 0.65) / 1.45, 0, 1)
        if joint == "UpperArm":
            p += self.targets.get("armhole" + side, 0) * t * t * (3 - 2 * t)
        elif joint == "LowerArm":
            p += self.targets.get("sleeveFold" + side, 0) * ramp((angle - 0.4) / 1.45)
        return np.einsum("ijk,ik->ij", m[:, :, :3], p) + m[:, :, 3]

    def metrics(self, q):
        def lengths(p):
            return np.linalg.norm(p[self.i] - p[self.j], axis=1)

        d = lengths(self.p)
        r = lengths(q)[d >= 0.001] / d[d >= 0.001]
        return dict(
            compression=round(float(1 - r.min()), 5), stretch=round(float(r.max()), 5)
        )


from scipy.sparse import coo_matrix, diags
from scipy.sparse.linalg import splu
from hashlib import sha256

destination = out / "articulation-r1"
knots = [
    ("abduct", 1.125),
    ("reach", 1.6875),
    ("raise", 2.25),
    ("high", 2.53),
    ("overhead", 2.78),
]


def ramp(x):
    u = np.clip(x, 0, 1)
    return u * u * (3 - 2 * u)


def paint(s, side):
    # Reallocate proximal arm influence from the chest to the clavicle,
    # then make the shaft rigid before the elbow transition.
    x, y, z = s.p.T
    x = x if side == "Left" else -x
    arm, clav = [s.names.index(side + k) for k in ("UpperArm", "Shoulder")]
    amount = (s.w * (s.ids == arm)).sum(1)
    region = (x > 0.065) & (y > 1.062) & (y < 1.344) & (amount > 0)
    shaft = ramp((1.237 - y) / 0.132) * ramp((x - 0.123) / 0.043)
    target = amount + (1 - amount) * shaft * 0.94
    target *= 0.45 + 0.55 * ramp((x - 0.085) / 0.078)
    mix = (
        ramp((y - 1.062) / 0.043) * ramp((1.344 - y) / 0.05) * ramp((x - 0.065) / 0.044)
    )
    for i in np.flatnonzero(region):
        w = dict()
        for k, v in zip(s.ids[i], s.w[i]):
            if v:
                w[k] = float(v)
        original = w.pop(arm)
        if not w:
            continue
        delta = mix[i]
        w[arm] = original + (target[i] - original) * delta
        for k in list(w):
            if k != arm:
                w[k] *= (1 - w[arm]) / (1 - original)
        if clav in w:
            for k in list(w):
                if s.names[k] in ("Chest", "Spine", "UpperChest"):
                    shift = w[k] * delta * ramp((x[i] - 0.096) / 0.07) * 0.8
                    w[k] -= shift
                    w[clav] += shift
        s.ids[i] = 0
        s.w[i] = 0
        for j, (k, v) in enumerate(w.items()):
            s.ids[i, j] = k
            s.w[i, j] = v
    assert np.min(s.w) >= 0 and np.allclose(s.w.sum(1), 1, atol=1e-5)


def repair(s, side, angle, stiffness, shrug=0, joint="UpperArm", sagittal=False):
    # Weld UV duplicates only for the offline solve. Preserve exported indices.
    rest, ids = np.unique(s.p.astype(float), axis=0, return_inverse=True)
    ids = ids.ravel()
    x, y, z = rest.T
    x = x if side == "Left" else -x
    m = s.skin(side, angle, shrug, joint, sagittal)
    posed = s.pose(side, angle, shrug, joint, sagittal)
    count = np.bincount(ids)

    def average(a):
        return np.column_stack([np.bincount(ids, weights=v) / count for v in a.T])

    anchor = average(posed)
    arm = average((s.w * (s.ids == s.names.index(side + joint))).sum(1)[:, None])[:, 0]
    i, j = ids[s.i], ids[s.j]
    long_sleeve = s.mesh["name"].startswith(("Hoodie", "Charcoal", "Gakuran"))
    free = (
        (x > (0.012 if long_sleeve else 0.045))
        & (y > (0.815 if long_sleeve else 0.98))
        & (y < 1.37)
    )
    if joint != "UpperArm":
        center = s.pivots[s.names.index(side + joint)]
        free = (x > 0.142) & (
            abs(y - center[1]) < (0.092 if joint == "LowerArm" else 0.052)
        )
    keep = (free[i] | free[j]) & (i != j)
    i, j = i[keep], j[keep]
    edges = rest[i] - rest[j]
    length = np.linalg.norm(edges, axis=1)
    # Spatially varying rigid frames supply an oriented target even at collapse.
    rotation = Rotation.from_rotvec(
        np.c_[
            np.zeros((len(i), 2)),
            (0.5 * angle if side == "Left" else -0.5 * angle) * (arm[i] + arm[j]),
        ]
    )
    if sagittal:
        rotation = Rotation.from_rotvec(
            np.c_[-0.5 * angle * (arm[i] + arm[j]), np.zeros((len(i), 2))]
        )
    goal = rotation.apply(edges)
    row = np.arange(len(i))
    D = coo_matrix(
        (np.r_[np.ones(len(i)), -np.ones(len(i))], (np.r_[row, row], np.r_[i, j])),
        shape=(len(i), len(rest)),
    ).tocsc()
    W = D.T @ diags(np.clip(0.016 / np.maximum(length, 0.001), 0.5, 12) ** 2)
    pin = np.where(free, 0.009 + 0.3 * ramp((1.07 - y) / 0.09), 1e7)
    solve = splu((W @ D + diags(pin)).tocsc()).solve
    q = solve(W @ goal + pin[:, None] * anchor)
    for _ in range(32):
        e = D @ q
        unit = e / np.maximum(np.linalg.norm(e, axis=1)[:, None], 1e-10)
        desired = (1 - stiffness) * unit * length[:, None] + stiffness * goal
        q = solve(W @ desired + pin[:, None] * anchor)
    # Limit strain on outliers without changing edge rest lengths.
    # Alternating projection with a dual residual propagates seam tension
    # through neighboring rings instead of pushing a single offending vertex.
    dual = np.zeros_like(edges)
    reference = q.copy()
    neutral = np.where(free, 0.005, 1e8)
    project = splu((W @ D + diags(neutral)).tocsc()).solve
    for _ in range(65):
        e = D @ q + dual
        ratio = np.linalg.norm(e, axis=1) / np.maximum(length, 1e-9)
        bounded = e * (np.clip(ratio, 0.78, 1.36) / np.maximum(ratio, 1e-9))[:, None]
        q = project(W @ (bounded - dual) + neutral[:, None] * reference)
        dual += D @ q - bounded
    delta = q[ids] - posed
    delta[~free[ids]] = 0
    return (np.linalg.pinv(m[:, :, :3], rcond=0.01) @ delta[:, :, None])[
        :, :, 0
    ].astype("f")


def add(s, key, data):
    s.mesh["extras"]["targetNames"].append(key)
    s.mesh["weights"].append(0.0)
    s.prim["targets"].append({"POSITION": len(s.b.a)})
    s.b.a.append(data)
    s.b.g["accessors"].append(dict(type="VEC3", componentType=5126))
    s.targets[key] = data


def generate(name, path):
    s = Surface(path)
    before = [s.metrics(s.pose(side, 2.25)) for side in ["Left", "Right"]]
    for side in ["Left", "Right"]:
        paint(s, side)
        for key, angle in knots:
            stiffness = {"hoodie": 0.08, "gakuran": 0.14, "charcoal": 0.12}.get(
                name, 0.06
            )
            add(s, key + side, repair(s, side, angle, stiffness))
            shrug = 0.53 * ramp((angle - 0.45) / 2.45)
            add(
                s,
                "girdle" + key.title() + side,
                repair(s, side, angle, stiffness, shrug),
            )
        add(s, "girdlePeak" + side, repair(s, side, 3.0, stiffness, 0.53))
        add(s, "forward" + side, repair(s, side, 1.57, stiffness, sagittal=True))
        if name not in ("crew_tee", "academy_shirt"):
            add(
                s,
                "elbow" + side,
                repair(s, side, 2.25, stiffness, joint="LowerArm", sagittal=True),
            )
        if name == "male_base_v2":
            add(
                s,
                "wrist" + side,
                repair(s, side, 1.05, stiffness, joint="Hand", sagittal=True),
            )
            add(
                s,
                "extend" + side,
                repair(s, side, -1.05, stiffness, joint="Hand", sagittal=True),
            )
    file = destination / (name + ".glb")
    # Legacy academy color highlights exceed the glTF vertex color range.
    if name == "academy_shirt":
        colors = s.b.a[s.prim["attributes"]["COLOR_0"]]
        np.clip(colors, 0, 1, out=colors)
    for node in s.b.g["nodes"]:
        if node.get("mesh") != 0:
            continue
        meta = node.setdefault("extras", {})
        if name == "male_base_v2":
            meta["anatomicalSurface"] = True
        else:
            gap, bound = {
                "crew_tee": (0.0015, 0.006),
                "hoodie": (0.0035, 0.009),
                "charcoal": (0.0025, 0.007),
                "gakuran": (0.003, 0.006),
                "academy_shirt": (0.002, 0.006),
            }[name]
            meta["garmentDeformation"] = dict(layer=1, clearance=gap, maxOffset=bound)
    save(s.b, file)
    s = Surface(file)
    after = []
    for side in ["Left", "Right"]:
        m = s.skin(side, 2.25)
        q = (
            s.pose(side, 2.25)
            + (m[:, :, :3] @ s.targets["raise" + side][:, :, None])[:, :, 0]
        )
        after.append(s.metrics(q))
    print(name, before, after, flush=True)
    return dict(
        source=sha256(path.read_bytes()).hexdigest(),
        sha256=sha256(file.read_bytes()).hexdigest(),
        before=before,
        after=after,
    )


def motion():
    # Keep every existing sampler and track. The editor imports animations only.
    source = out / "creator-dev/Alex-motion.glb"
    b = GLB(source)
    lookup = {n.get("name"): i for i, n in enumerate(b.g["nodes"])}

    def stream(x, kind):
        b.g["accessors"].append(
            dict(
                type=kind,
                componentType=5126,
                min=x.min(0).tolist(),
                max=x.max(0).tolist(),
            )
        )
        b.a.append(x)
        return len(b.a) - 1

    def clip(name, tracks):
        anim = dict(name=name, channels=[], samplers=[])
        time = stream(
            np.linspace(0, 5, len(next(iter(tracks.values()))))[:, None], "SCALAR"
        )
        for key, rot in tracks.items():
            anim["channels"].append(
                dict(
                    sampler=len(anim["samplers"]),
                    target=dict(node=lookup[key], path="rotation"),
                )
            )
            anim["samplers"].append(
                dict(
                    input=time,
                    output=stream(rot.as_quat(), "VEC4"),
                    interpolation="LINEAR",
                )
            )
        b.g["animations"].append(anim)

    def single(axis, angles):
        return Rotation.from_euler(axis, angles[:, None])

    sweep = {}
    lift = {}
    # Shoulder elevation and elbow lead follow the sixteen supplied poses.
    height = np.array(
        [
            0,
            0.38,
            0.56,
            0.82,
            1.05,
            1.30,
            1.57,
            1.82,
            1.97,
            1.83,
            1.07,
            0.9,
            0.7,
            0.28,
            0.06,
            0,
        ]
    )
    bend = np.array(
        [
            0,
            0.94,
            1.2,
            1.46,
            1.67,
            1.75,
            1.54,
            1.32,
            1.17,
            1.37,
            1.75,
            1.6,
            1.48,
            0.55,
            0.13,
            0,
        ]
    )
    pitch = np.array(
        [
            0,
            0.2,
            0.28,
            0.24,
            0.22,
            0.32,
            0.36,
            0.25,
            0.09,
            0.13,
            0.16,
            0.19,
            0.25,
            0.15,
            0.05,
            0,
        ]
    )
    lift["Head"] = single("x", pitch)
    lift["UpperChest"] = single("x", pitch * 0.4)
    for side, sign in [("Left", 1), ("Right", -1)]:
        total = np.r_[np.linspace(0, 3, 13), np.linspace(3, 0, 13)[1:]]
        clav = 0.53 * ramp((total - 0.45) / 2.45)
        sweep[side + "Shoulder"] = single("z", sign * clav)
        sweep[side + "UpperArm"] = single("z", sign * (total - clav))
        lift[side + "Shoulder"] = single("z", sign * height * 0.18)
        # Wrist goals in the chest frame (metres). Solve with an outward elbow
        # pole and preserve the lengths of the exported bind segments.
        goals = np.array(
            [
                [0, 0, 0],
                [0.173, 0.96, 0.117],
                [0.165, 1.05, 0.14],
                [0.16, 1.15, 0.161],
                [0.177, 1.248, 0.157],
                [0.185, 1.35, 0.162],
                [0.192, 1.438, 0.16],
                [0.185, 1.548, 0.122],
                [0.165, 1.628, 0.075],
                [0.16, 1.585, 0.12],
                [0.145, 1.32, 0.2],
                [0.136, 1.215, 0.215],
                [0.124, 1.125, 0.222],
                [0.229, 0.941, 0.189],
                [0.248, 0.803, 0.083],
                [0, 0, 0],
            ]
        )

        def pivot(key):
            return b.world[lookup[side + key], :3, 3] / b.world[0, 0, 0]

        clavicle, shoulder, elbow, wrist = map(
            pivot, ["Shoulder", "UpperArm", "LowerArm", "Hand"]
        )
        u, v = elbow - shoulder, wrist - elbow
        norm = np.linalg.norm
        a, c = norm(u), norm(v)
        upper, lower, hands = [], [], []
        for k, goal in enumerate(goals):
            clav = lift[side + "Shoulder"][k]
            if k == 0 or k == 15:
                upper.append(Rotation.identity())
                lower.append(Rotation.identity())
                hands.append(Rotation.identity())
                continue
            goal = goal * [sign, 1, 1]
            base = clavicle + clav.apply(shoulder - clavicle)
            axis = goal - base
            d = norm(axis)
            axis /= d
            # Limit elbow flexion to 148 degrees while retaining expressive reach.
            d = np.clip(
                d,
                np.sqrt(a * a + c * c + 2 * a * c * np.cos(np.deg2rad(148))),
                a + c - 0.0001,
            )
            along = (a * a + d * d - c * c) / (2 * d)
            pole = np.array([sign, -0.32, -0.1])
            pole -= axis * (pole @ axis)
            first = axis * along + pole / norm(pole) * np.sqrt(
                max(0, a * a - along * along)
            )
            second = d * axis - first

            def aim(start, end):
                return Rotation.align_vectors(end / norm(end), start / norm(start))[0]

            hum = aim(u, first)
            fore = aim(first, second) * hum
            upper.append(clav.inv() * hum)
            lower.append(hum.inv() * fore)
            hand = fore.inv() * aim(second, np.array([-sign, -0.25, 0.05])) * fore
            hands.append(
                hand ** min(0.85, 0.88 / max(hand.magnitude(), 0.001))
                if k < 13
                else Rotation.identity()
            )
        for key, values in [("UpperArm", upper), ("LowerArm", lower), ("Hand", hands)]:
            lift[side + key] = Rotation.concatenate(values)
        for digit in ("Index", "Middle", "Ring", "Little", "Thumb"):
            for j in range(3):
                key = side[0] + digit + str(j)
                if key in lookup:
                    lift[key] = single(
                        "z",
                        -sign
                        * np.minimum(1, bend)
                        * (0.3 if digit == "Thumb" else 0.74),
                    )
    clip("Arm_Raise", sweep)
    clip("Pullover", lift)
    file = destination / "Alex-motion.glb"
    save(b, file)
    return dict(
        source=sha256(source.read_bytes()).hexdigest(),
        sha256=sha256(file.read_bytes()).hexdigest(),
        body=sha256((destination / "male_base_v2.glb").read_bytes()).hexdigest(),
    )


def restore_caps(records):
    """Derive smooth shared cap expansion from the posed body landmark cloud."""
    body = Surface(destination / "male_base_v2.glb")
    for side in ["Left", "Right"]:
        a, b = (
            body.pivots[body.names.index(side + k)] for k in ("UpperArm", "LowerArm")
        )
        length = np.linalg.norm(b - a)
        center = 0.9 * a + 0.1 * b
        patch = np.linalg.norm(body.p - center, axis=1) < 0.32 * length

        def volume(p):
            return np.sqrt(np.linalg.det(np.cov(p[patch].T)))

        for key, angle, shrug, sag in [
            ("girdlePeak", 3.0, 0.53, False),
            ("girdleOverhead", 2.78, 0.53 * ramp((2.78 - 0.45) / 2.45), False),
            ("girdleHigh", 2.53, 0.53 * ramp((2.53 - 0.45) / 2.45), False),
            ("forward", 1.57, 0, True),
        ]:

            def target(surface):
                matrix = surface.skin(side, angle, shrug, sagittal=sag)[:, :, :3]
                q = surface.pose(side, angle, shrug, sagittal=sag)
                return matrix, q + (matrix @ surface.targets[key + side][:, :, None])[
                    :, :, 0
                ]

            _, posed = target(body)
            origin = posed[patch].mean(0)
            gain = np.clip(
                (0.92 * volume(body.p) / volume(posed)) ** (1 / 3) - 1, 0, 0.18
            )
            for name in sources:
                file = destination / (name + ".glb")
                s = Surface(file)
                m, q = target(s)
                influence = ramp(
                    (0.62 * length - np.linalg.norm(s.p - center, axis=1))
                    / (0.31 * length)
                )
                d = gain * influence[:, None] * (q - origin)
                s.targets[key + side] += (
                    np.linalg.pinv(m, rcond=0.01) @ d[:, :, None]
                )[:, :, 0]
                save(s.b, file)
                records[name]["sha256"] = sha256(file.read_bytes()).hexdigest()


def support_twist(records):
    # Small radial compensation for the directional LBS loss in non-lateral
    # swings. Fade before the chest centre and the first biceps shaft loop.
    for name in sources:
        file = destination / (name + ".glb")
        s = Surface(file)
        for side in ("Left", "Right"):
            a, b = (s.pivots[s.names.index(side + k)] for k in ("UpperArm", "LowerArm"))
            center = 0.9 * a + 0.1 * b
            radius = np.linalg.norm(s.p - center, axis=1) / np.linalg.norm(b - a)
            delta = (s.p - center) * (0.032 * ramp((0.59 - radius) / 0.28))[:, None]
            add(s, "swingSupport" + side, delta.astype("f"))
        save(s.b, file)
        records[name]["sha256"] = sha256(file.read_bytes()).hexdigest()


if __name__ == "__main__":
    destination.mkdir(exist_ok=True)
    records = {name: generate(name, path) for name, path in sources.items()}
    restore_caps(records)
    support_twist(records)
    records["motion"] = motion()
    (destination / "stress.json").write_text(json.dumps(records, indent=2))
