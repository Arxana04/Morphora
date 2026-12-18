"""Build an isolated upper wardrobe revision from the exact Alex preview meshes."""

import hashlib
from scipy.spatial import cKDTree, ConvexHull
from scipy.sparse import coo_matrix
from build import normals
from glb import GLB, np, out, save, json
from academy_layers import AlexAnatomyField

anat = AlexAnatomyField()

base = out / "creator-dev"
folder = out / "upper-r1"
models = folder / "models"
models.mkdir(parents=True, exist_ok=True)


def digest(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()


def mesh(b):
    return b.g["meshes"][0]


def prim(b):
    return mesh(b)["primitives"][0]


def faces(b):
    return b.a[prim(b)["indices"]].reshape(-1, 3).astype(int)


def smooth(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def bell(t):
    return np.exp(-t * t)


def rounded(x):
    return np.round(x, 2).tolist()


def write(file, data):
    file.write_text(json.dumps(data, indent=2) + "\n")


def weights(b):
    w = np.zeros((len(b.a[0]), 62))
    np.add.at(w, (np.arange(len(w))[:, None], b.a[4]), b.a[5])
    return w


def delta(b, k):
    return b.a[prim(b)["targets"][k]["POSITION"]]


body = GLB(base / "male_base_v2.glb")
pants = GLB(base / "trousers.glb")
shorts = GLB(base / "shorts.glb")
start = mesh(body)["extras"]["cageOffset"]
regions = json.loads((out / "regions.json").read_text())
offset = min(map(min, regions.values()))
points = body.a[0].astype(float) * 1000
assert max(map(max, regions.values())) - offset + start == len(points) - 1
reg = {k: np.array(ids) - offset + start for k, ids in regions.items()}


def region(k):
    return points[reg[k]]


def joint(i):
    return body.world[i, :3, 3] * 1000


shoulder = region("shoulder")
arm = region("arm")
torso = region("torso")
hip = region("hip")
assert abs(region("neck")[:, 0]).max() < 65 and arm[:, 1].min() > 700
waist = min((r for r in torso if abs(r[2]) < 10 and r[0] > 85), key=lambda r: r[0])[1]
top = hip[:, 1].max()
bottom = hip[:, 1].min()
mid = (top + bottom) / 2
band = float(pants.a[0][:, 1].max() * 1000)
chest = torso[np.argmax(torso[:, 1]), 1] - 55
armY = arm[:, 1].max() + 16
acromion = shoulder[
    (abs(shoulder[:, 0] - joint(17)[0]) < 16) & (abs(shoulder[:, 2]) < 30)
]
peak = acromion[acromion[:, 1].argmax()]
neck = region("neck")[:, 1].min()
landmarks = dict(
    neckBase=neck,
    clavicle=joint(16),
    shoulderJoint=joint(17),
    acromion=peak,
    deltoid=shoulder[shoulder[:, 0].argmax()],
    upperArmAxis=[joint(17), joint(18)],
    armpit=shoulder[:, 1].min(),
    chest=chest,
    upperBack=shoulder[shoulder[:, 2].argmin()],
    ribcage=(waist + chest) / 2,
    naturalWaist=waist,
    trouserWaistband=band,
    shortsWaistband=shorts.a[0][:, 1].max() * 1000,
    upperHip=top,
    midHip=mid,
    lowerHip=bottom,
    pelvis=joint(1),
    upperThigh=region("leg")[:, 1].max(),
)
write(folder / "landmarks.json", {k: rounded(v) for k, v in landmarks.items()})
# Reference-driven cuts. Distances in mm on the assembled preview skeleton.
# material, length, construction, hem, cap top, side ease, drape easing
cuts = {
    "crew_tee": ("cotton jersey", "upper-hip", "untucked", top - 26, 5, 6, 0.0),
    "charcoal": ("flannel", "lower-hip", "open-front", bottom + 14, 7, 8, 2.1),
    "gakuran": ("uniform suiting", "lower-hip", "open-front", bottom - 3, 8, 9, 1.25),
    "hoodie": ("fleece", "mid-hip", "untucked", mid - 19, 9, 10, 3.8),
}
# Use the current skin including the illustrated deltoid, never the archived head indices.
skin = points[start:]
bi = faces(body)
bi = bi[bi.min(1) >= start] - start
u, v = bi.ravel(), np.roll(bi, 1, axis=1).ravel()
n = body.a[1][start:]
samples = np.vstack([skin, skin[bi].mean(1), (skin[u] + skin[v]) / 2])
directions = np.vstack([n, n[bi].mean(1), (n[u] + n[v]) / 2])
directions /= np.maximum(1e-8, np.linalg.norm(directions, axis=1)[:, None])
tree = cKDTree(samples)
bodyTree = cKDTree(skin)
bw = weights(body)[start:]


def section(p, f, h):
    t = p[f]
    t = t[(t[:, :, 1].min(1) <= h) & (t[:, :, 1].max(1) > h)]
    a = t.reshape(-1, 3)
    b = np.roll(t, 1, axis=1).reshape(-1, 3)
    good = (a[:, 1] <= h) != (b[:, 1] <= h)
    a, b = a[good], b[good]
    return a + (b - a) * ((h - a[:, 1]) / (b[:, 1] - a[:, 1]))[:, None]


def envelope(q, mask):
    x, y, z = q.T
    u = abs(x)
    cap = mask & (u > joint(16)[0] + 55) & (y > joint(17)[1] - 61) & (y < neck + 10)
    part = q[cap & (x > 0)]
    span = abs(q[cap, 0]).max()
    crown = y[mask & (abs(u - peak[0]) < 17) & (abs(z) < 35)].max(initial=0)
    return dict(
        shoulderWidth=2 * span,
        crown=crown,
        capHullMl=ConvexHull(part).volume / 1000 if len(part) > 4 else 0,
    )


def measure(b, p, bodyMesh=False):
    f = faces(b)
    x, y, z = p.T
    mask = np.ones(len(p), bool)
    if bodyMesh:
        mask[:start] = False
    if not bodyMesh and b.g["nodes"][62]["name"] == "Hoodie":
        mask &= ~((y > 1240) & (abs(z) > 83))
    m = envelope(p, mask)
    # Interpolate the roof at the same lateral acromion location on every mesh.
    sectionPoints = section(p[:, [1, 0, 2]], f, peak[0])
    m["crown"] = sectionPoints[abs(sectionPoints[:, 2]) < 38, 0].max(initial=0)
    for key, h in [
        ("chest", chest),
        ("waist", waist),
        ("upperArm", armY),
        ("side", joint(17)[1] - 34),
    ]:
        q = section(p, f, h)
        if key == "upperArm":
            value = q[q[:, 0] > 145, 2].max(initial=0)
        elif key == "side":
            value = q[:, 0].max()
        else:
            value = q[(abs(q[:, 0]) > 48) & (abs(q[:, 0]) < 83), 2].max(initial=0)
        m[key] = value
    hem = y[(abs(x) < 132) & mask].min()
    m.update(
        hem=hem,
        length=neck - hem,
        belowWaist=waist - hem,
        belowBand=band - hem,
        belowMidHip=mid - hem,
        triangles=len(f),
        drawCalls=len(mesh(b)["primitives"]),
    )
    return {k: round(float(v), 2) for k, v in m.items()}


anatomy = measure(body, points, True)


def metrics(b, p):
    d = measure(b, p)
    for key in ["crown", "side", "upperArm", "waist", "chest"]:
        d[key + "Ease"] = round(d[key] - anatomy[key], 2)
    return d


def project(p, gap):
    d, i = tree.query(p)
    n = directions[i]
    depth = ((p - samples[i]) * n).sum(1)
    return n * np.where(d < 28, np.clip(gap - depth, 0, 6), 0)[:, None]


def fit_waistband():
    # Match the fitted shorts' lateral grading through the rise, keeping the
    # original trouser cut, front pleats, leg volume and neutral mesh intact.
    q = pants.a[0] * 1000
    d, idx = cKDTree(shorts.a[0] * 1000).query(q, k=8)
    w = (d + 4) ** -2
    w /= w.sum(1)[:, None]
    blend = smooth((q[:, 1] - 690) / 110)
    for k in range(6):
        assert (
            mesh(pants)["extras"]["targetNames"][k]
            == mesh(shorts)["extras"]["targetNames"][k]
        )
        dx = delta(pants, k)[:, 0]
        dx += blend * ((delta(shorts, k)[idx, 0] * w).sum(1) - dx)
    mesh(pants)["extras"]["upperFit"] = dict(
        revision="upper-r1",
        approval="review_required",
        sourceHash=digest(base / "trousers.glb"),
    )
    save(pants, models / "trousers.glb")


def seat_welts(p, f):
    # The three closed panels in scripts/gakuran.mjs follow the jacket surface.
    # Interpolate depth over the actual fitted front instead of a fixed offset.
    tris = f[f.max(axis=1) < 2319]
    a, b, c = p[tris].transpose(1, 0, 2)
    e = b - a
    g = c - a
    det = e[:, 0] * g[:, 1] - e[:, 1] * g[:, 0]
    det[abs(det) < 1e-7] = np.nan
    for i in range(2319, 2430):
        v = p[i] - a
        u = (v[:, 0] * g[:, 1] - v[:, 1] * g[:, 0]) / det
        t = (e[:, 0] * v[:, 1] - e[:, 1] * v[:, 0]) / det
        hit = (u >= -1e-5) & (t >= -1e-5) & (u + t <= 1.00001)
        z = (a[:, 2] + u * e[:, 2] + t * g[:, 2])[hit]
        if len(z) and z.max() > 0:
            row = (i - 2319) % 37 // 9
            p[i, 2] = z.max() + [2, 4, 4, 2, 0.6][row]


def fit(name, cut):
    material, length, style, target, cap, side, amp = cut
    source = base / (name + ".glb")
    b = GLB(source)
    a = b.a
    f = faces(b)
    orig = a[0].astype(float) * 1000
    initial = orig.copy()
    p = initial.copy()
    w = weights(b)
    armW = w[:, [17, 18, 19, 40, 41, 42]].sum(1)
    x, y, z = initial.T
    u = abs(x)
    armPart = (armW > 0.38) & (u > 100)
    hood = np.zeros(len(p), bool)
    if name == "hoodie":
        # The folded hood is a separate loft after the two sleeves.
        hood[np.unique(f[4408:5304])] = True
    # 1) Fit sleeve radius and acromion slope in the upper arm frame.
    sy = joint(17)[1]
    ax = landmarks["armpit"]
    sleeve_ease = (
        8.5
        if name == "crew_tee"
        else (11.0 if name in ("charcoal", "gakuran") else 13.5)
    )
    extent = (
        smooth((y - armY + 115) / 105) * smooth((u - joint(16)[0] - 12) / 78) * (~hood)
    )
    # Project upper-arm sleeve vertices onto UpperArm axis (Shoulder 17 -> Elbow 18).
    for sign in (1.0, -1.0):
        ms = (np.sign(x) == sign) & armPart & (~hood) & (y > sy - 240)
        if ms.any():
            p17, u_ax, e_fwd, e_lat = anat.arm_frame(sign)
            pts_s = p[ms]
            rel = pts_s - p17[None, :]
            s_ax = rel @ u_ax
            perp = rel - s_ax[:, None] * u_ax[None, :]
            r_cur = np.linalg.norm(perp, axis=1)
            phi = np.arctan2(perp @ e_lat, perp @ e_fwd)
            # Target sleeve radius from actual arm skin + fabric ease (keeps forearm wrist cuffs intact)
            s_clamped = np.clip(s_ax, -10.0, 175.0)
            r_skin = anat.arm_r(s_clamped, phi)
            r_max_t = r_skin + sleeve_ease + 5.0 * smooth((45.0 - s_ax) / 50.0)
            # Upper arm/shoulder bloat reduction weight fades out smoothly toward elbow/forearm
            w_upper = smooth((pts_s[:, 1] - (sy - 190)) / 95.0) * smooth(
                (u[ms] - 120) / 55.0
            )
            over = np.clip(r_cur - r_max_t, 0.0, 45.0)
            pull = w_upper * over * 0.78
            p[ms] = pts_s - (perp / np.maximum(1e-6, r_cur[:, None])) * pull[:, None]
    # Cap shoulder-pad lift cleanly to acromion slope + cap ease
    roof = np.interp(
        u,
        [50, 95, 135, peak[0], 200, 226],
        [neck - 4, neck - 12, neck - 22, peak[1] + 2, 1254, 1212],
    )
    p[:, 1] -= extent * np.clip(p[:, 1] - roof - cap, 0, 28) * 0.86
    # Pull extreme shoulder-pad X width inward toward acromion/deltoid contour
    radial = np.interp(
        y, [1090, 1140, 1180, 1240, peak[1]], [228, 224, 223, 204, peak[0] + 3]
    )
    excess = np.clip(np.abs(p[:, 0]) - radial - side, 0, 42)
    p[:, 0] -= np.sign(p[:, 0]) * extent * 0.85 * excess
    core = (~armPart) & (~hood)
    # 2) Extend hem locally to target anatomical landmark
    hem = initial[(u < 132), 1].min()
    lower = core * smooth((chest - y) / (chest - hem - 35))
    if name == "hoodie":
        lower = core * smooth((chest - y) / (chest - waist))
    if name == "gakuran":
        lower = core * smooth((band - 49 - y) / 157)
    p[:, 1] += (target - hem) * lower
    h = p[:, 1]
    # 3) Bridge chest and hip sections to keep a relaxed waist.
    th = np.arctan2(p[:, 0], p[:, 2])
    r_body = anat.torso_r(h, th)
    r_pants = anat.pants_r(np.minimum(h, band), th)
    chest_e = (
        6.5
        if name == "crew_tee"
        else (11.0 if name == "charcoal" else (13.0 if name == "gakuran" else 16.0))
    )
    hip_e = (
        5.2
        if name == "crew_tee"
        else (9.5 if name in ("charcoal", "gakuran") else 12.0)
    )
    r_ch = anat.torso_r(np.full_like(th, chest), th) + chest_e
    r_hp = np.maximum(
        anat.torso_r(np.full_like(th, target), th) + hip_e, r_pants + hip_e
    )
    t_line = smooth((h - target) / (chest - target))
    r_straight = (1.0 - t_line) * r_hp + t_line * r_ch
    r_target = np.maximum(
        r_body + chest_e * 0.85,
        np.maximum(r_straight, np.where(h <= band + 8, r_pants + hip_e * 0.95, 0.0)),
    )
    r_now = np.hypot(p[:, 0], p[:, 2])
    tor_blend = core * smooth((neck - 45 - h) / 100) * smooth((r_now - 38) / 30)
    # Blend chest/waist/hip radially toward r_target; protect open-front vertical coat seams from bowing
    open_mask = np.ones(len(p), float)
    if name in ("charcoal", "gakuran"):
        open_mask = smooth((u - 45) / 45) * 1.0 + 0.35 * (1.0 - smooth((u - 45) / 45))
    k_rad = 0.92 if name == "crew_tee" else 0.85
    r_new = r_now + tor_blend * open_mask * k_rad * (r_target - r_now)
    sc_xz = r_new / np.maximum(1.0, r_now)
    p[:, 0] *= sc_xz
    p[:, 2] *= sc_xz
    p[:, 2] += core * smooth((z - 10) / 69) * bell((h - 922) / 96) * 3.5
    if name in ("charcoal", "gakuran"):
        neckband = smooth((y - 1275) / 39) * smooth((112 - u) / 42)
        p[:, 0] += np.sign(x) * neckband * smooth(u / 42) * 8
        p[:, 1] += neckband * 2
        p[:, 2] += np.clip(z / 32, -1, 1) * neckband * 5
        elbow = armPart * bell((y - joint(18)[1]) / 78)
        p[:, 2] -= elbow * np.maximum(z - 28, 0) * 0.30
        p[:, 1] -= smooth((y - 1310) / 34) * 12
        p[:, 2] += armPart * bell((y - 1028) / 32) * smooth(z / 32) * 2
        p[:, 2] -= armPart * bell((y - 1144) / 70) * smooth(-z / 23) * 2
    if name == "gakuran":
        p[:, 0] += np.sign(x) * core * smooth((mid + 5 - h) / 72) * 6
        p[:, 2] += np.tanh(z / 32) * core * smooth((mid + 5 - h) / 72) * 7
        p[:, 2] -= armPart * bell((y - 1160) / 34) * smooth(-z / 22) * 3
    if name == "academy_shirt":
        # Support the vest side seam on jump and give the sleeve opening room to rotate.
        p[:, 0] += np.sign(x) * bell((u - 122) / 34) * bell((y - 1075) / 55) * 7
        cuff = smooth((abs(p[:, 0]) - 196) / 31) * bell((y - 1148) / 61)
        p[:, 0] += np.sign(x) * cuff * 6
        p[:, 2] += np.tanh(z / 16) * cuff * 3
        # Front collar return sits above the clavicle rather than inside the chest.
        facing = np.arange(len(p))
        inner = (facing >= 12170) & (facing < 12298)
        p[inner, 1] = np.maximum(p[inner, 1], 1322 - 4 * (facing[inner] >= 12234))
        p[inner, 2] += np.tanh(z[inner] / 14) * 5
        p[:, 0] += (
            np.sign(x)
            * smooth((y - 1275) / 39)
            * smooth((112 - u) / 42)
            * smooth(u / 42)
            * 8
        )
        p[:, 2] += (
            np.tanh(z / 28) * smooth((y - 1275) / 39) * smooth((112 - u) / 42) * 5
        )
    # Clearance for flexion at the arm socket, belt and leading thigh.
    if name in ("crew_tee", "academy_shirt"):
        p[:, 2] += np.tanh(z / 18) * bell((u - 137) / 28) * bell((y - 1203) / 44) * 8
    if name in ("hoodie", "charcoal"):
        cap_side = bell((u - 206) / 28) * bell((y - 1245) / 34)
        p[:, 0] += np.sign(x) * cap_side * 4
        p[:, 1] += cap_side * (8 if name == "charcoal" else 3)
    lower_ease = core * smooth((1000 - h) / 94)
    if name == "gakuran":
        p[:, 2] -= core * smooth((-z - 40) / 52) * smooth((850 - h) / 70) * 11
    p[:, 0] += lower_ease * np.tanh(x / 52) * 5
    p[:, 2] += lower_ease * np.tanh(z / 40) * (5 + smooth(z / 70) * 5)
    drape = core * bell((h - 975) / 73) * smooth(z / 70)
    p[:, 2] += drape * np.sin((h - 0.28 * x) / 17) * (amp or 1.7)
    patterned = p.copy()
    # Keep the gap local. Use edge and centroid samples across coarse triangles.
    row, col = f.ravel(), np.roll(f, 1, axis=1).ravel()
    i, j = cKDTree(initial).query_pairs(1.3, output_type="ndarray").T
    row, col = np.r_[row, i, j], np.r_[col, j, i]
    adj = coo_matrix(
        (1 / np.bincount(row, minlength=len(p)).clip(1)[row], (row, col)),
        shape=(len(p),) * 2,
    ).tocsr()
    gap = np.where(armPart, 5.2, 4.2)
    gap = np.where((u > 110) & (u < 173) & (y > ax - 42) & (y < ax + 57), 3.0, gap)
    gap = np.where(y > sy, cap + 0.5, gap) + 2.5 * bell((u - 162) / 40) * bell(
        (y - 1240) / 56
    )
    total = np.zeros_like(p)
    blend = np.zeros_like(p)
    for _ in range(6):
        d = project(p, gap)
        for ix in (f, f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]):
            c = project(p[ix].mean(1), 2.2)
            for k in ix.T:
                np.add.at(d, k, c / 6)
        d[hood] *= 0.12
        raw = d * 0.72
        for k in range(3):
            d = 0.57 * d + 0.43 * (adj @ d)
        drift = p - patterned + d * 0.72
        drift = 0.87 * drift + 0.13 * (adj @ drift)
        limit = np.where(armPart, 19.0, 16.0)
        drift *= np.minimum(1, limit / np.maximum(0.01, np.linalg.norm(drift, axis=1)))[
            :, None
        ]
        total += raw
        blend += patterned + drift - p - raw
        p = patterned + drift
    preLayer = p.copy()
    pPts = pants.a[0] * 1000
    pTree = cKDTree(pPts)
    pOut = np.c_[pPts[:, 0], np.zeros(len(pPts)), pPts[:, 2]]
    pOut /= np.maximum(1e-6, np.linalg.norm(pOut, axis=1)[:, None])
    for _ in range(3):
        dp, pi = pTree.query(p)
        npd = pOut[pi]
        dep = ((p - pPts[pi]) * npd).sum(1)
        p += (
            npd
            * (
                np.where(
                    (core) & (p[:, 1] <= band + 16) & (dp < 26),
                    np.clip(5.2 - dep, 0, 6),
                    0,
                )
            )[:, None]
        )
    preTrim = p.copy()
    if name == "gakuran":
        seat_welts(p, f)
    if name == "academy_shirt":
        # Pair the 12 reversed cuff-return rings with their outer sleeve rings.
        # Keep the inside clearance and recover thickness lost during compression.
        n = normals(p / 1000, f)
        for first, outer in [(10874, 1634), (11306, 2282)]:
            inside = np.arange(first, first + 432)
            outside = outer - 36 * ((inside - first) // 36) + (inside - first) % 36
            thickness = ((p[outside] - p[inside]) * n[outside]).sum(1)
            p[outside] += n[outside] * np.maximum(0, 1.8 - thickness)[:, None]
    # Inverse-distance interpolation of measured skin displacement fields.
    d, ids = bodyTree.query(p, k=8)
    influence = (d + 4) ** -2
    influence /= influence.sum(1)[:, None]

    def transfer(values):
        return (values[ids] * influence[:, :, None]).sum(1)

    factor = smooth((y - armY + 76) / 85) * smooth((u - 67) / 65) * (~hood)
    if name == "crew_tee":
        factor *= 0.18
    if name in ("charcoal", "academy_shirt"):
        factor = np.maximum(factor, armPart * smooth((y - 1010) / 84))
    w += factor[:, None] * (transfer(bw) - w)
    # Keep hem free of chest influence, let the leading thigh carry its front quarter.
    leg = smooth((waist - 33 - h) / 215) * (0.20 + 0.54 * smooth((z + 32) / 109)) * core
    leg += 0.045 * bell((h - 906) / 59) * smooth((z - 10) / 70) * core
    if name in ("charcoal", "gakuran"):
        bend = armPart & (y < 1075) & (y > 856)
        a1 = np.where(x[bend] > 0, 17, 40)
        flex = smooth((1090 - y[bend]) / 180)
        w[bend] = 0
        w[bend, a1] = 1 - flex
        w[bend, a1 + 1] = flex
    low = core & (h < waist - 24)
    w[low] = 0
    w[low, 1] = 1 - leg[low]
    w[low, 12] = leg[low] * smooth((x[low] + 49) / 98)
    w[low, 35] = leg[low] - w[low, 12]
    top4 = w.argsort(1)[:, -4:][:, ::-1]
    w = np.take_along_axis(w, top4, axis=1)
    a[4] = np.where(w > 0, top4, 0)
    a[5] = w / w.sum(1)[:, None]
    # Preserve clearance over the wider of the underlying body and waistband morphs.
    dist, pid = cKDTree(pants.a[0] * 1000).query(p, k=8)
    layerWeight = (dist + 5) ** -2
    layerWeight /= layerWeight.sum(1)[:, None]
    layer = core * smooth((band + 70 - h) / 75)
    outward = p.copy()
    outward[:, 1] = 0
    outward /= np.maximum(1, np.linalg.norm(outward, axis=1))[:, None]
    for k in range(6):
        targetDelta = transfer(delta(body, k)[start:])
        if k in (0, 4, 5):
            trouser = (delta(pants, k)[pid] * layerWeight[:, :, None]).sum(1)
            extra = np.maximum(0, ((trouser - targetDelta) * outward).sum(1))
            # Keep width tied to torso morphs. Trouser flare is only needed in depth.
            targetDelta[:, 2] += outward[:, 2] * layer * (extra + 0.001)
            if name == "crew_tee" and k == 0:
                targetDelta[:, 2] += (
                    core * bell((h - 883) / 56) * smooth(z / 76) * 0.009
                )
            if name in ("charcoal", "gakuran"):
                targetDelta[:, 0] += (
                    np.sign(x) * armPart * smooth((980 - y) / 114) * 0.008
                )
        targetDelta[hood] *= 0.45
        delta(b, k)[:] = targetDelta

    def corrective(key, vec):
        mesh(b)["extras"]["targetNames"].append(key)
        mesh(b)["weights"].append(0)
        prim(b)["targets"].append({"POSITION": len(a)})
        b.g["accessors"].append(dict(componentType=5126, type="VEC3"))
        a.append(vec / 1000)

    for sign, sideName in [(1, "Left"), (-1, "Right")]:
        onSide = smooth((sign * x + 29) / 58)
        if name in ("hoodie", "gakuran", "charcoal"):
            fold = (
                armPart * onSide * bell((y - joint(18)[1]) / 62) * smooth((z + 8) / 40)
            )
            fold *= np.sin((y - sign * x * 0.18) / 11) * amp * 0.74
            corrective(
                "sleeveFold" + sideName,
                np.c_[np.sign(x) * fold, fold * 0.32, fold * 0.55],
            )
        panel = onSide * bell((y - ax) / 52) * bell((u - 151) / 34)
        capLift = (
            onSide
            * bell((u - 205) / 35)
            * bell((y - 1250) / 40)
            * (10 if name == "charcoal" else 0)
        )
        corrective(
            "armhole" + sideName,
            np.c_[
                sign * (panel * 2 + capLift),
                -panel * 3 + capLift,
                np.tanh(z / 18) * panel * 4,
            ],
        )
        lift = core * onSide * smooth((981 - h) / 88) * smooth((z + 24) / 79)
        tail = core * onSide * smooth((mid + 22 - h) / 76)
        corrective(
            "hipBreak" + sideName,
            np.c_[sign * tail * 6, lift * 5, np.tanh(z / 30) * tail * 9 + lift * 13],
        )
    np.clip(a[3], 0, 1, out=a[3])
    a[0] = p / 1000
    n = normals(a[0], f)
    bad = np.linalg.norm(n, axis=1) < 0.5
    n[bad] = a[1][bad]
    a[1] = n
    spec = dict(
        revision="upper-r1",
        body="male_base_v2",
        bodyHash=digest(base / "male_base_v2.glb"),
        sourceHash=digest(source),
        rig="humanoid_v1",
        length=length,
        construction=style,
        material=material,
        targetHemMm=round(float(target), 2),
        approval="review_required",
    )
    mesh(b)["extras"]["upperFit"] = spec
    save(b, models / (name + ".glb"))
    np.savez_compressed(
        folder / (name + ".npz"),
        original=orig,
        alignment=initial - orig,
        pattern=patterned - initial,
        collision=total,
        smoothing=blend,
        waistband=preTrim - preLayer,
        trim=p - preTrim,
        final=p - orig,
        morphs=np.array([delta(b, k) * 1000 for k in range(6)]),
    )
    return dict(
        **spec,
        sha256=digest(models / (name + ".glb")),
        before=metrics(b, initial),
        after=metrics(b, p),
        maxDisplacement=round(float(np.linalg.norm(p - initial, axis=1).max()), 2),
        maxCollisionShift=round(
            float(np.linalg.norm(preTrim - patterned, axis=1).max()), 2
        ),
    )


if __name__ == "__main__":
    fit_waistband()
    results = {n: fit(n, c) for n, c in cuts.items()}
    write(folder / "measurements.json", dict(body=anatomy, garments=results))
