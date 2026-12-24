"""Experiment S6: uv run --with numpy --with scipy fit.py <repo> <work folder>
Fits one clean template to a different body. The target is a stand-in for a generated mesh: another
character's complete body, split finely, with noise, bumps and holes added and its skeleton used only as 5 mm-noisy landmarks."""
import json, struct, sys, time
import numpy as np, scipy.sparse as sp
from scipy.sparse.linalg import splu
from scipy.spatial import cKDTree
repo, work = sys.argv[1], sys.argv[2]
rng = np.random.default_rng(7)

def load(path, wanted):
    b = open(path, 'rb').read(); n = struct.unpack_from('<I', b, 12)[0]; j = json.loads(b[20:20 + n]); body = 28 + n
    def read(i):
        a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; t = {5121: 'u1', 5123: '<u2', 5125: '<u4', 5126: '<f4'}[a['componentType']]; w = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']]
        size = np.dtype(t).itemsize * w; step = v.get('byteStride', size); o = body + v.get('byteOffset', 0) + a.get('byteOffset', 0)
        out = np.stack([np.frombuffer(b, t, w, o + k * step) for k in range(a['count'])]) if step != size else np.frombuffer(b, t, w * a['count'], o).reshape(-1, w)
        return out / np.iinfo(t).max if a.get('normalized') else out
    prims = [p for m in j['meshes'] if m['name'] == wanted for p in m['primitives']]; at = prims[0]['attributes']
    assert all(p['attributes']['POSITION'] == at['POSITION'] for p in prims) or len(prims) == 1
    skin = j['skins'][0]; bind = read(skin['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1); joints = np.linalg.inv(bind)[:, :3, 3]
    names = [j['nodes'][i]['name'] for i in skin['joints']]; where = {n: k for k, n in enumerate(skin['joints'])}; parent = np.full(len(names), -1)
    for i, node in enumerate(j['nodes']):
        for c in node.get('children', []):
            if i in where and c in where: parent[where[c]] = where[i]
    w = np.zeros((len(read(at['POSITION'])), len(names))); np.add.at(w, (np.arange(len(w))[:, None], read(at['JOINTS_0']).astype(int)), read(at['WEIGHTS_0']))
    v = read(at['POSITION']).astype(float); f = np.concatenate([read(p['indices']).reshape(-1, 3) for p in prims]).astype(int)
    _, first, same = np.unique(np.round(v * 1e5).astype(int), axis=0, return_index=True, return_inverse=True); same = same.ravel(); f = same[f]; f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
    used, f = np.unique(f, return_inverse=True); return dict(v=v[first][used], f=f.reshape(-1, 3), w=w[first][used] / w[first][used].sum(1, keepdims=True), joints=joints, names=names, parent=parent)

def cross(v, f): return np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
def unit(a): return a / np.maximum(np.linalg.norm(a, axis=1, keepdims=True), 1e-12)
def normals(v, f):
    c, n = cross(v, f), np.zeros_like(v)
    for k in range(3): np.add.at(n, f[:, k], c)
    return unit(n)
def surface(v, f, count):
    c = cross(v, f); area = np.linalg.norm(c, axis=1); t = rng.choice(len(f), count, p=area / area.sum()); r = rng.random((count, 2)); r[r.sum(1) > 1] = 1 - r[r.sum(1) > 1]; a, b, d = (v[f[t, k]] for k in range(3)); return a + r[:, :1] * (b - a) + r[:, 1:] * (d - a), unit(c[t]), t

template, target = load(f'{repo}/assets/bodies/female/female_base_v2.glb', 'AnyaBodyMesh'), load(f'{repo}/review/alex-v2/male_base_v2.glb', 'AlexBodyMesh')
names, parent = template['names'], template['parent']; order = [target['names'].index(n) for n in names]; assert len(set(order)) == len(names)
goal = target['joints'][order]; landmarks = goal + rng.normal(0, 0.005 / np.sqrt(3), goal.shape)
# Fingers are 1 to 2 cm apart, so their landmarks get 1.5 mm, what a close-up hand picture allows.
FINGERS = ('Thumb', 'Index', 'Middle', 'Ring', 'Little')
def part(n):
    for finger in FINGERS:
        if n[1:].startswith(finger): return n[0] + finger
    side = 'L' if n.startswith('Left') else 'R' if n.startswith('Right') else ''; k = n.removeprefix('Left').removeprefix('Right')
    if k in ('Head', 'Neck', 'Eye', 'Jaw') or k.startswith(('Hair', 'Tie')): return 'Head'
    return side + ('Hand' if k == 'Hand' else 'Foot' if k in ('Foot', 'Toes') else 'Leg' if 'Leg' in k else 'Arm') if side and k != 'Shoulder' else 'Torso'
parts = np.array([part(n) for n in names]); fine = np.array([not p.endswith(('Leg', 'Arm', 'Foot', 'Torso', 'Head')) for p in parts]); landmarks[fine] = goal[fine] + rng.normal(0, 0.0015 / np.sqrt(3), goal[fine].shape)

# The stand-in for a generated mesh: 1.5 mm bumps, 0.5 mm grain, 25 holes about 2 cm wide.
tv0 = target['v']; tv, tf = target['v'], target['f']
for _ in range(2):
    ed = np.sort(np.concatenate([tf[:, [0, 1]], tf[:, [1, 2]], tf[:, [2, 0]]]), 1); ue, mid = np.unique(ed, axis=0, return_inverse=True); mid = mid.ravel().reshape(3, -1) + len(tv); tv = np.r_[tv, tv[ue].mean(1)]; tf = np.concatenate([np.c_[tf[:, 0], mid[0], mid[2]], np.c_[tf[:, 1], mid[1], mid[0]], np.c_[tf[:, 2], mid[2], mid[1]], mid.T])
tn = normals(tv, tf); waves = rng.normal(0, 60, (40, 3)); bumps = np.sin(tv @ waves.T + rng.random(40) * 6.28).sum(1) / np.sqrt(20)
gen = tv + tn * (0.0015 * bumps + rng.normal(0, 0.0005, len(tv)))[:, None]; holes = gen[rng.choice(len(gen), 25)]; keep = (np.linalg.norm(gen[tf].mean(1)[:, None] - holes[None], axis=2) > 0.01).all(1); gf = tf[keep]
gp, gn, _ = surface(gen, gf, 400_000); true_p, _, true_t = surface(tv, tf, 800_000); true_tree = cKDTree(true_p)
def bones(j, p):
    out = [(p[c], c, parts[p[c]]) for c in range(len(p)) if p[c] >= 0]; return np.array([[j[a], j[b]] for a, b, _ in out]), np.array([q for *_, q in out])
def label(p, j):
    seg, q = bones(j, parent); best, who = np.full(len(p), np.inf), np.zeros(len(p), int)
    for k, (a, b) in enumerate(seg):
        d = b - a; t = np.clip((p - a) @ d / max(d @ d, 1e-9), 0, 1); r = np.linalg.norm(p - a - t[:, None] * d, axis=1); m = r < best; best[m], who[m] = r[m], k
    return q[who]
gl = label(gp, landmarks)

# Pass 1: turn and scale each bone toward the landmarks.
start = time.time(); v0, f, w = template['v'], template['f'], template['w']; j0 = template['joints']; R, S = np.zeros((len(names), 3, 3)), np.ones(len(names)); todo = [i for i in range(len(names)) if parent[i] < 0]
while todo:
    i = todo.pop(0); kids = np.flatnonzero(parent == i); todo += list(kids); base = R[parent[i]] if parent[i] >= 0 else np.eye(3); R[i] = base; S[i] = S[parent[i]] if parent[i] >= 0 else 1
    a, b = (j0[kids] - j0[i]), (landmarks[kids] - landmarks[i]); ok = np.linalg.norm(a, axis=1) > 1e-3
    if ok.any():
        a, b = a[ok] @ base.T, b[ok]; S[i] = np.clip(np.linalg.norm(b) / np.linalg.norm(a), 0.5, 2); a, b = unit(a), unit(b)
        # A weak pull toward "no extra turn" decides the twist where a single child cannot.
        u, _, vt = np.linalg.svd(b.T @ a + 0.05 * np.eye(3)); R[i] = u @ np.diag([1, 1, np.linalg.det(u @ vt)]) @ vt @ base
local = np.einsum('jab,vjb->vja', R, (v0[:, None] - j0[None])) * S[None, :, None] + landmarks[None]
# Hands: one turn and size from the wrist and five fingertips, then each finger is aimed at its own tip. Hand trackers give these points.
def tip(m, ww, jj, side, finger):
    a = names.index(f'{side}{finger}0'); hand = jj[names.index({'L': 'Left', 'R': 'Right'}[side] + 'Hand')]; k = np.flatnonzero(parts[ww.argmax(1)] == side + finger); return m[k[np.linalg.norm(m[k] - hand, axis=1).argmax()]]
for side in 'LR':
    h = names.index({'L': 'Left', 'R': 'Right'}[side] + 'Hand'); a = np.array([j0[h]] + [tip(v0, w, j0, side, q) for q in FINGERS]); b = np.array([goal[h]] + [tip(tv0, target['w'][:, order], goal, side, q) for q in FINGERS]) + rng.normal(0, 0.0015 / np.sqrt(3), (6, 3))
    ca, cb = a.mean(0), b.mean(0); u, sv, vt = np.linalg.svd((b - cb).T @ (a - ca)); dd = np.array([1, 1, np.linalg.det(u @ vt)]); Q = u @ np.diag(dd) @ vt; k = (sv * dd).sum() / ((a - ca) ** 2).sum(); H = lambda x: k * (x - ca) @ Q.T + cb; local[:, h] = H(v0)
    for q, finger in enumerate(FINGERS):
        chain = [names.index(f'{side}{finger}{i}') for i in range(3)]; o = H(j0[chain[0]]); x, y = H(a[q + 1]) - o, b[q + 1] - o; u1, u2 = x / np.linalg.norm(x), y / np.linalg.norm(y); c = np.cross(u1, u2); K = np.array([[0, -c[2], c[1]], [c[2], 0, -c[0]], [-c[1], c[0], 0]]); T = np.eye(3) + K + K @ K / (1 + u1 @ u2); local[:, chain] = ((H(v0) - o) @ T.T * (np.linalg.norm(y) / np.linalg.norm(x)) + o)[:, None]
posed = np.einsum('vj,vja->va', w, local); v = posed.copy(); mine = parts[w.argmax(1)]
def report(name, x):
    d = true_tree.query(x, workers=4)[0] * 1000; mp, _, _ = surface(x, f, 400_000); back = cKDTree(mp).query(true_p[::8], workers=4)[0] * 1000; tl = label(true_p[::8], goal); c, c0 = cross(x, f), cross(posed, f); n = normals(x, f)
    flip = (unit(c) * unit(c0)).sum(1) < 0; fold = (unit(c) * unit(n[f].mean(1))).sum(1) < 0; fold0 = (unit(c0) * unit(normals(posed, f)[f].mean(1))).sum(1) < 0
    hand = lambda q: np.array([k[0] in 'LR' and k[1:] in ('Hand',) + FINGERS for k in q]); h, ht = hand(mine), hand(tl); body, bt = ~h & (mine != 'Head'), ~ht & (tl != 'Head')
    row = lambda m, mt: dict(median=round(float(np.median(d[m])), 2), p95=round(float(np.percentile(d[m], 95)), 2), worst=round(float(d[m].max()), 1), missed_median=round(float(np.median(back[mt])), 2), missed_p95=round(float(np.percentile(back[mt], 95)), 2))
    part_of = mine[f[:, 0]]; r = dict(step=name, all=row(d >= 0, back >= 0), body=row(body, bt), left_hand=row(h & (np.char.startswith(mine, 'L')), ht & np.char.startswith(tl, 'L')), right_hand=row(h & np.char.startswith(mine, 'R'), ht & np.char.startswith(tl, 'R')), head=row(mine == 'Head', tl == 'Head'),
        flipped=int(flip.sum()), folded=int(fold.sum()), folded_before=int(fold0.sum()), flipped_by_part={str(k): int(c) for k, c in zip(*np.unique(part_of[flip], return_counts=True))}, seconds=round(time.time() - start, 1)); print(json.dumps(r), flush=True); return r
rows = [report('bones only', v)]

# Pass 2 and 3: closest points with stiffness lowered step by step.
e = np.unique(np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), 1), axis=0); N = len(v); tree = {}; near = {}
for q in np.unique(gl): m = gl == q; tree[q] = (cKDTree(gp[m]), gp[m], gn[m])
near_parts = {'Hand': FINGERS + ('Arm',), 'Arm': ('Hand',), 'Leg': ('Foot',), 'Foot': ('Leg',)}
def family(q): return [q] + (['Torso'] if q == 'Head' or q[1:] in ('Arm', 'Leg') else ['Head', 'LArm', 'RArm', 'LLeg', 'RLeg'] if q == 'Torso' else []) + ([q[0] + x for x in near_parts.get(q[1:], ('Hand',))] if q not in ('Head', 'Torso') else [])
def arap(x):
    """As-similar-as-possible: each vertex turns and scales its own neighbourhood of the posed template, which never changes."""
    a, b = np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]]; r = rest[b] - rest[a]; q = 1 / np.maximum((r ** 2).sum(1), 1e-12); C = np.zeros((N, 3, 3)); np.add.at(C, a, np.einsum('i,ia,ib->iab', q, x[b] - x[a], r)); deg = np.bincount(a, minlength=N)
    u, s, vt = np.linalg.svd(C); s[:, 2] *= np.linalg.det(u @ vt); u[:, :, 2] *= np.linalg.det(u @ vt)[:, None]; scale = np.clip(s.sum(1) / deg, 0.5, 2); Q = (u @ vt) * scale[:, None, None]
    d = rest[e[:, 0]] - rest[e[:, 1]]; return 0.5 * np.einsum('iab,ib->ia', Q[e[:, 0]] + Q[e[:, 1]], d)
