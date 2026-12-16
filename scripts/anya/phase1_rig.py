"""Rig, skin-weight, morph-target, and skeleton alignment adapter for the Phase 1 refined Anya mesh."""
from __future__ import annotations

from collections import defaultdict
from math import cos, exp, pi, sin
from pathlib import Path
import numpy as np

PHASE1_OBJ = Path(__file__).resolve().parents[2] / "review" / "anya-phase1" / "anya_phase1_base.obj"

NECK_SHORTEN_MM = 22

# Phase 1 left-side anatomical landmarks (world mm, ground Y=0)
SH_C = np.array([140.0, 1188.0, -5.0])
EL_C = np.array([326.0, 1052.0, -12.0])
WR_C = np.array([494.0, 922.0, 12.0])
U_UP = (EL_C - SH_C) / np.linalg.norm(EL_C - SH_C)
U_LO = (WR_C - EL_C) / np.linalg.norm(WR_C - EL_C)
U_HAND = U_LO + np.array([0.04, -0.07, 0.04])
U_HAND /= np.linalg.norm(U_HAND)


def smooth(a: float, b: float, x: float) -> float:
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3.0 - 2.0 * t)


def blend(i: int, j: int, t: float) -> dict[int, float]:
    t = min(1.0, max(0.0, t))
    return {i: 1.0 - t, j: t}


def rot_to_quat(r: np.ndarray) -> list[float]:
    """Convert 3x3 proper rotation matrix R to glTF quaternion [x, y, z, w]."""
    tr = float(np.trace(r))
    if tr > 0.0:
        s = 2.0 * np.sqrt(tr + 1.0)
        qw = 0.25 * s
        qx = (r[2, 1] - r[1, 2]) / s
        qy = (r[0, 2] - r[2, 0]) / s
        qz = (r[1, 0] - r[0, 1]) / s
    elif r[0, 0] > r[1, 1] and r[0, 0] > r[2, 2]:
        s = 2.0 * np.sqrt(1.0 + r[0, 0] - r[1, 1] - r[2, 2])
        qw = (r[2, 1] - r[1, 2]) / s
        qx = 0.25 * s
        qy = (r[0, 1] + r[1, 0]) / s
        qz = (r[0, 2] + r[2, 0]) / s
    elif r[1, 1] > r[2, 2]:
        s = 2.0 * np.sqrt(1.0 + r[1, 1] - r[0, 0] - r[2, 2])
        qw = (r[0, 2] - r[2, 0]) / s
        qx = (r[0, 1] + r[1, 0]) / s
        qy = 0.25 * s
        qz = (r[1, 2] + r[2, 1]) / s
    else:
        s = 2.0 * np.sqrt(1.0 + r[2, 2] - r[0, 0] - r[1, 1])
        qw = (r[1, 0] - r[0, 1]) / s
        qx = (r[0, 2] + r[2, 0]) / s
        qy = (r[1, 2] + r[2, 1]) / s
        qz = 0.25 * s
    q = np.array([qx, qy, qz, qw], dtype=float)
    q /= np.linalg.norm(q)
    return q.tolist()


def quat_to_rot(q: list[float]) -> np.ndarray:
    qx, qy, qz, qw = q
    return np.array([
        [1 - 2 * (qy * qy + qz * qz), 2 * (qx * qy - qz * qw), 2 * (qx * qz + qy * qw)],
        [2 * (qx * qy + qz * qw), 1 - 2 * (qx * qx + qz * qz), 2 * (qy * qz - qx * qw)],
        [2 * (qx * qz - qy * qw), 2 * (qy * qz + qx * qw), 1 - 2 * (qx * qx + qy * qy)],
    ], dtype=float)


def arm_basis(axis: np.ndarray, twist_rad: float = 0.0, sx: float = 1.0) -> np.ndarray:
    """Right-handed orthonormal frame where local -Y points along `axis` (down limb) & local +Z points anterior."""
    ax = np.array([sx * axis[0], axis[1], axis[2]], dtype=float)
    ax /= np.linalg.norm(ax)
    y_col = -ax
    z_fwd = np.array([0.0, 0.0, 1.0])
    z_fwd = z_fwd - np.dot(z_fwd, ax) * ax
    z_fwd /= np.linalg.norm(z_fwd)
    if twist_rad != 0.0:
        up_orth = np.cross(z_fwd, ax)
        up_orth /= np.linalg.norm(up_orth)
        c_t, s_t = cos(twist_rad * sx), sin(twist_rad * sx)
        z_fwd = z_fwd * c_t - up_orth * s_t
        z_fwd /= np.linalg.norm(z_fwd)
    x_col = np.cross(y_col, z_fwd)
    x_col /= np.linalg.norm(x_col)
    z_col = np.cross(x_col, y_col)
    return np.column_stack([x_col, y_col, z_col])


