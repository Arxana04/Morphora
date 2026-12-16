"""Modify Anya Phase 1 base mesh in-place to fix pinched waist & hip transitions.

Reads the existing all-quad OBJ (`review/anya-phase1/anya_phase1_before.obj`),
preserves 100% of vertex indices, quad face connectivity, groups, head, shoulders,
arms, hands, lower legs, and feet, and applies smooth proportional anatomical
repositioning to the torso, abdomen, waist, and pelvis/upper-hip loops.
"""
from __future__ import annotations

import json
from collections import defaultdict
from math import exp
from pathlib import Path
import sys
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from export import compute_smooth_normals, pack_glb

OUT = Path(__file__).resolve().parents[2] / "review" / "anya-phase1"

TORSO_GROUPS = {
    "hip",
    "torso",
    "pectoral_loop",
    "abdomen_loop",
    "navel_loop",
    "scapula_loop",
    "glute_loop",
}


def load_obj_preserve(path: Path):
    verts = []
    quads = []
    quad_groups = []
    group_by_vert = {}
    cur_group = "body"
    for raw in path.read_text().splitlines():
        if raw.startswith("v "):
            verts.append([float(x) for x in raw.split()[1:4]])
        elif raw.startswith("g "):
            cur_group = raw.split()[1]
        elif raw.startswith("f "):
            f = [int(tok.split("/")[0]) - 1 for tok in raw.split()[1:]]
            assert len(f) == 4, f"Expected quad, got {len(f)}"
            quads.append(f)
            quad_groups.append(cur_group)
            for vi in f:
                group_by_vert.setdefault(vi, set()).add(cur_group)
    return np.array(verts, dtype=float), np.array(quads, dtype=int), quad_groups, group_by_vert


def gauss(y: float, center: float, sigma: float) -> float:
    return exp(-((y - center) / sigma) ** 2)


def smoothstep(a: float, b: float, x: float) -> float:
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3.0 - 2.0 * t)