# Mouth, nostrils and ears fold inward. What faces another surface within 25 mm follows its neighbours instead of being pulled.
inner = np.zeros(N, bool); head = np.flatnonzero(mine == 'Head'); hf = f[np.isin(f, head).all(1)]; n0 = normals(posed, f)
for i in head:
    o, r = posed[i] + 5e-4 * n0[i], n0[i]; a, e1, e2 = posed[hf[:, 0]], posed[hf[:, 1]] - posed[hf[:, 0]], posed[hf[:, 2]] - posed[hf[:, 0]]; h = np.cross(r, e2); det = (e1 * h).sum(1); det = np.where(np.abs(det) < 1e-14, 1e-14, det); q = o - a; u = (q * h).sum(1) / det; c = np.cross(q, e1); t = (e2 * c).sum(1) / det; vv = c @ r / det; inner[i] = ((u >= 0) & (vv >= 0) & (u + vv <= 1) & (t > 0) & (t < 0.025)).any()
# The template's head has two poles (crown and chin) made of slivers under 1 mm2. They cannot be fitted one by one, so each pole moves as one piece.
from scipy.sparse.csgraph import connected_components
ring = sp.csr_matrix((np.ones(2 * len(e)), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), shape=(N, N)); small = np.linalg.norm(cross(posed, f), axis=1) / 2 < 1e-6; pole = np.zeros(N, bool); pole[f[small].ravel()] = True
ids = np.flatnonzero(pole); _, tag = connected_components(ring[ids][:, ids], directed=False); poles = []
for t in range(tag.max() + 1):
    c = np.zeros(N, bool); c[ids[tag == t]] = True; r = c.copy()
    for _ in range(2): r = r | (ring @ r > 0)
    poles.append((c, r & ~pole))