def rewalk_with_rotation(b):
    g = b.g
    b.world = np.zeros((len(g["nodes"]), 4, 4))

    def walk(i, parent):
        node = g["nodes"][i]
        s = node.get("scale", [1.0, 1.0, 1.0])
        m = np.eye(4)
        if "rotation" in node:
            m[:3, :3] = quat_to_rot(node["rotation"]) @ np.diag(s)
        else:
            m[:3, :3] = np.diag(s)
        m[:3, 3] = node.get("translation", [0.0, 0.0, 0.0])
        b.world[i] = parent @ m
        for c in node.get("children", []):
            walk(c, b.world[i])

    for i in g["scenes"][0]["nodes"]:
        walk(i, np.eye(4))
    b.rebind()


def align_skeleton_phase1(b):
    """Align humanoid_v1 + 30 finger bones to Phase 1 Anya's exact ~38° A-pose, legs, feet, and Head=1.12."""
    nodes = b.g["nodes"]
    rs = 0.895  # Root scale preserved from humanoid_v1 female baseline

    # Keep the head pivot and attached hair aligned with the shortened neck.
    nodes[5]["scale"] = [1.12, 1.12, 1.12]
    nodes[5]["translation"][1] = round((1.320 - NECK_SHORTEN_MM / 1000 - 1.2678) / rs, 6)

    # Legs aligned to Phase 1 X = ±72.0 mm, knee Y = 448.0 mm, ankle Y = 74.0 mm, toes Z = 140.0 mm
    for s, ul, ll, ft, to in [(1, 12, 13, 14, 15), (-1, 35, 36, 37, 38)]:
        nodes[ul]["translation"] = [round(s * 0.072 / rs, 6), 0.0, 0.0]
        nodes[ll]["translation"] = [0.0, round((0.448 - 0.8203) / rs, 6), 0.0]
        nodes[ft]["translation"] = [0.0, round((0.074 - 0.448) / rs, 6), 0.0]
        nodes[to]["translation"] = [0.0, round((0.014 - 0.074) / rs, 6), round(0.140 / rs, 6)]

    # Shoulders, ~38° A-pose Arms, Hands & Splayed 5-Finger Phalanges
    L_up = float(np.linalg.norm(EL_C - SH_C)) * 0.001
    L_lo = float(np.linalg.norm(WR_C - EL_C)) * 0.001

    # Hand frame matches mesh.py's frame(u_hand, 0.34)
    z_fwd_h = np.array([0.0, 0.0, 1.0]) - np.dot(np.array([0.0, 0.0, 1.0]), U_HAND) * U_HAND
    z_fwd_h /= np.linalg.norm(z_fwd_h)
    v_up_h = np.cross(z_fwd_h, U_HAND)
    v_up_h /= np.linalg.norm(v_up_h)
    c_t, s_t = cos(0.34), sin(0.34)
    v_up_rot = v_up_h * c_t + z_fwd_h * s_t
    v_fwd_rot = -v_up_h * s_t + z_fwd_h * c_t

    f_widths = [14.5, 14.5, 14.0, 12.5]
    f_bounds = np.r_[0, np.cumsum(f_widths)] - sum(f_widths) / 2.0
    f_lengths = [58.0, 65.0, 59.0, 46.0]
    f_splays = [0.15, 0.04, -0.06, -0.17]

    for s, sh, ua, la, ha, th0 in [(1, 16, 17, 18, 19, 20), (-1, 39, 40, 41, 42, 43)]:
        # UpperChest world center ~ (0, 1142.5, 0)
        nodes[sh]["translation"] = [round(s * 0.0537 / rs, 6), round((1.2141 - 1.1425) / rs, 6), -0.002]
        nodes[sh].pop("rotation", None)
        # UpperArm offset from LeftShoulder -> (140, 1188, -5)
        nodes[ua]["translation"] = [round(s * (0.140 - 0.0537) / rs, 6), round((1.188 - 1.2141) / rs, 6), round(-0.003 / rs, 6)]

        r_up = arm_basis(U_UP, 0.14, float(s))
        r_lo = arm_basis(U_LO, 0.28, float(s))
        r_ha = arm_basis(U_HAND, 0.34, float(s))

        nodes[ua]["rotation"] = rot_to_quat(r_up)
        nodes[la]["translation"] = [0.0, round(-L_up / rs, 6), 0.0]
        nodes[la]["rotation"] = rot_to_quat(r_up.T @ r_lo)
        nodes[ha]["translation"] = [0.0, round(-L_lo / rs, 6), 0.0]
        nodes[ha]["rotation"] = rot_to_quat(r_lo.T @ r_ha)

        # Map world finger segments into LeftHand / RightHand local bone space
        hand_origin_mm = WR_C * np.array([s, 1.0, 1.0])
        hand_inv_rot = r_ha.T / rs  # converts world delta metres -> Hand local metres

        # Thumb base + 2 phalanges
        u_th = U_HAND * 0.65 + v_fwd_rot * 0.72 - v_up_rot * 0.24
        u_th /= np.linalg.norm(u_th)
        th_base = (WR_C + U_HAND * 28.0 + v_fwd_rot * 28.0 - v_up_rot * 2.0) * np.array([s, 1.0, 1.0])
        th_dir_w = np.array([s * u_th[0], u_th[1], u_th[2]])
        nodes[th0]["translation"] = ((th_base - hand_origin_mm) * 0.001 @ hand_inv_rot.T).round(6).tolist()
        nodes[th0 + 1]["translation"] = (th_dir_w * 0.022 @ hand_inv_rot.T).round(6).tolist()
        nodes[th0 + 2]["translation"] = (th_dir_w * 0.018 @ hand_inv_rot.T).round(6).tolist()

        # Index, Middle, Ring, Little
        for i_f, (wf, lf, sp) in enumerate(zip(f_widths, f_lengths, f_splays)):
            u_center = f_bounds[i_f] + wf * 0.5
            f_axis = U_HAND + v_fwd_rot * sp - v_up_rot * 0.07
            f_axis /= np.linalg.norm(f_axis)
            f_base = (WR_C + U_HAND * 76.0 - v_fwd_rot * u_center) * np.array([s, 1.0, 1.0])
            f_dir_w = np.array([s * f_axis[0], f_axis[1], f_axis[2]])
            f0 = th0 + 3 + 3 * i_f
            nodes[f0]["translation"] = ((f_base - hand_origin_mm) * 0.001 @ hand_inv_rot.T).round(6).tolist()
            nodes[f0 + 1]["translation"] = (f_dir_w * (lf * 0.00040) @ hand_inv_rot.T).round(6).tolist()
            nodes[f0 + 2]["translation"] = (f_dir_w * (lf * 0.00032) @ hand_inv_rot.T).round(6).tolist()

    rewalk_with_rotation(b)