def fix_waist_anatomy(pts_m: np.ndarray, quads: np.ndarray, quad_groups: list[str], group_by_vert: dict[int, set[str]]) -> np.ndarray:
    """Reposition ONLY torso/abdomen/waist/pelvis vertices smoothly in 3D."""
    p = pts_m.copy() * 1000.0  # work in mm

    # Identify core torso/pelvis vertices strictly excluding arms/hands/shoulders/knees
    core_mask = np.zeros(len(p), dtype=bool)
    for vid in range(len(p)):
        x, y, z = p[vid]
        gs = group_by_vert.get(vid, set())
        if not (gs & TORSO_GROUPS):
            # Include smooth bridge into top of thigh ('leg' band right below hip Y=735..782)
            if "leg" in gs and 732.0 <= y <= 785.0 and abs(x) < 142.0:
                pass
            else:
                continue
        # Exclude upper shoulder/clavicle edge & keep arms strictly untouched
        if 732.0 <= y <= 1138.0 and abs(x) < 145.0:
            core_mask[vid] = True

    # Smooth boundary weight (1.0 inside torso/waist/pelvis core, fading smoothly to 0 at thigh & upper ribcage)
    weights = np.zeros(len(p), dtype=float)
    for vid in np.where(core_mask)[0]:
        y = p[vid, 1]
        w_bot = smoothstep(732.0, 778.0, y)
        w_top = smoothstep(1138.0, 1080.0, y)
        weights[vid] = w_bot * w_top

    # Iterative radial & 3D anatomical sculpting:
    # 1. Establish smooth target half-width curve rx(y) from lower chest (1120mm) through natural waist (965mm) to hips (820mm)
    #    Before: waist 194mm (97mm side) pinched abruptly into hips 273.8mm (137mm side).
    #    Target: natural waist ~211mm (105.5mm side), soft high-hip curve, balanced hips ~264mm (132mm side).
    for vid in np.where(weights > 0.0)[0]:
        w = weights[vid]
        x, y, z = p[vid]
        r_xz = max(1e-6, float(np.hypot(x, z)))
        ux = abs(x) / r_xz  # 1 at lateral silhouette edge, 0 at front/back midline
        uz_front = max(0.0, z / r_xz)
        uz_back = max(0.0, -z / r_xz)

        # Lateral silhouette correction (smooth ribcage taper -> relaxed waist -> gradual hip transition):
        #  - Fill lower ribcage slightly (~+1.5 mm/side at y=1035) for gradual chest-to-waist taper
        #  - Widen narrowest waist cleanly (~+8.2 mm/side at y=964 -> ~210.5 mm waist width)
        #  - Smooth out steep inflection at high hip y=905 (+3.0 mm/side)
        #  - Soften abrupt lateral hip bulge around y=825 (-4.8 mm/side -> ~264 mm hip width)
        dx_lat = (
            1.8 * gauss(y, 1042.0, 42.0)
            + 8.2 * gauss(y, 964.0, 48.0)
            + 2.5 * gauss(y, 908.0, 32.0)
            - 4.6 * gauss(y, 822.0, 48.0)
            - 2.0 * gauss(y, 768.0, 34.0)
        )
        # Apply laterally (proportional to |x|/r, zero at X=0 symmetry seam)
        # Slightly attenuate on thigh inner-crotch gap at y<780 so crotch seam stays clean
        inner_guard = smoothstep(14.0, 42.0, abs(x))
        x_new = x + np.sign(x) * w * dx_lat * (0.30 + 0.70 * ux) * inner_guard

        # 3D depth correction (Front abdomen & Back lumbar/pelvis continuity):
        #  - Anterior waist/abdomen (y=880..1015): fill pinched front waist slightly (+3.8mm) & soften lower abdomen (+2.2mm)
        #  - Posterior lumbar/lower back (y=900..1030): soften sharp inward pinch (-4.5mm outward to -Z) & keep balanced glute (-2.5mm)
        dz_front = 3.8 * gauss(y, 962.0, 50.0) + 2.2 * gauss(y, 895.0, 46.0)
        dz_back = -4.5 * gauss(y, 956.0, 54.0) + 2.4 * gauss(y, 824.0, 44.0)
        z_new = z + w * (dz_front * (uz_front ** 1.15) + dz_back * (uz_back ** 1.15))

        # Organic anatomical loop flow (break dead-horizontal ring look around waist & iliac crest):
        #  - Gently angle anterior hypogastric/waist loops downward toward front midline (-6.5mm * +Z)
        #  - Gently lift lateral iliac crest curve (+4.5mm * lateral |x|)
        dy_flow = (
            -6.5 * gauss(y, 915.0, 82.0) * (uz_front ** 1.2)
            + 4.2 * gauss(y, 888.0, 68.0) * (ux ** 1.4) * smoothstep(30.0, 95.0, abs(x))
        )
        y_new = y + w * dy_flow

        p[vid] = [x_new, y_new, z_new]

    # Localized tangential fairing strictly weighted by `weights` inside torso/waist/pelvis
    # to ensure uniform quad spacing and silky transitions across ribcage -> waist -> hip -> upper thigh
    a_idx = quads.ravel()
    b_idx = np.roll(quads, 1, axis=1).ravel()
    deg = np.bincount(a_idx, minlength=len(p)).astype(float)[:, None]
    mid_mask = np.abs(p[:, 0]) < 1e-4

    # Preserve navel subtlety by reducing smoothing directly on navel center vertices
    navel_mask = np.array(["navel_loop" in group_by_vert.get(i, set()) for i in range(len(p))])
    smooth_w = weights * np.where(navel_mask, 0.08, 0.24)
    # Keep Y coordinates gentler during smoothing so anatomical loop spacing stays crisp
    for _ in range(4):
        avg = np.zeros_like(p)
        np.add.at(avg, a_idx, p[b_idx])
        avg /= deg
        delta = avg - p
        delta[:, 1] *= 0.35
        p += smooth_w[:, None] * delta
        p[mid_mask, 0] = 0.0

    # Enforce strict exact L/R X-mirror symmetry across all vertices
    pos_ids = np.where(p[:, 0] > 0.5)[0]
    neg_ids = np.where(p[:, 0] < -0.5)[0]
    p_pos = p[pos_ids]
    p_neg_m = p[neg_ids].copy()
    p_neg_m[:, 0] *= -1.0
    dists = np.linalg.norm(p_pos[:, None, :] - p_neg_m[None, :, :], axis=2)
    pair_j = dists.argmin(axis=1)
    sym_err = float(dists[np.arange(len(pos_ids)), pair_j].max())
    assert sym_err < 5.0 and len(np.unique(pair_j)) == len(pos_ids), f"Symmetry match drifted: {sym_err}"
    avg_sym = 0.5 * (p_pos + p_neg_m[pair_j])
    p[pos_ids] = avg_sym
    avg_sym_r = avg_sym.copy()
    avg_sym_r[:, 0] *= -1.0
    p[neg_ids[pair_j]] = avg_sym_r

    return p * 0.001