def carry(x):
    x = x.copy()
    for c, r in poles:
        if r.sum() < 4: continue
        a, b = posed[r], x[r]; ca, cb = a.mean(0), b.mean(0); u, sv, vt = np.linalg.svd((b - cb).T @ (a - ca)); dd = np.array([1, 1, np.linalg.det(u @ vt)]); x[c] = (sv * dd).sum() / ((a - ca) ** 2).sum() * (posed[c] - ca) @ (u @ np.diag(dd) @ vt).T + cb
    return x
blocked = np.zeros(N, int); rest = posed.copy(); G = sp.csr_matrix((np.r_[np.ones(len(e)), -np.ones(len(e))], (np.r_[np.arange(len(e)), np.arange(len(e))], np.r_[e[:, 0], e[:, 1]])), shape=(len(e), N)); size = np.linalg.norm(rest[e[:, 0]] - rest[e[:, 1]], axis=1); ew = sp.diags((np.median(size) / np.maximum(size, 0.2 * np.median(size)))); L = (G.T @ ew @ G).tocsc()
fold_start = (unit(cross(posed, f)) * unit(normals(posed, f)[f].mean(1))).sum(1) < 0.1; schedule = np.geomspace(20, 0.15, 36)
for k, stiff in enumerate(schedule):
    n = normals(v, f); goal_p, goal_n, ok = v.copy(), n.copy(), np.zeros(N, bool); limit = np.interp(k, [0, 12, 35], [0.08, 0.03, 0.012])
    for q in np.unique(mine):
        m = np.flatnonzero(mine == q); best = np.full(len(m), np.inf)
        for r in family(q):
            if r not in tree: continue
            t, p, pn = tree[r]; d, i = t.query(v[m], k=24, distance_upper_bound=limit, workers=4); i = np.minimum(i, len(p) - 1); agree = (pn[i] * n[m][:, None]).sum(2) > 0.5; d = np.where(agree, d, np.inf); c = d.argmin(1); near_d = d[np.arange(len(m)), c]; g = near_d < best; best[g] = near_d[g]; goal_p[m[g]] = p[i[g, c[g]]]; goal_n[m[g]] = pn[i[g, c[g]]]
        ok[m] = np.isfinite(best)
    pull = (ok & ~inner & ~pole & (blocked == 0)).astype(float); nn = np.einsum('ia,ib->iab', goal_n, goal_n) + 0.05 * np.eye(3); rows_i, cols_i = np.meshgrid(range(3), range(3), indexing='ij'); base = np.arange(N) * 3
    D = sp.csc_matrix(((pull[:, None, None] * nn).ravel(), ((base[:, None, None] + rows_i).ravel(), (base[:, None, None] + cols_i).ravel())), shape=(3 * N, 3 * N)); A = D + stiff * sp.kron(L, sp.eye(3), format='csc') + 1e-6 * sp.eye(3 * N, format='csc'); rhs = (pull[:, None] * np.einsum('iab,ib->ia', nn, goal_p) + stiff * (G.T @ (ew @ arap(v))) + 1e-6 * v).ravel()
    moved = splu(A.tocsc(), permc_spec='MMD_AT_PLUS_A', diag_pivot_thresh=0.0, options=dict(SymmetricMode=True)).solve(rhs).reshape(-1, 3)
    # Reject a step wherever it folds the surface: those corners lose their pull for a few rounds and relax.
    folded = (unit(cross(moved, f)) * unit(normals(moved, f)[f].mean(1))).sum(1) < 0.1; blocked = np.maximum(blocked - 1, 0); blocked[f[folded & ~fold_start].ravel()] = 6; v = carry(moved)
    if k in (11, 23): rows.append(report(f'step {k + 1}', v))