def load_phase1_obj(path: Path = PHASE1_OBJ):
    verts = []
    quads = []
    quad_groups = []
    group_by_vert = defaultdict(set)
    cur = "torso"
    for raw in path.read_text().splitlines():
        if raw.startswith("v "):
            verts.append([float(x) for x in raw.split()[1:4]])
        elif raw.startswith("g "):
            cur = raw.split()[1]
        elif raw.startswith("f "):
            f = [int(tok.split("/")[0]) - 1 for tok in raw.split()[1:]]
            quads.append(f)
            quad_groups.append(cur)
            for vi in f:
                group_by_vert[vi].add(cur)
    pts_mm = np.array(verts, dtype=float) * 1000.0
    quads_np = np.array(quads, dtype=int)
    return pts_mm, quads_np, np.array(quad_groups), group_by_vert


def primary_region(gs: set[str], y: float, x: float) -> str:
    if "ear" in gs:
        return "ear"
    if gs & {"head", "eye_loop", "mouth_loop"}:
        return "head" if y >= 1310.0 else "neck"
    if "neck" in gs:
        return "neck"
    if "finger" in gs:
        return "finger"
    if "hand" in gs:
        return "hand"
    if "toe" in gs:
        return "toe"
    if "foot" in gs:
        return "foot"
    if "arm" in gs:
        return "arm"
    if "shoulder" in gs:
        return "shoulder"
    if gs & {"hip", "glute_loop"}:
        return "hip"
    if "leg" in gs or "patella_loop" in gs:
        return "leg"
    return "torso"