def write_corrected_outputs():
    before_obj = OUT / "anya_phase1_before.obj"
    pts_before, quads, quad_groups, group_by_vert = load_obj_preserve(before_obj)
    pts_after = fix_waist_anatomy(pts_before, quads, quad_groups, group_by_vert)

    # Verify non-torso vertices stayed 100% identical (0.0000 mm drift on head/arms/hands/feet)
    head_arm_mask = np.array([
        not (group_by_vert[i] & TORSO_GROUPS) and not ("leg" in group_by_vert[i] and pts_before[i, 1] > 0.73)
        for i in range(len(pts_before))
    ])
    outside_drift_mm = float(np.linalg.norm(pts_after[head_arm_mask] - pts_before[head_arm_mask], axis=1).max() * 1000.0)
    assert outside_drift_mm < 1e-6, f"Non-torso region moved: {outside_drift_mm} mm"

    tris = quads[:, [0, 1, 2, 0, 2, 3]].reshape(-1, 3)
    normals = compute_smooth_normals(pts_after, quads)

    # 1. Write updated all-quad OBJ preserving exact vertex & face order
    obj_path = OUT / "anya_phase1_base.obj"
    grouped = defaultdict(list)
    for q, grp in zip(quads.tolist(), quad_groups):
        grouped[grp].append(q)
    with obj_path.open("w") as f:
        f.write("# Morphora Phase 1 — Anya Canonical Female Base Mesh (Waist/Abdomen/Hip Topology Fix)\n")
        f.write("# Modified in-place preserving exact vertex/quad topology (100% Quads, Pre-Rigging)\n\n")
        f.write("mtllib anya_phase1_base.mtl\n")
        f.write("o AnyaBaseMesh_Phase1\n")
        for x, y, z in pts_after:
            f.write(f"v {x:.6f} {y:.6f} {z:.6f}\n")
        for nx, ny, nz in normals:
            f.write(f"vn {nx:.6f} {ny:.6f} {nz:.6f}\n")
        f.write("usemtl NeutralClayGray\n")
        for grp, flist in grouped.items():
            f.write(f"g {grp}\n")
            for a, b, c_i, d in flist:
                f.write(f"f {a+1}//{a+1} {b+1}//{b+1} {c_i+1}//{c_i+1} {d+1}//{d+1}\n")

    # 2. Write updated neutral-gray GLB
    pack_glb(pts_after, normals, tris, OUT / "anya_phase1_base.glb")

    # 3. Update wireframe.json edge coordinates (preserving exact edge topology)
    all_edges = set()
    for a, b, c_i, d in quads.tolist():
        for u, v in ((a, b), (b, c_i), (c_i, d), (d, a)):
            all_edges.add((min(u, v), max(u, v)))
    edge_pos = []
    for u, v in sorted(all_edges):
        edge_pos.extend(pts_after[u].tolist())
        edge_pos.extend(pts_after[v].tolist())

    # Update loop vertex positions matching old wireframe loop segments cleanly
    old_wire = json.loads((OUT / "wireframe.json").read_text())
    old_loop_pts = np.array(old_wire["loops"], dtype=float).reshape(-1, 3)
    # Map each old loop endpoint to exact vertex index in pts_before
    dists_l = np.linalg.norm(old_loop_pts[:, None, :] - pts_before[None, :, :], axis=2)
    loop_vids = dists_l.argmin(axis=1)
    loop_pos = pts_after[loop_vids].ravel().tolist()
    (OUT / "wireframe.json").write_text(json.dumps({"edges": edge_pos, "loops": loop_pos}))

    # 4. Update validation.json with exact new measurements & topology proof
    pts_mm = pts_after * 1000.0
    p0, p1, p2, p3 = pts_mm[quads].transpose(1, 0, 2)
    e0 = np.linalg.norm(p1 - p0, axis=1)
    e1 = np.linalg.norm(p2 - p1, axis=1)
    e2 = np.linalg.norm(p3 - p2, axis=1)
    e3 = np.linalg.norm(p0 - p3, axis=1)
    aspect = np.maximum.reduce([e0, e1, e2, e3]) / np.maximum(1e-6, np.minimum.reduce([e0, e1, e2, e3]))
    t0, t1, t2 = pts_mm[tris].transpose(1, 0, 2)
    tri_areas = 0.5 * np.linalg.norm(np.cross(t1 - t0, t2 - t0), axis=1)

    def width_at(y_lo, y_hi, gs_filter):
        m = np.array([
            (y_lo <= pts_mm[i, 1] <= y_hi) and bool(group_by_vert[i] & gs_filter) and abs(pts_mm[i, 0]) < 145.0
            for i in range(len(pts_mm))
        ])
        sub = pts_mm[m]
        return float(sub[:, 0].max() - sub[:, 0].min()), float(sub[:, 2].max() - sub[:, 2].min())

    hip_w, hip_d = width_at(815, 855, {"hip", "glute_loop"})
    waist_w, waist_d = width_at(955, 990, {"torso", "abdomen_loop", "navel_loop"})
    chest_w, chest_d = width_at(1095, 1130, {"torso", "pectoral_loop", "scapula_loop"})

    val = json.loads((OUT / "validation.json").read_text())
    val["phase"] = "phase1_base_mesh_waist_fixed"
    val["topology"]["degenerate_triangles"] = int((tri_areas < 1e-4).sum())
    val["topology"]["min_tri_area_mm2"] = round(float(tri_areas.min()), 4)
    val["topology"]["median_quad_aspect_ratio"] = round(float(np.median(aspect)), 3)
    val["topology"]["p95_quad_aspect_ratio"] = round(float(np.percentile(aspect, 95)), 3)
    val["proportions"]["hip_width_mm"] = round(hip_w, 1)
    val["proportions"]["hip_depth_mm"] = round(hip_d, 1)
    val["proportions"]["waist_width_mm"] = round(waist_w, 1)
    val["proportions"]["waist_depth_mm"] = round(waist_d, 1)
    val["proportions"]["chest_width_mm"] = round(chest_w, 1)
    val["proportions"]["chest_depth_mm"] = round(chest_d, 1)
    val["proportions"]["waist_to_hip_ratio"] = round(waist_w / hip_w, 3)
    (OUT / "validation.json").write_text(json.dumps(val, indent=2))

    # Print exact before/after band comparison
    print(f"Preserved V={len(pts_after)}, Q={len(quads)}, E={len(all_edges)}, non-torso drift={outside_drift_mm:.6f} mm")
    for yb in range(740, 1170, 32):
        mb = (pts_before[:, 1]*1000 >= yb-16) & (pts_before[:, 1]*1000 < yb+16) & (np.abs(pts_before[:, 0]*1000) < 145)
        ma = (pts_mm[:, 1] >= yb-16) & (pts_mm[:, 1] < yb+16) & (np.abs(pts_mm[:, 0]) < 145)
        b_s, a_s = pts_before[mb]*1000, pts_mm[ma]
        bw = b_s[:, 0].max() - b_s[:, 0].min()
        aw = a_s[:, 0].max() - a_s[:, 0].min()
        bm = b_s[np.abs(b_s[:, 0]) < 22]
        am = a_s[np.abs(a_s[:, 0]) < 22]
        bd = (bm[:, 2].max() - bm[:, 2].min()) if len(bm) else 0.0
        ad = (am[:, 2].max() - am[:, 2].min()) if len(am) else 0.0
        print(f"y={yb:4d}: width {bw:5.1f} -> {aw:5.1f} mm  |  depth {bd:5.1f} -> {ad:5.1f} mm")


if __name__ == "__main__":
    write_corrected_outputs()