rows.append(report('before repair', v))
# Repair: free every folded corner and its surroundings, hold the rest, relax, and widen the area until it unfolds.
def bad(x): c, c0 = unit(cross(x, f)), unit(cross(posed, f)); return ((c * unit(normals(x, f)[f].mean(1))).sum(1) < 0.1) & ~fold_start | ((c * c0).sum(1) < 0)
wide = np.zeros(N, int)
for k in range(40):
    b = bad(v)
    if not b.any(): break
    wide[f[b].ravel()] += 1; free = wide > 0
    for _ in range(k // 6): free = free | (ring @ free > 0)
    hold = np.where(free, 0.002, 10.0); A = (sp.diags(hold) + L).tocsc(); lu = splu(A, permc_spec='MMD_AT_PLUS_A'); fixed = v.copy()
    for _ in range(4): v = lu.solve(hold[:, None] * fixed + G.T @ (ew @ arap(v)))
    v = carry(v)
print('repair rounds', k, 'left', int(bad(v).sum())); rows.append(report('final', v))

# Bend both meshes the same way and compare how many triangles turn over.
def bend(x, j, turns):
    M = [None] * len(names); todo = [i for i in range(len(names)) if parent[i] < 0]
    while todo:
        i = todo.pop(0); todo += list(np.flatnonzero(parent == i)); r = np.eye(3)
        for key, (axis, deg) in turns.items():
            if key(names[i]):
                a = axis(names[i]); a = a / np.linalg.norm(a); t = np.radians(deg); K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]]); r = np.eye(3) + np.sin(t) * K + (1 - np.cos(t)) * K @ K
        here = np.eye(4); here[:3, :3] = r; here[:3, 3] = j[i] - r @ j[i]; M[i] = (M[parent[i]] if parent[i] >= 0 else np.eye(4)) @ here
    M = np.stack(M); return np.einsum('vj,vja->va', w, np.einsum('jab,vb->vja', M[:, :3, :3], x) + M[None, :, :3, 3])