def skin_weights_phase1(pts_mm: np.ndarray, group_by_vert: dict[int, set[str]]):
    """Compute valid normalized 4-influence skin indices/weights for all Phase 1 vertices."""
    n = len(pts_mm)
    w_dense = np.zeros((n, 62), dtype=float)
    regions = []

    # Precompute finger unit rays in Left space (x > 0) for digit assignment
    z_fwd_h = np.array([0.0, 0.0, 1.0]) - np.dot(np.array([0.0, 0.0, 1.0]), U_HAND) * U_HAND
    z_fwd_h /= np.linalg.norm(z_fwd_h)
    v_up_h = np.cross(z_fwd_h, U_HAND)
    v_up_h /= np.linalg.norm(v_up_h)
    c_t, s_t = cos(0.34), sin(0.34)
    v_fwd_rot = -v_up_h * s_t + z_fwd_h * c_t
    f_widths = [14.5, 14.5, 14.0, 12.5]
    f_bounds = np.r_[0, np.cumsum(f_widths)] - sum(f_widths) / 2.0
    f_lengths = [58.0, 65.0, 59.0, 46.0]
    f_splays = [0.15, 0.04, -0.06, -0.17]

    u_th = U_HAND * 0.65 + v_fwd_rot * 0.72 - (v_up_h * c_t + z_fwd_h * s_t) * 0.24
    u_th /= np.linalg.norm(u_th)
    th_base = WR_C + U_HAND * 28.0 + v_fwd_rot * 28.0

    finger_rays = []
    for i_f, (wf, lf, sp) in enumerate(zip(f_widths, f_lengths, f_splays)):
        u_c = f_bounds[i_f] + wf * 0.5
        f_ax = U_HAND + v_fwd_rot * sp - (v_up_h * c_t + z_fwd_h * s_t) * 0.07
        f_ax /= np.linalg.norm(f_ax)
        finger_rays.append((WR_C + U_HAND * 76.0 - v_fwd_rot * u_c, f_ax, lf))

    L_up = float(np.linalg.norm(EL_C - SH_C))
    L_lo = float(np.linalg.norm(WR_C - EL_C))

    for vi, (x, y, z) in enumerate(pts_mm):
        gs = group_by_vert[vi]
        reg = primary_region(gs, y, x)
        regions.append(reg)
        ax = abs(x)
        s_right = x < 0.0
        o = 23 if s_right else 0

        if reg in ("head", "ear"):
            if y < 1326.0 and "ear" not in gs:
                d = blend(4, 5, smooth(1292.0, 1322.0, y))
            else:
                d = {5: 1.0}
        elif reg == "neck":
            d = blend(58, 4, smooth(1224.0, 1272.0, y)) if y < 1275.0 else blend(4, 5, smooth(1275.0, 1320.0, y))
        elif reg in ("torso", "pectoral_loop", "abdomen_loop", "navel_loop", "scapula_loop"):
            if y < 995.0:
                d = blend(1, 2, smooth(850.0, 955.0, y))
            elif y < 1105.0:
                d = blend(2, 3, smooth(995.0, 1100.0, y))
            else:
                d = blend(3, 58, smooth(1105.0, 1170.0, y))
        elif reg == "shoulder":
            # Blend smoothly from UpperChest (58) across clavicle/Shoulder (16/39) into UpperArm (17/40)
            w_sh = smooth(44.0, 112.0, ax)
            p_loc = np.array([ax, y, z])
            t_u = float(np.dot(p_loc - SH_C, U_UP))
            if t_u > -12.0 and ax > 112.0:
                d = blend(o + 16, o + 17, smooth(-12.0, 48.0, t_u))
            else:
                d = blend(58, o + 16, w_sh)
        elif reg == "arm":
            p_loc = np.array([ax, y, z])
            t_u = float(np.dot(p_loc - SH_C, U_UP))
            t_l = float(np.dot(p_loc - EL_C, U_LO))
            if t_l < -15.0:
                # Upper arm (Shoulder -> UpperArm -> Elbow)
                if t_u < 42.0:
                    d = blend(o + 16, o + 17, smooth(-10.0, 42.0, t_u))
                else:
                    d = blend(o + 17, o + 18, smooth(L_up - 38.0, L_up + 22.0, t_u))
            elif t_l < L_lo - 25.0:
                d = blend(o + 17, o + 18, smooth(-25.0, 32.0, t_l))
            else:
                d = blend(o + 18, o + 19, smooth(L_lo - 26.0, L_lo + 12.0, t_l))
        elif reg == "hand":
            p_loc = np.array([ax, y, z])
            t_l = float(np.dot(p_loc - EL_C, U_LO))
            d = blend(o + 18, o + 19, smooth(L_lo - 24.0, L_lo + 12.0, t_l))
        elif reg == "finger":
            p_loc = np.array([ax, y, z])
            d_hand = float(np.dot(p_loc - WR_C, U_HAND))
            # Classify thumb vs 4 fingers using nearest ray distance
            d_th = float(np.linalg.norm(np.cross(p_loc - th_base, u_th)))
            t_th = float(np.dot(p_loc - th_base, u_th))
            best_f = -1
            best_dist = d_th if (t_th > -8.0 and float(np.dot(p_loc - WR_C, v_fwd_rot)) > 14.0 and d_hand < 72.0) else 1e9
            for idx_f, (fb, fax, _) in enumerate(finger_rays):
                dist_f = float(np.linalg.norm(np.cross(p_loc - fb, fax)))
                if dist_f < best_dist:
                    best_dist = dist_f
                    best_f = idx_f
            if best_f == -1:
                # Thumb (o+19 Hand -> o+20..22 Thumb)
                if t_th < 18.0:
                    d = blend(o + 19, o + 20, smooth(0.0, 16.0, t_th))
                elif t_th < 36.0:
                    d = blend(o + 20, o + 21, smooth(18.0, 34.0, t_th))
                else:
                    d = blend(o + 21, o + 22, smooth(36.0, 50.0, t_th))
            else:
                fb, fax, lf = finger_rays[best_f]
                t_f = float(np.dot(p_loc - fb, fax)) / lf
                j0 = o + 23 + 3 * best_f
                if t_f < 0.28:
                    d = blend(o + 19, j0, smooth(0.0, 0.24, t_f))
                elif t_f < 0.56:
                    d = blend(j0, j0 + 1, smooth(0.28, 0.54, t_f))
                else:
                    d = blend(j0 + 1, j0 + 2, smooth(0.56, 0.80, t_f))
        elif reg in ("hip", "leg", "foot", "toe"):
            leg_base = 35 if s_right else 12
            if reg == "hip" and y >= 815.0:
                d = blend(1, leg_base, smooth(845.0, 755.0, y))
            elif y > 670.0:
                d = blend(1, leg_base, smooth(845.0, 755.0, y))
            elif y > 150.0:
                d = blend(leg_base, leg_base + 1, smooth(495.0, 400.0, y))
            elif reg == "toe" or z > 125.0:
                d = blend(leg_base + 2, leg_base + 3, smooth(122.0, 148.0, z))
            else:
                d = blend(leg_base + 1, leg_base + 2, smooth(118.0, 50.0, y))
        else:
            d = {1: 1.0}

        for bone_i, wt in d.items():
            w_dense[vi, bone_i] = wt

    j_idx = np.argsort(-w_dense, axis=1)[:, :4].astype(np.uint16)
    w_val = np.take_along_axis(w_dense, j_idx, axis=1).astype(np.float32)
    w_val /= np.maximum(1e-8, w_val.sum(axis=1, keepdims=True))
    j_idx[w_val == 0] = 0
    return j_idx, w_val, np.array(regions)