def folds(x): c = unit(cross(x, f)); return (c * unit(normals(x, f)[f].mean(1))).sum(1) < 0
X = lambda n: np.array([1.0, 0, 0]); Z = lambda n: np.array([0, 0, 1.0 if n.startswith('Left') else -1.0]); curl = {(lambda n: n[1:].startswith(FINGERS[1:])): (Z, -50)}
poses = {'rest': {}, 'elbows 90': {(lambda n: 'LowerArm' in n): (X, -90)}, 'knees 90': {(lambda n: 'LowerLeg' in n): (X, 90)}, 'hips 80': {(lambda n: 'UpperLeg' in n): (X, -80)}, 'arms out 70': {(lambda n: 'UpperArm' in n): (Z, 70)}, 'fists': curl, 'back 40': {(lambda n: n == 'Spine'): (X, 40)}}
moves = [dict(pose=k, template_folds=int(folds(bend(posed, landmarks, p)).sum()), fitted_folds=int(folds(bend(v, landmarks, p)).sum())) for k, p in poses.items()]
print(json.dumps(moves), int(inner.sum()), 'inner', int(pole.sum()), 'in', len(poles), 'sliver groups'); json.dump(dict(sliver_vertices=int(pole.sum()), sliver_triangles=int(small.sum()), inner=int(inner.sum()), vertices=N, triangles=len(f), target_triangles=len(gf), rows=rows, poses=moves), open(f'{work}/s6.json', 'w'), indent=1); np.savez(f'{work}/s6.npz', v=v, posed=posed, f=f, gen=gen, gf=gf, bad=folds(v))