def targets_phase1(pts_mm: np.ndarray, regions: np.ndarray) -> list[np.ndarray]:
    """Compute 7 anatomical morph targets (in metres) around Phase 1's actual ~38° A-pose geometry."""
    x, y, z = pts_mm.T
    ax = np.abs(x)
    sx = np.sign(x)

    arm = np.isin(regions, ["arm", "hand", "finger"]) | ((regions == "shoulder") & (ax > 132.0))
    leg = np.isin(regions, ["leg", "hip"]) & (y < 782.0)
    neck = (regions == "neck") & (y >= 1228.0) & (y < 1312.0)
    core = np.isin(regions, ["torso", "hip", "shoulder"]) & ~(arm | leg)

    # Radial vector relative to local limb bone centerline (humerus / forearm)
    d = np.zeros((len(pts_mm), 3), dtype=float)
    # 1. Core torso & hip radial outward
    core_vec = np.c_[x, np.zeros(len(x)), z]
    core_vec /= np.maximum(20.0, np.linalg.norm(core_vec, axis=1))[:, None]
    d[core] = core_vec[core]

    # 2. Legs radial with medial thigh damping (prevents thigh crossing X=0 at Full-bodied!)
    dx_leg = x - sx * 72.0
    medial_damp = np.where(sx * dx_leg < 0, np.clip((ax - 4.0) / 38.0, 0.0, 1.0), 1.0)
    leg_vec = np.c_[dx_leg * medial_damp, np.zeros(len(x)), z]
    leg_vec /= np.maximum(20.0, np.linalg.norm(leg_vec, axis=1))[:, None]
    d[leg] = leg_vec[leg]

    # 3. Arms radial perpendicular to actual 38° A-pose upper-arm & forearm bones
    L_up = float(np.linalg.norm(EL_C - SH_C))
    for vi in np.where(arm)[0]:
        p_loc = np.array([ax[vi], y[vi], z[vi]])
        t_u = float(np.dot(p_loc - SH_C, U_UP))
        t_l = float(np.dot(p_loc - EL_C, U_LO))
        if t_u <= L_up:
            proj = SH_C + np.clip(t_u, 0.0, L_up) * U_UP
            ax_cur = U_UP
        else:
            proj = EL_C + max(0.0, t_l) * U_LO
            ax_cur = U_LO
        rad = p_loc - proj
        rad -= np.dot(rad, ax_cur) * ax_cur
        rnorm = max(12.0, float(np.linalg.norm(rad)))
        rad /= rnorm
        # Hand/finger keep uniform slender scaling so digits never inflate clumsily
        if regions[vi] in ("hand", "finger"):
            d[vi] = 0.0
        else:
            d[vi] = [sx[vi] * rad[0], rad[1], rad[2]]

    def g(h, w):
        return np.exp(-((y - h) / w) ** 2)

    # Distance along arm for upper-arm bicep vs forearm taper
    p_abs = np.c_[ax, y, z]
    t_arm = ((p_abs - SH_C) @ U_UP)
    upper_arm = np.exp(-((t_arm - 115.0) / 85.0) ** 2) + 0.65 * np.exp(-((t_arm - 310.0) / 75.0) ** 2)
    lower_leg = g(650.0, 130.0) + 0.68 * g(325.0, 98.0)

    mass = core * 14.0 + arm * 5.2 * upper_arm + leg * 7.2 * lower_leg
    muscle = core * g(1112.0, 90.0) * 9.0 + arm * 6.0 * upper_arm + leg * 8.2 * lower_leg

    # Smooth lateral shift across shoulders -> arms -> hands/fingers so wide presets carry arms cleanly without shear
    arm_carry = np.where(
        np.isin(regions, ["arm", "shoulder", "hand", "finger"]),
        np.clip((ax - 75.0) / 65.0, 0.0, 1.0),
        0.0,
    )
    arm_out_mass = np.c_[sx * arm_carry * 11.5, np.zeros((len(x), 2))]
    arm_out_chest = np.c_[sx * arm_carry * g(1112.0, 165.0) * 11.0, np.zeros((len(x), 2))]

    shoulder = np.c_[
        sx * (arm | core | np.isin(regions, ["hand", "finger"])) * np.clip((ax - 38.0) / 86.0, 0.0, 1.0) * np.exp(-((np.minimum(y, 1185.0) - 1185.0) / 170.0) ** 2) * 16.0,
        -3.5 * (arm | core).astype(float) * np.clip((ax - 80.0) / 60.0, 0.0, 1.0) * g(1190.0, 65.0),
        np.zeros(len(x)),
    ]
    chest = d * (core * g(1110.0, 90.0) * 18.0)[:, None] + arm_out_chest
    waist = d * (core * g(968.0, 72.0) * 18.5)[:, None]
    hip = d * ((core | leg) * g(826.0, 76.0) * 18.0)[:, None]

    # Radial neck thickness morph target (fades smoothly before jaw at y >= 1308 mm)
    neck_fade = np.clip((1310.0 - y) / 26.0, 0.0, 1.0) * np.clip((y - 1222.0) / 26.0, 0.0, 1.0)
    dn = np.c_[x, np.zeros(len(x)), z + 4.0]
    dn /= np.maximum(15.0, np.linalg.norm(dn, axis=1))[:, None]
    neck_thick = dn * ((neck | core) * neck_fade * 8.0)[:, None]

    return [
        a * 0.001
        for a in [
            d * mass[:, None] + arm_out_mass,
            d * muscle[:, None],
            shoulder,
            chest,
            waist,
            hip,
            neck_thick,
        ]
    ]
