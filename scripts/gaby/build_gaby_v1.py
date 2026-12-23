#!/usr/bin/env python3
"""
Gaby V1 — Complete Modular Production GLB Builder
==================================================
Foundation: assets/bodies/female/female_base_v2.glb (Canonical Anya V2, humanoid_v1, 62 joints)
Hair:       assets/hair/hair_gaby_half_tied_v1.glb (Approved simplified half-tied hair)

Generates standalone, modular, editable, rigged GLB assets under assets/gaby/:
  - upper_gaby_crop_tank_v1.glb
  - upper_gaby_oversized_jacket_v1.glb   (OPEN, asymmetric: LEFT shoulder exposed, RIGHT covered)
  - lower_gaby_wide_trousers_v1.glb      (Wide baggy mechanic trousers)
  - footwear_gaby_chunky_boots_v1.glb    (Thick-soled chunky boots, floor y=0.0)
  - accessory_gaby_goggles_v1.glb        (Resting on hair crown)
  - accessory_gaby_choker_v1.glb         (Neck band + metal buckle)
  - accessory_gaby_wristband_v1.glb      (Wrist cuff band — NOT a glove)
  - accessory_gaby_utility_belt_v1.glb   (Waist belt over trousers + buckle)
  - accessory_gaby_thigh_tool_pouch_v1.glb (Outer RIGHT thigh over wide trousers)
  - tool_gaby_wrench_v1.glb              (Open-ended wrench protruding from pouch)

Also generates:
  - review/original/v1/gaby_v1.glb       (Consolidated neutral rigged full-character GLB)
  - review/original/v1/build_stats.json  (Exact triangle counts, hashes, bounds, joint stats)
"""

import hashlib
import json
import math
import struct
import sys
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import numpy as np
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "anya"))
from glb import GLB  # noqa: E402

BODY_PATH = ROOT / "assets/bodies/female/female_base_v2.glb"
HAIR_PATH = ROOT / "assets/hair/hair_gaby_half_tied_v1.glb"
OUT_ASSETS = ROOT / "assets/gaby"
OUT_REVIEW = ROOT / "review/original/v1"

# ---------------------------------------------------------------------------
# Color palette (sRGB hex -> linear RGBA)
# ---------------------------------------------------------------------------
def hex_to_linear_rgba(h: str, alpha: float = 1.0) -> List[float]:
    h = h.lstrip("#")
    vals = []
    for i in (0, 2, 4):
        c = int(h[i:i+2], 16) / 255.0
        vals.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return [vals[0], vals[1], vals[2], alpha]

PALETTE = {
    "hair":           "#403733",
    "eyes":           "#B97835",
    "tank":           "#25242A",
    "jacket_outer":   "#D4C1B3",
    "jacket_lining":  "#D86D38",
    "jacket_trim":    "#38333A",
    "trousers":       "#302E35",
    "trousers_seam":  "#3D3A43",
    "leather":        "#29272B",
    "pouch":          "#454047",
    "boot_upper":     "#29282D",
    "boot_sole":      "#37353B",
    "metal":          "#C8CACF",
    "goggle_lens":    "#E9A13D",
}

def make_material(name: str, hex_color: str, roughness: float = 0.85, metallic: float = 0.0,
                  alpha: float = 1.0, double_sided: bool = True, blend: bool = False) -> dict:
    mat = {
        "name": name,
        "doubleSided": double_sided,
        "pbrMetallicRoughness": {
            "baseColorFactor": hex_to_linear_rgba(hex_color, alpha),
            "roughnessFactor": roughness,
            "metallicFactor": metallic,
        },
    }
    if blend or alpha < 1.0:
        mat["alphaMode"] = "BLEND"
    return mat

# ---------------------------------------------------------------------------
# Lightweight Mesh Prim Builder
# ---------------------------------------------------------------------------
class MeshPart:
    def __init__(self, material_name: str):
        self.material_name = material_name
        self.verts: List[np.ndarray] = []
        self.faces: List[np.ndarray] = []
        self.joints: List[np.ndarray] = []
        self.weights: List[np.ndarray] = []
        self.v_offset = 0

    def add(self, V: np.ndarray, F: np.ndarray, J: np.ndarray, W: np.ndarray):
        V = np.asarray(V, dtype=np.float32)
        F = np.asarray(F, dtype=np.uint32) + self.v_offset
        J = np.asarray(J, dtype=np.uint16)
        W = np.asarray(W, dtype=np.float32)
        # Normalize weights
        ws = W.sum(axis=1, keepdims=True)
        ws[ws < 1e-6] = 1.0
        W = W / ws
        self.verts.append(V)
        self.faces.append(F)
        self.joints.append(J)
        self.weights.append(W)
        self.v_offset += len(V)

    def build(self):
        V = np.vstack(self.verts).astype(np.float32)
        F = np.vstack(self.faces).astype(np.uint32)
        J = np.vstack(self.joints).astype(np.uint16)
        W = np.vstack(self.weights).astype(np.float32)
        N = compute_normals(V, F)
        return V, N, F, J, W

def compute_normals(V: np.ndarray, F: np.ndarray) -> np.ndarray:
    N = np.zeros_like(V, dtype=np.float32)
    v0 = V[F[:, 0]]
    v1 = V[F[:, 1]]
    v2 = V[F[:, 2]]
    fn = np.cross(v1 - v0, v2 - v0)
    np.add.at(N, F[:, 0], fn)
    np.add.at(N, F[:, 1], fn)
    np.add.at(N, F[:, 2], fn)
    lens = np.linalg.norm(N, axis=1, keepdims=True)
    lens[lens < 1e-8] = 1.0
    return (N / lens).astype(np.float32)

def triangulate_grid(nu: int, nv: int, wrap_u: bool = False, flip: bool = False) -> np.ndarray:
    faces = []
    u_count = nu if wrap_u else nu - 1
    for iv in range(nv - 1):
        for iu in range(u_count):
            iu2 = (iu + 1) % nu
            a = iv * nu + iu
            b = iv * nu + iu2
            c = (iv + 1) * nu + iu2
            d = (iv + 1) * nu + iu
            if flip:
                faces.append((a, c, b))
                faces.append((a, d, c))
            else:
                faces.append((a, b, c))
                faces.append((a, c, d))
    return np.array(faces, dtype=np.uint32)

def solidify_grid(outer_V: np.ndarray, nu: int, nv: int, thickness: float,
                  wrap_u: bool = False, cap_bottom: bool = True, cap_top: bool = True,
                  cap_sides: bool = False) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """
    Turns a (nv, nu, 3) grid into a closed watertight volumetric shell.
    Returns (V, F, outer_mask_bool).
    """
    pts_out = outer_V.reshape(-1, 3).astype(np.float32)
    f_out = triangulate_grid(nu, nv, wrap_u=wrap_u, flip=False)
    n_out = compute_normals(pts_out, f_out)
    pts_in = (pts_out - n_out * thickness).astype(np.float32)
    n = len(pts_out)
    f_in = triangulate_grid(nu, nv, wrap_u=wrap_u, flip=True) + n

    faces = [f_out, f_in]
    u_count = nu if wrap_u else nu - 1

    if cap_bottom:
        cf = []
        for iu in range(u_count):
            iu2 = (iu + 1) % nu
            a, b = iu, iu2
            c, d = iu2 + n, iu + n
            cf.append((a, c, b))
            cf.append((a, d, c))
        faces.append(np.array(cf, dtype=np.uint32))

    if cap_top:
        cf = []
        base = (nv - 1) * nu
        for iu in range(u_count):
            iu2 = (iu + 1) % nu
            a, b = base + iu, base + iu2
            c, d = base + iu2 + n, base + iu + n
            cf.append((a, b, c))
            cf.append((a, c, d))
        faces.append(np.array(cf, dtype=np.uint32))

    if cap_sides and not wrap_u:
        cf = []
        for iv in range(nv - 1):
            # u=0 edge
            a, b = iv * nu, (iv + 1) * nu
            c, d = b + n, a + n
            cf.append((a, c, b))
            cf.append((a, d, c))
            # u=nu-1 edge
            a, b = iv * nu + (nu - 1), (iv + 1) * nu + (nu - 1)
            c, d = b + n, a + n
            cf.append((a, b, c))
            cf.append((a, c, d))
        faces.append(np.array(cf, dtype=np.uint32))

    V = np.vstack([pts_out, pts_in])
    F = np.vstack(faces)
    outer_mask = np.zeros(len(V), dtype=bool)
    outer_mask[:n] = True
    return V, F, outer_mask

def make_box(center, size, rot=None, bevel_segs=0) -> Tuple[np.ndarray, np.ndarray]:
    cx, cy, cz = center
    sx, sy, sz = size[0] * 0.5, size[1] * 0.5, size[2] * 0.5
    corners = np.array([
        [-sx, -sy, -sz], [ sx, -sy, -sz], [ sx,  sy, -sz], [-sx,  sy, -sz],
        [-sx, -sy,  sz], [ sx, -sy,  sz], [ sx,  sy,  sz], [-sx,  sy,  sz],
    ], dtype=np.float32)
    if rot is not None:
        corners = corners @ rot.T
    corners += np.array([cx, cy, cz], dtype=np.float32)
    faces = np.array([
        [0, 2, 1], [0, 3, 2], # back
        [4, 5, 6], [4, 6, 7], # front
        [0, 1, 5], [0, 5, 4], # bottom
        [2, 3, 7], [2, 7, 6], # top
        [0, 4, 7], [0, 7, 3], # left
        [1, 2, 6], [1, 6, 5], # right
    ], dtype=np.uint32)
    return corners, faces

def make_rounded_box(center, size, radius=0.004, rot=None, n_sub=2) -> Tuple[np.ndarray, np.ndarray]:
    """Smooth beveled box using a subdivided cube pushed to a rounded-box SDF."""
    sx, sy, sz = size[0] * 0.5, size[1] * 0.5, size[2] * 0.5
    r = min(radius, sx * 0.45, sy * 0.45, sz * 0.45)
    verts = []
    faces = []
    dirs = [
        ([0, 0, 1],  [1, 0, 0],  [0, 1, 0]),
        ([0, 0, -1], [-1, 0, 0], [0, 1, 0]),
        ([1, 0, 0],  [0, 0, -1], [0, 1, 0]),
        ([-1, 0, 0], [0, 0, 1],  [0, 1, 0]),
        ([0, 1, 0],  [1, 0, 0],  [0, 0, -1]),
        ([0, -1, 0], [1, 0, 0],  [0, 0, 1]),
    ]
    n = n_sub + 1
    for normal, tangent, bitangent in dirs:
        base = len(verts)
        normal = np.array(normal, dtype=np.float32)
        tangent = np.array(tangent, dtype=np.float32)
        bitangent = np.array(bitangent, dtype=np.float32)
        for iv in range(n):
            v = -1.0 + 2.0 * iv / (n - 1)
            for iu in range(n):
                u = -1.0 + 2.0 * iu / (n - 1)
                p = normal + u * tangent + v * bitangent
                # Map cube point to rounded box
                px = p[0] * sx
                py = p[1] * sy
                pz = p[2] * sz
                ix = max(-sx + r, min(sx - r, px))
                iy = max(-sy + r, min(sy - r, py))
                iz = max(-sz + r, min(sz - r, pz))
                d = np.array([px - ix, py - iy, pz - iz], dtype=np.float32)
                dl = float(np.linalg.norm(d))
                if dl > 1e-6:
                    d = d / dl * r
                verts.append(np.array([ix, iy, iz], dtype=np.float32) + d)
        for iv in range(n - 1):
            for iu in range(n - 1):
                a = base + iv * n + iu
                b = base + iv * n + iu + 1
                c = base + (iv + 1) * n + iu + 1
                d = base + (iv + 1) * n + iu
                faces.append((a, b, c))
                faces.append((a, c, d))
    V = np.array(verts, dtype=np.float32)
    if rot is not None:
        V = V @ rot.T
    V += np.array(center, dtype=np.float32)
    return V, np.array(faces, dtype=np.uint32)

def make_tube(centers: np.ndarray, radii_a: np.ndarray, radii_b: np.ndarray,
              n_seg: int = 16, closed_ends: bool = True,
              axis_ref: Optional[np.ndarray] = None) -> Tuple[np.ndarray, np.ndarray]:
    """Lofts an elliptical tube along a 3D polyline `centers` (K, 3)."""
    K = len(centers)
    grid = np.zeros((K, n_seg, 3), dtype=np.float32)
    ref = np.array([0.0, 0.0, 1.0], dtype=np.float32) if axis_ref is None else axis_ref
    for k in range(K):
        if k == 0:
            tang = centers[1] - centers[0]
        elif k == K - 1:
            tang = centers[-1] - centers[-2]
        else:
            tang = centers[k + 1] - centers[k - 1]
        tl = float(np.linalg.norm(tang))
        tang = tang / (tl if tl > 1e-6 else 1.0)
        if abs(np.dot(tang, ref)) > 0.92:
            r2 = np.array([1.0, 0.0, 0.0], dtype=np.float32)
        else:
            r2 = ref
        u_ax = np.cross(r2, tang)
        u_ax /= np.linalg.norm(u_ax)
        v_ax = np.cross(tang, u_ax)
        for s in range(n_seg):
            ang = 2.0 * math.pi * s / n_seg
            grid[k, s] = centers[k] + math.cos(ang) * radii_a[k] * u_ax + math.sin(ang) * radii_b[k] * v_ax
    V = grid.reshape(-1, 3)
    F = triangulate_grid(n_seg, K, wrap_u=True, flip=False)
    if closed_ends:
        c0 = len(V); V = np.vstack([V, centers[0:1]])
        c1 = len(V); V = np.vstack([V, centers[-1:]])
        caps = []
        for s in range(n_seg):
            s2 = (s + 1) % n_seg
            caps.append((c0, s2, s))
            b = (K - 1) * n_seg
            caps.append((c1, b + s, b + s2))
        F = np.vstack([F, np.array(caps, dtype=np.uint32)])
    return V, F

def make_ring_band(center, rx: float, rz: float, width: float, thickness: float,
                   n_seg: int = 32, tilt_x: float = 0.0, tilt_z: float = 0.0,
                   n_h: int = 3, open_gap: float = 0.0) -> Tuple[np.ndarray, np.ndarray]:
    """Volumetric elliptical collar/belt/band centered at `center`."""
    cx, cy, cz = center
    rot = rot_euler(tilt_x, 0.0, tilt_z)
    wrap = open_gap <= 1e-6
    ang_start = open_gap * 0.5
    ang_end = 2.0 * math.pi - open_gap * 0.5
    grid = np.zeros((n_h, n_seg, 3), dtype=np.float32)
    for ih in range(n_h):
        yv = -0.5 * width + width * ih / (n_h - 1)
        for iseg in range(n_seg):
            t = iseg / (n_seg if wrap else (n_seg - 1))
            ang = ang_start + (ang_end - ang_start) * t
            # +Z forward when ang=0
            px = math.sin(ang) * rx
            pz = math.cos(ang) * rz
            grid[ih, iseg] = rot @ np.array([px, yv, pz], dtype=np.float32) + np.array([cx, cy, cz], dtype=np.float32)
    V, F, _ = solidify_grid(grid, n_seg, n_h, thickness, wrap_u=wrap,
                            cap_bottom=True, cap_top=True, cap_sides=not wrap)
    return V, F

def rot_euler(rx: float, ry: float, rz: float) -> np.ndarray:
    cx, sx = math.cos(rx), math.sin(rx)
    cy, sy = math.cos(ry), math.sin(ry)
    cz, sz = math.cos(rz), math.sin(rz)
    Rx = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]], dtype=np.float32)
    Ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]], dtype=np.float32)
    Rz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]], dtype=np.float32)
    return Rz @ Ry @ Rx

# ---------------------------------------------------------------------------
# Body Analyzer & Weight Transfer
# ---------------------------------------------------------------------------
class BodyRef:
    def __init__(self, body_path: Path):
        self.glb = GLB(body_path)
        self.g = self.glb.g
        prim = self.g["meshes"][0]["primitives"][0]
        self.V = self.glb.a[prim["attributes"]["POSITION"]].astype(np.float32)
        self.N = self.glb.a[prim["attributes"]["NORMAL"]].astype(np.float32)
        self.F = self.glb.a[prim["indices"]].reshape(-1, 3)
        self.J = self.glb.a[prim["attributes"]["JOINTS_0"]].astype(np.uint16)
        self.W = self.glb.a[prim["attributes"]["WEIGHTS_0"]].astype(np.float32)
        self.joint_nodes = list(self.glb.j)
        self.joint_names = [self.g["nodes"][ji]["name"] for ji in self.joint_nodes]
        self.name_to_idx = {n: i for i, n in enumerate(self.joint_names)}
        self.joint_pos = {n: self.glb.world[ji, :3, 3].copy().astype(np.float32)
                          for n, ji in zip(self.joint_names, self.joint_nodes)}
        self.tree = cKDTree(self.V)

    def rigid_weights(self, n_verts: int, bone_name: str):
        ji = self.name_to_idx[bone_name]
        J = np.zeros((n_verts, 4), dtype=np.uint16)
        W = np.zeros((n_verts, 4), dtype=np.float32)
        J[:, 0] = ji
        W[:, 0] = 1.0
        return J, W

    def blend_weights(self, n_verts: int, bone_weights: List[Tuple[str, float]]):
        J = np.zeros((n_verts, 4), dtype=np.uint16)
        W = np.zeros((n_verts, 4), dtype=np.float32)
        total = sum(w for _, w in bone_weights)
        for slot, (bname, w) in enumerate(bone_weights[:4]):
            J[:, slot] = self.name_to_idx[bname]
            W[:, slot] = w / total
        return J, W

    def transfer_weights(self, pts: np.ndarray, k: int = 8,
                         filter_fn=None, leg_side: Optional[str] = None):
        """Smooth k-NN inverse-distance skin weight transfer from canonical Anya V2."""
        dists, idxs = self.tree.query(pts, k=k)
        if k == 1:
            dists = dists[:, None]
            idxs = idxs[:, None]
        n = len(pts)
        out_J = np.zeros((n, 4), dtype=np.uint16)
        out_W = np.zeros((n, 4), dtype=np.float32)
        for i in range(n):
            acc: Dict[int, float] = {}
            for d, vi in zip(dists[i], idxs[i]):
                w_spatial = 1.0 / (float(d) + 0.008) ** 2
                for j, w in zip(self.J[vi], self.W[vi]):
                    if w <= 1e-4:
                        continue
                    jj = int(j)
                    bname = self.joint_names[jj]
                    if filter_fn and not filter_fn(bname):
                        continue
                    if leg_side == "left" and bname.startswith("Right"):
                        continue
                    if leg_side == "right" and bname.startswith("Left"):
                        continue
                    acc[jj] = acc.get(jj, 0.0) + float(w) * w_spatial
            if not acc:
                acc[self.name_to_idx["Hips"]] = 1.0
            top = sorted(acc.items(), key=lambda x: -x[1])[:4]
            s = sum(v for _, v in top)
            for slot, (jj, val) in enumerate(top):
                out_J[i, slot] = jj
                out_W[i, slot] = val / s
        return out_J, out_W

    def sample_ring_profile(self, y: float, half_band: float = 0.018,
                            x_min: float = -0.18, x_max: float = 0.18,
                            n_ang: int = 32, cx: float = 0.0, cz: float = 0.0,
                            default_rx: float = 0.08, default_rz: float = 0.065) -> np.ndarray:
        """
        Measures the radial body surface contour at height y in angular bins.
        angle 0 -> +Z (front), pi/2 -> +X (left), pi -> -Z (back), 3pi/2 -> -X (right).
        """
        m = (np.abs(self.V[:, 1] - y) < half_band) & (self.V[:, 0] >= x_min) & (self.V[:, 0] <= x_max)
        pts = self.V[m]
        radii = np.full(n_ang, -1.0, dtype=np.float32)
        if len(pts) > 6:
            dx = pts[:, 0] - cx
            dz = pts[:, 2] - cz
            angs = np.mod(np.arctan2(dx, dz), 2.0 * math.pi)
            rs = np.sqrt(dx * dx + dz * dz)
            bw = 2.0 * math.pi / n_ang
            for i in range(n_ang):
                a0 = i * bw
                diff = np.abs(((angs - a0 + math.pi) % (2.0 * math.pi)) - math.pi)
                sel = diff < bw * 1.15
                if sel.any():
                    radii[i] = float(np.percentile(rs[sel], 92))
        # Fill missing bins by circular interpolation from measured bins or ellipse fallback
        good = radii > 0
        if not good.any():
            angs_grid = np.linspace(0, 2.0 * math.pi, n_ang, endpoint=False)
            return np.sqrt((np.sin(angs_grid) * default_rx) ** 2 + (np.cos(angs_grid) * default_rz) ** 2)
        if not good.all():
            idx = np.arange(n_ang)
            ext_x = np.concatenate([idx[good] - n_ang, idx[good], idx[good] + n_ang])
            ext_y = np.concatenate([radii[good], radii[good], radii[good]])
            radii = np.interp(idx, ext_x, ext_y).astype(np.float32)
        # Mild circular smoothing
        k = np.array([0.2, 0.6, 0.2], dtype=np.float32)
        padded = np.concatenate([radii[-1:], radii, radii[:1]])
        radii = np.convolve(padded, k, mode="valid")
        return radii

# ---------------------------------------------------------------------------
# GLB Writer reusing Anya V2's exact 62-joint humanoid_v1 skeleton
# ---------------------------------------------------------------------------
def write_rigged_glb(out_path: Path, body_ref: BodyRef, parts: List[MeshPart],
                     materials: Dict[str, dict], mesh_name: str,
                     extras: Optional[dict] = None) -> dict:
    """
    Writes a standalone, self-contained GLB sharing Anya V2's exact 62-joint
    humanoid_v1 skeleton hierarchy and inverse bind matrices.
    """
    out_path.parent.mkdir(parents=True, exist_ok=True)
    # Deep copy skeleton nodes (nodes 0..61 from female_base_v2.glb)
    src_g = body_ref.g
    n_skel = len(body_ref.joint_nodes)
    # Build mapping from original node indices used in skeleton
    nodes = []
    for ji in range(n_skel):
        nd = dict(src_g["nodes"][ji])
        nd.pop("mesh", None)
        nd.pop("skin", None)
        if "children" in nd:
            nd["children"] = [c for c in nd["children"] if c < n_skel]
            if not nd["children"]:
                del nd["children"]
        nodes.append(nd)

    mesh_node_idx = len(nodes)
    nodes.append({
        "name": mesh_name,
        "mesh": 0,
        "skin": 0,
        **({"extras": extras} if extras else {}),
    })

    buf = bytearray()
    buffer_views = []
    accessors = []

    def append_bytes(raw: bytes, target=None) -> int:
        bv_idx = len(buffer_views)
        bv = {"buffer": 0, "byteOffset": len(buf), "byteLength": len(raw)}
        if target is not None:
            bv["target"] = target
        buffer_views.append(bv)
        buf.extend(raw)
        buf.extend(bytes(-len(buf) % 4))
        return bv_idx

    def add_accessor(arr: np.ndarray, comp_type: int, acc_type: str, target=None) -> int:
        bv_idx = append_bytes(arr.tobytes(), target=target)
        acc = {
            "bufferView": bv_idx,
            "componentType": comp_type,
            "count": int(len(arr)),
            "type": acc_type,
        }
        if acc_type == "VEC3":
            acc["min"] = [float(x) for x in arr.min(axis=0)]
            acc["max"] = [float(x) for x in arr.max(axis=0)]
        accessors.append(acc)
        return len(accessors) - 1

    # Inverse bind matrices copied verbatim from canonical Anya V2
    ibm_arr = body_ref.glb.a[body_ref.glb.ibm].astype(np.float32).reshape(-1, 16)
    ibm_acc = add_accessor(ibm_arr, 5126, "MAT4", target=None)

    mat_list = []
    mat_idx_map: Dict[str, int] = {}
    primitives = []
    total_v = 0
    total_t = 0
    bbox_min = np.array([1e9, 1e9, 1e9], dtype=np.float32)
    bbox_max = np.array([-1e9, -1e9, -1e9], dtype=np.float32)

    for part in parts:
        if not part.verts:
            continue
        V, N, F, J, W = part.build()
        if part.material_name not in mat_idx_map:
            mat_idx_map[part.material_name] = len(mat_list)
            mat_list.append(materials[part.material_name])
        pos_acc = add_accessor(V, 5126, "VEC3", target=34962)
        nrm_acc = add_accessor(N, 5126, "VEC3", target=34962)
        jnt_acc = add_accessor(J, 5123, "VEC4", target=34962)
        wgt_acc = add_accessor(W, 5126, "VEC4", target=34962)
        idx_arr = F.reshape(-1).astype(np.uint32)
        idx_acc = add_accessor(idx_arr, 5125, "SCALAR", target=34963)
        primitives.append({
            "attributes": {
                "POSITION": pos_acc,
                "NORMAL": nrm_acc,
                "JOINTS_0": jnt_acc,
                "WEIGHTS_0": wgt_acc,
            },
            "indices": idx_acc,
            "material": mat_idx_map[part.material_name],
        })
        total_v += len(V)
        total_t += len(F)
        bbox_min = np.minimum(bbox_min, V.min(axis=0))
        bbox_max = np.maximum(bbox_max, V.max(axis=0))

    gltf = {
        "asset": {"version": "2.0", "generator": "Morphora Gaby V1 Builder"},
        "scene": 0,
        "scenes": [{"name": mesh_name, "nodes": [0, mesh_node_idx]}],
        "nodes": nodes,
        "skins": [{
            "name": "humanoid_v1",
            "inverseBindMatrices": ibm_acc,
            "joints": list(body_ref.joint_nodes),
            "skeleton": 0,
        }],
        "meshes": [{"name": mesh_name, "primitives": primitives}],
        "materials": mat_list,
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(buf)}],
    }
    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    json_bytes += b" " * (-len(json_bytes) % 4)
    total_len = 12 + 8 + len(json_bytes) + 8 + len(buf)
    raw = (
        struct.pack("<4sII", b"glTF", 2, total_len)
        + struct.pack("<II", len(json_bytes), 0x4E4F534A)
        + json_bytes
        + struct.pack("<II", len(buf), 0x004E4942)
        + bytes(buf)
    )
    out_path.write_bytes(raw)
    sha = hashlib.sha256(raw).hexdigest()
    return {
        "file": str(out_path.relative_to(ROOT)),
        "sizeBytes": len(raw),
        "sha256": sha,
        "verts": int(total_v),
        "tris": int(total_t),
        "materials": len(mat_list),
        "primitives": len(primitives),
        "bboxMin": [round(float(x), 4) for x in bbox_min],
        "bboxMax": [round(float(x), 4) for x in bbox_max],
    }

# ---------------------------------------------------------------------------
# 1. Cropped Tank Top (upper_gaby_crop_tank_v1)
# ---------------------------------------------------------------------------
def build_crop_tank(body: BodyRef) -> Tuple[List[MeshPart], Dict[str, dict]]:
    tank = MeshPart("mat_gaby_tank")
    trim = MeshPart("mat_gaby_tank_trim")
    mats = {
        "mat_gaby_tank": make_material("mat_gaby_tank", PALETTE["tank"], roughness=0.88),
        "mat_gaby_tank_trim": make_material("mat_gaby_tank_trim", "#34323A", roughness=0.85),
    }

    # Main fitted torso panel from cropped midriff hem (y=0.988) to upper chest (y=1.168)
    nu, nv = 40, 12
    ys = np.linspace(0.988, 1.168, nv)
    grid = np.zeros((nv, nu, 3), dtype=np.float32)
    angs = np.linspace(0.0, 2.0 * math.pi, nu, endpoint=False)
    for iv, y in enumerate(ys):
        t = iv / (nv - 1)
        # Measure canonical torso cross section (exclude arms at |x| > 0.125 below 1.12)
        xmax = 0.125 if y < 1.135 else 0.140
        radii = body.sample_ring_profile(y, half_band=0.018, x_min=-xmax, x_max=xmax, n_ang=nu,
                                         default_rx=0.105, default_rz=0.074)
        # Gentle chest bridging so fabric doesn't cling vacuum-sealed over center chest
        for iu, ang in enumerate(angs):
            r = radii[iu]
            # Slight front ease
            front = max(0.0, math.cos(ang))
            ease = 0.0055 + 0.004 * front * math.exp(-((y - 1.09) / 0.055) ** 2)
            # Scoop neckline dip in front near top row, slightly higher in back
            y_adj = y
            if iv >= nv - 3:
                w = (iv - (nv - 4)) / 3.0
                dip = 0.042 * (front ** 2) + 0.018 * (max(0.0, -math.cos(ang)) ** 2)
                # Armhole dip at sides (|sin(ang)| close to 1)
                side = abs(math.sin(ang))
                arm_dip = 0.030 * (side ** 3)
                y_adj = y - w * max(dip, arm_dip)
            # Slight bottom rib cinch — keep generous clearance so skin never pokes through hem
            if iv == 0:
                ease = 0.0085
            grid[iv, iu] = [math.sin(ang) * (r + ease), y_adj, math.cos(ang) * (r + ease)]

    # Soften front center valley slightly (athletic fabric bridge)
    for iv in range(nv):
        for iu, ang in enumerate(angs):
            if math.cos(ang) > 0.65 and 1.06 < ys[iv] < 1.14:
                prev_iu = (iu - 1) % nu
                next_iu = (iu + 1) % nu
                z_avg = 0.5 * (grid[iv, prev_iu, 2] + grid[iv, next_iu, 2])
                if grid[iv, iu, 2] < z_avg:
                    grid[iv, iu, 2] = 0.45 * grid[iv, iu, 2] + 0.55 * z_avg

    V, F, _ = solidify_grid(grid, nu, nv, thickness=0.0028, wrap_u=True, cap_bottom=True, cap_top=True)
    J, W = body.transfer_weights(V, k=6, filter_fn=lambda b: b in ("Hips", "Spine", "Chest", "UpperChest", "LeftShoulder", "RightShoulder"))
    tank.add(V, F, J, W)

    # Shoulder straps (left & right) curving cleanly over shoulders with outward skin clearance
    for side in (-1.0, 1.0):
        # Arc over shoulder peak at x = ±0.068
        s_nv, s_nu = 16, 7
        s_grid = np.zeros((s_nv, s_nu, 3), dtype=np.float32)
        for iv in range(s_nv):
            u = iv / (s_nv - 1) # 0=front chest, 0.5=shoulder top, 1=back
            theta = u * math.pi
            y = 1.132 + 0.094 * math.sin(theta)
            # Clear back shoulder blade (negative Z) cleanly so strap never slices through skin
            z = 0.068 * math.cos(theta) - 0.010 * math.sin(theta) - 0.008 * (u ** 1.6)
            # Slight inward pull at back for athletic cut
            cx = side * (0.068 - 0.008 * (u ** 1.4))
            width = 0.022 - 0.003 * math.sin(theta)
            for iu in range(s_nu):
                frac = -0.5 + iu / (s_nu - 1)
                x = cx + frac * width
                # Slight arch outward on top
                s_grid[iv, iu] = [x, y + 0.004 * (1.0 - 4.0 * frac * frac), z]
        sV, sF, _ = solidify_grid(s_grid, s_nu, s_nv, thickness=0.0032, wrap_u=False,
                                  cap_bottom=True, cap_top=True, cap_sides=True)
        sJ, sW = body.transfer_weights(sV, k=6, filter_fn=lambda b: b in ("Chest", "UpperChest", "Neck", "LeftShoulder", "RightShoulder"))
        tank.add(sV, sF, sJ, sW)

    # Cropped elastic hem band at bottom (clear of midriff skin)
    h_radii = body.sample_ring_profile(0.988, half_band=0.015, x_min=-0.12, x_max=0.12, n_ang=32)
    h_grid = np.zeros((3, 32, 3), dtype=np.float32)
    h_angs = np.linspace(0.0, 2.0 * math.pi, 32, endpoint=False)
    for ih, dy in enumerate((-0.008, 0.0, 0.008)):
        for ia, ang in enumerate(h_angs):
            r = h_radii[ia] + 0.0092
            h_grid[ih, ia] = [math.sin(ang) * r, 0.988 + dy, math.cos(ang) * r]
    hV, hF, _ = solidify_grid(h_grid, 32, 3, thickness=0.0032, wrap_u=True, cap_bottom=True, cap_top=True)
    hJ, hW = body.transfer_weights(hV, k=6, filter_fn=lambda b: b in ("Hips", "Spine", "Chest"))
    trim.add(hV, hF, hJ, hW)

    return [tank, trim], mats

# ---------------------------------------------------------------------------
# 2. Oversized Asymmetric Jacket (upper_gaby_oversized_jacket_v1)
#    MANDATORY: OPEN front, LEFT shoulder (+X) SLIPPED OFF, RIGHT shoulder (-X) COVERED
# ---------------------------------------------------------------------------
def build_oversized_jacket(body: BodyRef) -> Tuple[List[MeshPart], Dict[str, dict]]:
    outer = MeshPart("mat_gaby_jacket_outer")
    lining = MeshPart("mat_gaby_jacket_lining")
    trim = MeshPart("mat_gaby_jacket_trim")
    hardware = MeshPart("mat_gaby_hardware")

    mats = {
        "mat_gaby_jacket_outer":  make_material("mat_gaby_jacket_outer",  PALETTE["jacket_outer"],  roughness=0.82),
        "mat_gaby_jacket_lining": make_material("mat_gaby_jacket_lining", PALETTE["jacket_lining"], roughness=0.80),
        "mat_gaby_jacket_trim":   make_material("mat_gaby_jacket_trim",   PALETTE["jacket_trim"],   roughness=0.86),
        "mat_gaby_hardware":      make_material("mat_gaby_hardware",      PALETTE["metal"],         roughness=0.35, metallic=0.55),
    }

    # --- Torso body shell: open front, asymmetric top edge! ---
    # u goes from RIGHT front opening (ang = +0.42 rad? No: +Z is front, +X is LEFT, -X is RIGHT)
    # Right front edge: ang = -0.34 rad; sweeps around RIGHT side (-pi/2), BACK (pi), LEFT side (+pi/2) to LEFT front edge (+0.40 rad)
    # Going clockwise in (ang) from +0.40 -> +2*pi - 0.34 (which is 0.40 .. 5.94 rad!)
    nu, nv = 36, 12
    ang_start = 0.44   # Left (+X) front opening edge (slightly wider open because slipped off left shoulder!)
    ang_end = 2.0 * math.pi - 0.34  # Right (-X) front opening edge
    angs = np.linspace(ang_start, ang_end, nu)

    grid_out = np.zeros((nv, nu, 3), dtype=np.float32)
    grid_in = np.zeros((nv, nu, 3), dtype=np.float32)
    wall_t = 0.0055

    for iu, ang in enumerate(angs):
        # x_dir = sin(ang): >0 on LEFT (+X, EXPOSED shoulder), <0 on RIGHT (-X, COVERED shoulder)
        x_dir = math.sin(ang)
        z_dir = math.cos(ang)
        # Asymmetric top height:
        #   RIGHT shoulder (x_dir < 0): stays high at y_top = 1.215 (covered!)
        #   LEFT shoulder  (x_dir > 0): drops cleanly to y_top = 1.112 (exposed shoulder & tank strap!)
        # Smooth transition across upper back and front
        left_blend = 0.5 * (1.0 + math.tanh(x_dir * 2.4))
        # Also keep collar slightly higher at center-back-right
        back_boost = 0.016 * max(0.0, -z_dir) * (1.0 - 0.7 * left_blend)
        y_top = (1.212 * (1.0 - left_blend) + 1.110 * left_blend) + back_boost
        y_bot = 0.960 - 0.012 * left_blend  # relaxed slightly lower droop on slipped-off left side

        for iv in range(nv):
            tv = iv / (nv - 1)
            y = y_bot + (y_top - y_bot) * tv
            # Generous oversized jacket volume around torso (never shrinkwrapped!)
            rx = 0.148 + 0.018 * math.sin(tv * math.pi) + 0.012 * (1.0 - tv)
            rz = 0.114 + 0.018 * math.sin(tv * math.pi) + 0.008 * max(0.0, -z_dir)
            # Extra drape flare on slipped-off left side + subtle broad vertical folds
            fold = 0.006 * math.sin(ang * 5.0 + tv * 1.4) * (1.0 - 0.4 * tv)
            drape_shift_x = 0.014 * left_blend * (0.4 + 0.6 * tv)
            # Soft back blouse puff
            back_puff = 0.022 * max(0.0, -z_dir) * math.sin(tv * math.pi * 0.9)
            # Slight lapel flare at open front edges
            edge_dist = min(iu, nu - 1 - iu) / 4.0
            lapel_flare = 0.012 * max(0.0, 1.0 - edge_dist) * (0.3 + 0.7 * tv)

            r_x = rx + fold + lapel_flare
            r_z = rz + fold + back_puff + lapel_flare
            px = x_dir * r_x + drape_shift_x
            pz = z_dir * r_z
            grid_out[iv, iu] = [px, y, pz]
            # Interior lining surface offset inward
            n_dir = np.array([x_dir, 0.0, z_dir], dtype=np.float32)
            n_dir /= max(1e-6, float(np.linalg.norm(n_dir)))
            grid_in[iv, iu] = grid_out[iv, iu] - n_dir * wall_t

    # Build separate OUTER and LINING meshes so burnt-orange lining is unmistakably visible!
    f_out = triangulate_grid(nu, nv, wrap_u=False, flip=False)
    V_out = grid_out.reshape(-1, 3)
    f_in = triangulate_grid(nu, nv, wrap_u=False, flip=True)
    V_in = grid_in.reshape(-1, 3)

    # Cap front opening edges, bottom hem, and top collar seam using trim/lining
    def add_edge_strip(p_outer, p_inner, mat_part: MeshPart):
        k = len(p_outer)
        sv = np.vstack([p_outer, p_inner])
        sf = []
        for i in range(k - 1):
            a, b = i, i + 1
            c, d = i + 1 + k, i + k
            sf.append((a, b, c))
            sf.append((a, c, d))
        sf = np.array(sf, dtype=np.uint32)
        sj, sw = body.transfer_weights(sv, k=6, filter_fn=lambda b: b in ("Hips", "Spine", "Chest", "UpperChest", "LeftShoulder", "RightShoulder"))
        mat_part.add(sv, sf, sj, sw)

    J_out, W_out = body.transfer_weights(V_out, k=6, filter_fn=lambda b: b in ("Hips", "Spine", "Chest", "UpperChest", "LeftShoulder", "RightShoulder"))
    outer.add(V_out, f_out, J_out, W_out)

    J_in, W_in = body.transfer_weights(V_in, k=6, filter_fn=lambda b: b in ("Hips", "Spine", "Chest", "UpperChest", "LeftShoulder", "RightShoulder"))
    lining.add(V_in, f_in, J_in, W_in)

    # Folded-back orange lining strips along both open front lapels (visible front & 3/4!)
    add_edge_strip(grid_out[:, 0], grid_in[:, 0], lining)
    add_edge_strip(grid_in[:, -1], grid_out[:, -1], lining)
    # Visible collar/facing roll along the top edge (burnt orange/dark trim)
    add_edge_strip(grid_out[-1, :], grid_in[-1, :], trim)
    add_edge_strip(grid_in[0, :], grid_out[0, :], trim)

    # Structured dark charcoal rib hem band along open bottom edge
    hem_grid = np.zeros((3, nu, 3), dtype=np.float32)
    for ih, dy in enumerate((-0.022, -0.011, 0.002)):
        for iu in range(nu):
            p = grid_out[0, iu]
            hem_grid[ih, iu] = [p[0] * 0.96, p[1] + dy, p[2] * 0.96]
    hV, hF, _ = solidify_grid(hem_grid, nu, 3, thickness=0.008, wrap_u=False,
                              cap_bottom=True, cap_top=True, cap_sides=True)
    hJ, hW = body.transfer_weights(hV, k=6, filter_fn=lambda b: b in ("Hips", "Spine", "Chest"))
    trim.add(hV, hF, hJ, hW)

    # Folded collar band spanning FULL edge-to-edge neckline (no gaps at front opening!)
    col_nu = nu
    col_grid = np.zeros((3, col_nu, 3), dtype=np.float32)
    for iu, ang in enumerate(angs):
        base_p = grid_out[-1, iu]
        left_blend = 0.5 * (1.0 + math.tanh(math.sin(ang) * 2.4))
        # Taper smoothly down near front opening ends so right collarbone doesn't stick up square
        edge_taper = min(1.0, min(iu, col_nu - 1 - iu) / 4.0)
        ch = (0.024 * (1.0 - 0.50 * left_blend) + 0.010) * (0.45 + 0.55 * edge_taper)
        out_dir = np.array([math.sin(ang), 0.12, math.cos(ang)], dtype=np.float32)
        out_dir /= np.linalg.norm(out_dir)
        for ih in range(3):
            t = ih / 2.0
            col_grid[ih, iu] = base_p + np.array([0.0, t * ch - 0.004, 0.0], dtype=np.float32) + out_dir * (0.005 * t)
    cV, cF, _ = solidify_grid(col_grid, col_nu, 3, thickness=0.009, wrap_u=False,
                              cap_bottom=True, cap_top=True, cap_sides=True)
    cJ, cW = body.transfer_weights(cV, k=6, filter_fn=lambda b: b in ("Chest", "UpperChest", "LeftShoulder", "RightShoulder"))
    trim.add(cV, cF, cJ, cW)

    # --- Oversized sleeves (left & right) ---
    for side_name, is_left in (("right", False), ("left", True)):
        sign = 1.0 if is_left else -1.0
        j_ua = body.joint_pos["LeftUpperArm" if is_left else "RightUpperArm"]
        j_la = body.joint_pos["LeftLowerArm" if is_left else "RightLowerArm"]
        j_ha = body.joint_pos["LeftHand" if is_left else "RightHand"]

        # Start slightly INSIDE torso side (overlapping cleanly so ZERO armhole gap exists!)
        j_root = j_ua + np.array([-sign * 0.032, 0.004, 0.0], dtype=np.float32)

        # Build sleeve path following arm bone from embedded shoulder root to near wrist
        pts = []
        r_a = []
        r_b = []
        n_rings = 14
        for i in range(n_rings):
            t = i / (n_rings - 1)
            if t < 0.52:
                f = t / 0.52
                p = j_root * (1.0 - f) + j_la * f
            else:
                f = (t - 0.52) / 0.48
                # Stop at 0.78 of forearm so bare wrist + wristband are clearly visible!
                p = j_la * (1.0 - f * 0.78) + j_ha * (f * 0.78)
            # On slipped-off LEFT shoulder (+X), shift sleeve opening slightly lower while keeping root sealed!
            if is_left:
                p = p + np.array([0.004 * (1.0 - t), -0.044 * ((1.0 - t) ** 1.5), -0.004], dtype=np.float32)
            else:
                # Covered RIGHT shoulder sits naturally over shoulder joint without square overhang
                p = p + np.array([0.004 * (1.0 - t), -0.004 * ((1.0 - t) ** 1.6), -0.004], dtype=np.float32)
            # Gravity droop & oversized puffed elbow gather
            shoulder_taper = 0.86 + 0.14 * math.sin(min(1.0, t * 2.2) * math.pi * 0.5) if t < 0.25 else 1.0
            blouse = 0.016 * math.sin(t * math.pi)
            gather = 0.006 * math.sin(t * math.pi * 4.0) * (0.25 + 0.75 * t)
            rad_main = (0.064 - 0.015 * (t ** 1.4) + blouse + gather) * shoulder_taper
            rad_vert = rad_main * 1.05
            # Pull sleeve bottom slightly down under gravity
            p = p + np.array([0.0, -0.010 * math.sin(t * math.pi), 0.0], dtype=np.float32)
            pts.append(p)
            r_a.append(rad_main)
            r_b.append(rad_vert)

        pts_arr = np.array(pts, dtype=np.float32)
        sV, sF = make_tube(pts_arr, np.array(r_a, dtype=np.float32), np.array(r_b, dtype=np.float32),
                           n_seg=16, closed_ends=True, axis_ref=np.array([0.0, 0.0, 1.0], dtype=np.float32))
        bone_filter = (lambda b: b in ("LeftUpperArm", "LeftLowerArm", "LeftShoulder", "UpperChest")) if is_left \
            else (lambda b: b in ("RightUpperArm", "RightLowerArm", "RightShoulder", "UpperChest"))
        sJ, sW = body.transfer_weights(sV, k=6, filter_fn=bone_filter)
        outer.add(sV, sF, sJ, sW)

        # Interior orange sleeve lining at cuff opening
        n_seg = 16
        ring_v_count = n_rings * n_seg
        inV = sV[:ring_v_count].copy()
        ring_f_count = (n_rings - 1) * n_seg * 2
        inF = sF[:ring_f_count, [0, 2, 1]].copy()
        # Slightly shrink radially toward local ring center
        for ir in range(n_rings):
            sl = slice(ir * n_seg, (ir + 1) * n_seg)
            c = pts_arr[ir]
            inV[sl] = c + (inV[sl] - c) * 0.90
        lining.add(inV, inF, sJ[:ring_v_count], sW[:ring_v_count])

        # Dark charcoal cuff band around sleeve end (solid capped ring!)
        p_end = pts_arr[-1]
        d_end = pts_arr[-1] - pts_arr[-2]
        d_end /= np.linalg.norm(d_end)
        cuff_pts = np.array([p_end - d_end * 0.022, p_end + d_end * 0.008], dtype=np.float32)
        cuff_ra = np.array([r_a[-1] * 0.88, r_a[-1] * 0.82], dtype=np.float32)
        cuff_rb = np.array([r_b[-1] * 0.88, r_b[-1] * 0.82], dtype=np.float32)
        cfV, cfF = make_tube(cuff_pts, cuff_ra, cuff_rb, n_seg=16, closed_ends=False)
        cf_n = compute_normals(cfV, cfF)
        cfV_in = cfV - cf_n * 0.006
        n_cf = len(cfV)
        c_caps = []
        for s in range(16):
            s2 = (s + 1) % 16
            # proximal ring (0..15)
            c_caps.append((s, s2 + n_cf, s2))
            c_caps.append((s, s + n_cf, s2 + n_cf))
            # distal ring (16..31)
            b = 16
            c_caps.append((b + s, b + s2, b + s2 + n_cf))
            c_caps.append((b + s, b + s2 + n_cf, b + s + n_cf))
        cfV_all = np.vstack([cfV, cfV_in])
        cfF_all = np.vstack([cfF, cfF[:, [0, 2, 1]] + n_cf, np.array(c_caps, dtype=np.uint32)])
        cfJ, cfW = body.rigid_weights(len(cfV_all), "LeftLowerArm" if is_left else "RightLowerArm")
        trim.add(cfV_all, cfF_all, cfJ, cfW)

        # Small hardware zipper / pocket tab on upper sleeve
        tab_c = pts_arr[4] + np.array([sign * 0.004, 0.015, r_a[4] * 0.95], dtype=np.float32)
        tV, tF = make_rounded_box(tab_c, (0.018, 0.044, 0.010), radius=0.002, n_sub=1)
        tJ, tW = body.rigid_weights(len(tV), "LeftUpperArm" if is_left else "RightUpperArm")
        trim.add(tV, tF, tJ, tW)
        zV, zF = make_box(tab_c + np.array([0.0, 0.0, 0.006], dtype=np.float32), (0.006, 0.032, 0.003))
        zJ, zW = body.rigid_weights(len(zV), "LeftUpperArm" if is_left else "RightUpperArm")
        hardware.add(zV, zF, zJ, zW)

    # Front open zipper trim strips along both front lapel edges
    for edge_iu in (0, nu - 1):
        pts_z = grid_out[1:-1, edge_iu]
        z_ra = np.full(len(pts_z), 0.0045, dtype=np.float32)
        zV, zF = make_tube(pts_z, z_ra, z_ra, n_seg=6, closed_ends=True)
        zJ, zW = body.transfer_weights(zV, k=4, filter_fn=lambda b: b in ("Hips", "Spine", "Chest", "UpperChest"))
        hardware.add(zV, zF, zJ, zW)

    # Subtle removable gear emblem cleanly proud of the outer upper-back surface
    back_row = grid_out[6, nu // 2]
    em_c = np.array([0.0, 1.080, float(min(back_row[2], -0.145)) - 0.008], dtype=np.float32)
    # Outer gear ring
    g_n = 16
    gV_list, gF_list = [], []
    r_in, r_out = 0.025, 0.039
    for i in range(g_n):
        a0 = 2.0 * math.pi * i / g_n
        tooth = 0.009 if i % 2 == 0 else 0.0
        v_c = em_c + np.array([math.sin(a0) * (r_out + tooth * 0.5), math.cos(a0) * (r_out + tooth * 0.5), 0.0], dtype=np.float32)
        bv, bf = make_box(v_c, (0.011, 0.012, 0.006), rot=rot_euler(0, 0, -a0))
        gF_list.append(bf + sum(len(x) for x in gV_list))
        gV_list.append(bv)
    gV = np.vstack(gV_list)
    gF = np.vstack(gF_list)
    gJ, gW = body.rigid_weights(len(gV), "UpperChest")
    trim.add(gV, gF, gJ, gW)

    ringV, ringF = make_ring_band(em_c, r_in + 0.005, r_in + 0.005, width=0.006, thickness=0.007, n_seg=22, tilt_x=math.pi * 0.5)
    ringJ, ringW = body.rigid_weights(len(ringV), "UpperChest")
    trim.add(ringV, ringF, ringJ, ringW)

    return [outer, lining, trim, hardware], mats

# ---------------------------------------------------------------------------
# 3. Wide Baggy Mechanic Trousers (lower_gaby_wide_trousers_v1)
# ---------------------------------------------------------------------------
def build_wide_trousers(body: BodyRef) -> Tuple[List[MeshPart], Dict[str, dict]]:
    main = MeshPart("mat_gaby_trousers")
    seam = MeshPart("mat_gaby_trousers_seam")
    mats = {
        "mat_gaby_trousers":      make_material("mat_gaby_trousers",      PALETTE["trousers"],      roughness=0.88),
        "mat_gaby_trousers_seam": make_material("mat_gaby_trousers_seam", PALETTE["trousers_seam"], roughness=0.86),
    }

    # Pelvis / waistband section: y=0.775 -> y=0.885
    nu_w, nv_w = 36, 7
    ys_w = np.linspace(0.775, 0.885, nv_w)
    w_grid = np.zeros((nv_w, nu_w, 3), dtype=np.float32)
    angs_w = np.linspace(0.0, 2.0 * math.pi, nu_w, endpoint=False)
    for iv, y in enumerate(ys_w):
        t = iv / (nv_w - 1)
        radii = body.sample_ring_profile(y, half_band=0.02, x_min=-0.16, x_max=0.16, n_ang=nu_w,
                                         default_rx=0.125, default_rz=0.090)
        for iu, ang in enumerate(angs_w):
            # Fitted waistband at top, relaxing outward over hips
            ease = 0.011 + 0.022 * (1.0 - t)
            r = radii[iu] + ease
            w_grid[iv, iu] = [math.sin(ang) * r, y, math.cos(ang) * r]
    wV, wF, _ = solidify_grid(w_grid, nu_w, nv_w, thickness=0.004, wrap_u=True, cap_bottom=True, cap_top=True)
    wJ, wW = body.transfer_weights(wV, k=6, filter_fn=lambda b: b in ("Hips", "Spine", "LeftUpperLeg", "RightUpperLeg"))
    main.add(wV, wF, wJ, wW)

    # Solid crotch gusset bridge sealing the inner-thigh / under-pelvis gap during Sprint/Jump
    gus_V, gus_F = make_rounded_box((0.0, 0.742, -0.004), (0.145, 0.145, 0.185), radius=0.032, n_sub=2)
    gus_J, gus_W = body.transfer_weights(gus_V, k=6, filter_fn=lambda b: b in ("Hips", "LeftUpperLeg", "RightUpperLeg"))
    main.add(gus_V, gus_F, gus_J, gus_W)

    # Wide baggy trouser legs (left & right completely independent!)
    for leg_name, is_left in (("left", True), ("right", False)):
        sign = 1.0 if is_left else -1.0
        cx_base = sign * 0.074
        nu_l, nv_l = 24, 18
        ys_l = np.linspace(0.155, 0.805, nv_l)
        l_grid = np.zeros((nv_l, nu_l, 3), dtype=np.float32)
        angs_l = np.linspace(0.0, 2.0 * math.pi, nu_l, endpoint=False)
        for iv, y in enumerate(ys_l):
            t = iv / (nv_l - 1) # 0=ankle cuff, 1=upper thigh/hip
            # Wide baggy silhouette!
            #   y=0.155 (gathered cuff over boot): r ~ 0.068
            #   y=0.34  (wide baggy lower leg):    r ~ 0.106
            #   y=0.52  (wide knee):               r ~ 0.098
            #   y=0.72  (relaxed thigh):           r ~ 0.095
            if t < 0.10:
                f = t / 0.10
                rx = 0.066 + 0.032 * math.sin(f * math.pi * 0.5)
                rz = 0.068 + 0.030 * math.sin(f * math.pi * 0.5)
            else:
                f = (t - 0.10) / 0.90
                baggy = 0.018 * math.sin((1.0 - f) * math.pi * 1.1)
                rx = 0.088 + 0.008 * f + baggy
                rz = 0.092 + 0.006 * f + baggy
            # Slight outward leg bow for relaxed wide-stance mechanic silhouette
            cx = cx_base + sign * (0.010 + 0.008 * (1.0 - t))
            cz = 0.002 + 0.008 * math.sin(t * math.pi)
            for iu, ang in enumerate(angs_l):
                # Controlled broad folds (NOT high-frequency noise!)
                fold = 0.005 * math.sin(ang * 4.0 + t * 5.0 * sign) * (1.0 - 0.5 * t)
                if t < 0.18:
                    fold += 0.004 * math.sin(ang * 6.0)
                px = cx + math.sin(ang) * (rx + fold)
                pz = cz + math.cos(ang) * (rz + fold)
                # Keep inner thigh seam from crossing midline x=0 awkwardly
                if is_left and px < 0.003:
                    px = 0.003
                if not is_left and px > -0.003:
                    px = -0.003
                l_grid[iv, iu] = [px, y, pz]
        lV, lF, _ = solidify_grid(l_grid, nu_l, nv_l, thickness=0.0035, wrap_u=True, cap_bottom=True, cap_top=True)
        lJ, lW = body.transfer_weights(lV, k=6, leg_side=leg_name,
                                       filter_fn=lambda b: b in ("Hips", "LeftUpperLeg", "LeftLowerLeg", "LeftFoot",
                                                                 "RightUpperLeg", "RightLowerLeg", "RightFoot"))
        main.add(lV, lF, lJ, lW)

        # Cargo pocket on outer leg (opposite side of tool pouch is subtle flat pocket; right side sits under/beside pouch)
        pk_c = np.array([cx_base + sign * 0.098, 0.455, 0.008], dtype=np.float32)
        pkV, pkF = make_rounded_box(pk_c, (0.022, 0.125, 0.088), radius=0.005, n_sub=2)
        pkJ, pkW = body.rigid_weights(len(pkV), "LeftUpperLeg" if is_left else "RightUpperLeg")
        seam.add(pkV, pkF, pkJ, pkW)
        flV, flF = make_rounded_box(pk_c + np.array([sign * 0.004, 0.056, 0.0], dtype=np.float32),
                                    (0.024, 0.024, 0.092), radius=0.003, n_sub=1)
        flJ, flW = body.rigid_weights(len(flV), "LeftUpperLeg" if is_left else "RightUpperLeg")
        seam.add(flV, flF, flJ, flW)

        # Elastic ankle cuff ring sitting over boot shaft
        ckV, ckF = make_ring_band((cx_base + sign * 0.016, 0.155, 0.002), 0.068, 0.070,
                                  width=0.024, thickness=0.005, n_seg=22, n_h=2)
        ckJ, ckW = body.rigid_weights(len(ckV), "LeftLowerLeg" if is_left else "RightLowerLeg")
        seam.add(ckV, ckF, ckJ, ckW)

    return [main, seam], mats

# ---------------------------------------------------------------------------
# 4. Chunky Thick-Soled Mechanic Boots (footwear_gaby_chunky_boots_v1)
# ---------------------------------------------------------------------------
def build_chunky_boots(body: BodyRef) -> Tuple[List[MeshPart], Dict[str, dict]]:
    upper = MeshPart("mat_gaby_boot_upper")
    sole = MeshPart("mat_gaby_boot_sole")
    metal = MeshPart("mat_gaby_hardware")

    mats = {
        "mat_gaby_boot_upper": make_material("mat_gaby_boot_upper", PALETTE["boot_upper"], roughness=0.72),
        "mat_gaby_boot_sole":  make_material("mat_gaby_boot_sole",  PALETTE["boot_sole"],  roughness=0.92),
        "mat_gaby_hardware":   make_material("mat_gaby_hardware",   PALETTE["metal"],      roughness=0.32, metallic=0.55),
    }

    for leg_name, is_left in (("left", True), ("right", False)):
        sign = 1.0 if is_left else -1.0
        cx = sign * 0.071
        foot_bone = "LeftFoot" if is_left else "RightFoot"
        toe_bone = "LeftToes" if is_left else "RightToes"
        shin_bone = "LeftLowerLeg" if is_left else "RightLowerLeg"

        # --- Thick platform rubber sole resting flush on y=0.000 ---
        # Footprint runs z=-0.055 (heel) to z=+0.205 (chunky rounded toe)
        n_ang = 24
        sole_grid = np.zeros((3, n_ang, 3), dtype=np.float32)
        angs = np.linspace(0.0, 2.0 * math.pi, n_ang, endpoint=False)
        for ih, y in enumerate((0.0, 0.016, 0.032)):
            scale = 1.03 if ih == 0 else (1.01 if ih == 1 else 0.98)
            for ia, ang in enumerate(angs):
                # Elongated chunky boot footprint
                s = math.sin(ang)
                c = math.cos(ang)
                rx = (0.054 + 0.006 * max(0.0, c)) * scale
                if c >= 0:
                    rz = 0.132 * scale
                else:
                    rz = 0.125 * scale
                px = cx + s * rx
                pz = 0.075 + c * rz
                # Slight arch indentation at y=0
                y_cur = y
                if ih == 0 and -0.02 < pz < 0.055:
                    y_cur = 0.008
                sole_grid[ih, ia] = [px, y_cur, pz]
        sV, sF, _ = solidify_grid(sole_grid, n_ang, 3, thickness=0.014, wrap_u=True, cap_bottom=True, cap_top=True)
        # Ensure exact floor contact y_min = 0.0
        sV[:, 1] = np.maximum(sV[:, 1], 0.0)
        sJ, sW = body.blend_weights(len(sV), [(foot_bone, 0.75), (toe_bone, 0.25)])
        sole.add(sV, sF, sJ, sW)

        # --- Lower boot shell (toe box + vamp + heel cup, y=0.028..0.095) ---
        v_grid = np.zeros((5, n_ang, 3), dtype=np.float32)
        for ih in range(5):
            tv = ih / 4.0
            y = 0.028 + 0.068 * tv
            for ia, ang in enumerate(angs):
                s = math.sin(ang)
                c = math.cos(ang)
                rx = (0.050 + 0.005 * max(0.0, c)) * (1.0 - 0.12 * tv)
                if c >= 0:
                    # Toe tapers backward as y rises
                    rz = 0.126 * (1.0 - 0.48 * (tv ** 1.25))
                else:
                    rz = 0.118 * (1.0 - 0.30 * tv)
                px = cx + s * rx
                pz = 0.070 - 0.050 * (tv ** 1.2) + c * rz
                v_grid[ih, ia] = [px, y, pz]
        vV, vF, _ = solidify_grid(v_grid, n_ang, 5, thickness=0.004, wrap_u=True, cap_bottom=True, cap_top=True)
        vJ, vW = body.blend_weights(len(vV), [(foot_bone, 0.8), (toe_bone, 0.2)])
        upper.add(vV, vF, vJ, vW)

        # --- Ankle-to-mid-calf shaft (y=0.080..0.198) ---
        sh_grid = np.zeros((5, 20, 3), dtype=np.float32)
        sh_angs = np.linspace(0.0, 2.0 * math.pi, 20, endpoint=False)
        for ih in range(5):
            tv = ih / 4.0
            y = 0.080 + 0.118 * tv
            rx = 0.048 + 0.010 * tv
            rz = 0.056 + 0.008 * tv
            for ia, ang in enumerate(sh_angs):
                sh_grid[ih, ia] = [cx + math.sin(ang) * rx, y, 0.004 + math.cos(ang) * rz]
        shV, shF, _ = solidify_grid(sh_grid, 20, 5, thickness=0.0045, wrap_u=True, cap_bottom=True, cap_top=True)
        shJ, shW = body.blend_weights(len(shV), [(foot_bone, 0.4), (shin_bone, 0.6)])
        upper.add(shV, shF, shJ, shW)

        # --- Two chunky leather straps + silver buckles on each boot shaft ---
        for sy in (0.118, 0.168):
            stV, stF = make_ring_band((cx, sy, 0.004), 0.056, 0.064, width=0.019, thickness=0.004, n_seg=20, n_h=2)
            stJ, stW = body.rigid_weights(len(stV), shin_bone)
            upper.add(stV, stF, stJ, stW)
            # Silver buckle on outer side front-angle
            bc = np.array([cx + sign * 0.045, sy, 0.046], dtype=np.float32)
            bV, bF = make_rounded_box(bc, (0.018, 0.025, 0.008), radius=0.002,
                                      rot=rot_euler(0, sign * 0.65, 0), n_sub=1)
            bJ, bW = body.rigid_weights(len(bV), shin_bone)
            metal.add(bV, bF, bJ, bW)

    return [upper, sole, metal], mats

# ---------------------------------------------------------------------------
# 5. Mechanic Goggles on top of Hair Crown (accessory_gaby_goggles_v1)
# ---------------------------------------------------------------------------
def build_goggles(body: BodyRef) -> Tuple[List[MeshPart], Dict[str, dict]]:
    frame = MeshPart("mat_gaby_goggle_frame")
    lens = MeshPart("mat_gaby_goggle_lens")
    metal = MeshPart("mat_gaby_hardware")
    strap = MeshPart("mat_gaby_goggle_strap")

    mats = {
        "mat_gaby_goggle_frame": make_material("mat_gaby_goggle_frame", PALETTE["leather"],     roughness=0.75),
        "mat_gaby_goggle_lens":  make_material("mat_gaby_goggle_lens",  PALETTE["goggle_lens"], roughness=0.22, metallic=0.10, alpha=0.88, blend=True),
        "mat_gaby_hardware":     make_material("mat_gaby_hardware",     PALETTE["metal"],       roughness=0.30, metallic=0.85),
        "mat_gaby_goggle_strap": make_material("mat_gaby_goggle_strap", "#38333A",              roughness=0.88),
    }

    # Gaby's hair world bounds (from measurement): x=[-0.120,0.118], y=[1.225,1.515], z=[-0.168,0.112]
    # Rest goggles perched cleanly on upper forehead/hair crown — tilted backward ~38 deg!
    g_y = 1.482
    g_z = 0.068
    tilt = -0.66  # leans back onto the swept-back crown
    rot = rot_euler(tilt, 0.0, 0.0)

    # Two rounded lens housings
    for side in (-1.0, 1.0):
        lc_local = np.array([side * 0.043, 0.0, 0.0], dtype=np.float32)
        lc = np.array([0.0, g_y, g_z], dtype=np.float32) + rot @ lc_local
        # Outer dark frame ring (thick rim)
        frV, frF = make_ring_band(lc, 0.032, 0.025, width=0.022, thickness=0.008, n_seg=22,
                                  tilt_x=math.pi * 0.5 + tilt, n_h=2)
        frJ, frW = body.rigid_weights(len(frV), "Head")
        frame.add(frV, frF, frJ, frW)
        # Inner metallic rim accent
        mrV, mrF = make_ring_band(lc + rot @ np.array([0.0, 0.0, 0.008], dtype=np.float32),
                                  0.029, 0.022, width=0.006, thickness=0.003, n_seg=22,
                                  tilt_x=math.pi * 0.5 + tilt, n_h=2)
        mrJ, mrW = body.rigid_weights(len(mrV), "Head")
        metal.add(mrV, mrF, mrJ, mrW)
        # Curved warm amber lens dome
        ln_n = 20
        ln_verts = [lc + rot @ np.array([0.0, 0.0, 0.015], dtype=np.float32)]
        for i in range(ln_n):
            a = 2.0 * math.pi * i / ln_n
            p_l = np.array([math.sin(a) * 0.026, math.cos(a) * 0.020, 0.008], dtype=np.float32)
            ln_verts.append(lc + rot @ p_l)
        lnF = np.array([(0, 1 + i, 1 + (i + 1) % ln_n) for i in range(ln_n)], dtype=np.uint32)
        lnV = np.array(ln_verts, dtype=np.float32)
        lnJ, lnW = body.rigid_weights(len(lnV), "Head")
        lens.add(lnV, lnF, lnJ, lnW)

    # Central nose bridge
    brV, brF = make_rounded_box((0.0, g_y, g_z + 0.003), (0.028, 0.012, 0.010), radius=0.003, rot=rot, n_sub=1)
    brJ, brW = body.rigid_weights(len(brV), "Head")
    frame.add(brV, brF, brJ, brW)

    # Continuous curved fabric head strap hugging the crown behind the goggles (NOT floating!)
    st_nu = 26
    st_grid = np.zeros((2, st_nu, 3), dtype=np.float32)
    angs = np.linspace(math.pi * 0.42, math.pi * 1.58, st_nu)
    for ih, dy in enumerate((-0.007, 0.007)):
        for ia, ang in enumerate(angs):
            px = math.sin(ang) * 0.098
            pz = math.cos(ang) * 0.118 - 0.006
            py = 1.448 + dy + 0.032 * math.cos(ang)
            st_grid[ih, ia] = [px, py, pz]
    stV, stF, _ = solidify_grid(st_grid, st_nu, 2, thickness=0.005, wrap_u=False,
                                cap_bottom=True, cap_top=True, cap_sides=True)
    stJ, stW = body.rigid_weights(len(stV), "Head")
    strap.add(stV, stF, stJ, stW)

    return [frame, lens, metal, strap], mats

# ---------------------------------------------------------------------------
# 6. Black Choker with Small Silver Buckle (accessory_gaby_choker_v1)
# ---------------------------------------------------------------------------
def build_choker(body: BodyRef) -> Tuple[List[MeshPart], Dict[str, dict]]:
    band = MeshPart("mat_gaby_choker")
    metal = MeshPart("mat_gaby_hardware")
    mats = {
        "mat_gaby_choker":   make_material("mat_gaby_choker",   PALETTE["leather"], roughness=0.72),
        "mat_gaby_hardware": make_material("mat_gaby_hardware", PALETTE["metal"],   roughness=0.30, metallic=0.55),
    }
    cV, cF = make_ring_band((0.0, 1.258, -0.004), 0.043, 0.041, width=0.015, thickness=0.0035, n_seg=28, n_h=2)
    cJ, cW = body.blend_weights(len(cV), [("Neck", 0.55), ("Chest", 0.45)])
    band.add(cV, cF, cJ, cW)
    bV, bF = make_rounded_box((0.0, 1.258, 0.040), (0.018, 0.017, 0.005), radius=0.002, n_sub=1)
    bJ, bW = body.blend_weights(len(bV), [("Neck", 0.55), ("Chest", 0.45)])
    metal.add(bV, bF, bJ, bW)
    return [band, metal], mats

# ---------------------------------------------------------------------------
# 7. Wristband Cuff — NOT a glove (accessory_gaby_wristband_v1)
# ---------------------------------------------------------------------------
def build_wristband(body: BodyRef) -> Tuple[List[MeshPart], Dict[str, dict]]:
    band = MeshPart("mat_gaby_wristband")
    metal = MeshPart("mat_gaby_hardware")
    mats = {
        "mat_gaby_wristband": make_material("mat_gaby_wristband", PALETTE["leather"], roughness=0.78),
        "mat_gaby_hardware":  make_material("mat_gaby_hardware",  PALETTE["metal"],   roughness=0.30, metallic=0.85),
    }
    for is_left in (True, False):
        j_la = body.joint_pos["LeftLowerArm" if is_left else "RightLowerArm"]
        j_ha = body.joint_pos["LeftHand" if is_left else "RightHand"]
        # Centered strictly on the wrist/distal forearm (0.76..0.94 of forearm — palms & fingers 100% bare!)
        p0 = j_la * 0.24 + j_ha * 0.76
        p1 = j_la * 0.06 + j_ha * 0.94
        pts = np.array([p0, 0.5 * (p0 + p1), p1], dtype=np.float32)
        ra = np.array([0.032, 0.030, 0.028], dtype=np.float32)
        rb = np.array([0.032, 0.030, 0.028], dtype=np.float32)
        bV, bF = make_tube(pts, ra, rb, n_seg=18, closed_ends=False)
        bN = compute_normals(bV, bF)
        n_b = len(bV)
        bV_all = np.vstack([bV, bV - bN * 0.0045])
        wb_caps = []
        for s in range(18):
            s2 = (s + 1) % 18
            # start ring (0..17)
            wb_caps.append((s, s2 + n_b, s2))
            wb_caps.append((s, s + n_b, s2 + n_b))
            # end ring (36..53)
            e = 2 * 18
            wb_caps.append((e + s, e + s2, e + s2 + n_b))
            wb_caps.append((e + s, e + s2 + n_b, e + s + n_b))
        bF_all = np.vstack([bF, bF[:, [0, 2, 1]] + n_b, np.array(wb_caps, dtype=np.uint32)])
        bJ, bW = body.blend_weights(len(bV_all),
                                    [("LeftLowerArm" if is_left else "RightLowerArm", 0.80),
                                     ("LeftHand" if is_left else "RightHand", 0.20)])
        band.add(bV_all, bF_all, bJ, bW)
        # Small closure stud
        sc = 0.5 * (p0 + p1) + np.array([0.0, 0.028, 0.014], dtype=np.float32)
        sV, sF = make_rounded_box(sc, (0.010, 0.008, 0.008), radius=0.002, n_sub=1)
        sJ, sW = body.rigid_weights(len(sV), "LeftLowerArm" if is_left else "RightLowerArm")
        metal.add(sV, sF, sJ, sW)
    return [band, metal], mats

# ---------------------------------------------------------------------------
# 8. Waist Utility Belt & Buckle (accessory_gaby_utility_belt_v1)
# ---------------------------------------------------------------------------
def build_utility_belt(body: BodyRef) -> Tuple[List[MeshPart], Dict[str, dict]]:
    leather = MeshPart("mat_gaby_belt")
    metal = MeshPart("mat_gaby_hardware")
    mats = {
        "mat_gaby_belt":     make_material("mat_gaby_belt",     PALETTE["leather"], roughness=0.72),
        "mat_gaby_hardware": make_material("mat_gaby_hardware", PALETTE["metal"],   roughness=0.30, metallic=0.55),
    }
    # Fits cleanly over the trouser waistband at y=0.870
    n_seg = 34
    radii = body.sample_ring_profile(0.870, half_band=0.018, x_min=-0.16, x_max=0.16, n_ang=n_seg,
                                     default_rx=0.125, default_rz=0.088)
    grid = np.zeros((2, n_seg, 3), dtype=np.float32)
    angs = np.linspace(0.0, 2.0 * math.pi, n_seg, endpoint=False)
    for ih, dy in enumerate((-0.014, 0.014)):
        for ia, ang in enumerate(angs):
            r = radii[ia] + 0.019  # outside trouser waistband ease
            grid[ih, ia] = [math.sin(ang) * r, 0.870 + dy, math.cos(ang) * r]
    bV, bF, _ = solidify_grid(grid, n_seg, 2, thickness=0.0055, wrap_u=True, cap_bottom=True, cap_top=True)
    bJ, bW = body.blend_weights(len(bV), [("Hips", 0.75), ("Spine", 0.25)])
    leather.add(bV, bF, bJ, bW)

    # Prominent rectangular metallic buckle at front center
    z_front = float(radii[0]) + 0.024
    bkV, bkF = make_rounded_box((0.0, 0.870, z_front), (0.056, 0.036, 0.009), radius=0.003, n_sub=2)
    bkJ, bkW = body.blend_weights(len(bkV), [("Hips", 0.75), ("Spine", 0.25)])
    metal.add(bkV, bkF, bkJ, bkW)
    # Dark inner buckle recess so frame silhouette reads clearly
    inV, inF = make_box((0.0, 0.870, z_front + 0.003), (0.036, 0.018, 0.005))
    inJ, inW = body.blend_weights(len(inV), [("Hips", 0.75), ("Spine", 0.25)])
    leather.add(inV, inF, inJ, inW)

    # 6 belt loops evenly spaced
    for l_ang in (0.55, 1.45, 2.55, 3.73, 4.83, 5.73):
        ia = int(round((l_ang / (2.0 * math.pi)) * n_seg)) % n_seg
        r = radii[ia] + 0.021
        lc = (math.sin(l_ang) * r, 0.870, math.cos(l_ang) * r)
        lV, lF = make_box(lc, (0.010, 0.038, 0.008), rot=rot_euler(0, l_ang, 0))
        lJ, lW = body.blend_weights(len(lV), [("Hips", 0.75), ("Spine", 0.25)])
        leather.add(lV, lF, lJ, lW)

    return [leather, metal], mats

# ---------------------------------------------------------------------------
# 9. Thigh-Mounted Tool Pouch (accessory_gaby_thigh_tool_pouch_v1)
#    Mounted on outer RIGHT thigh (-X) over evaluated wide trousers!
# ---------------------------------------------------------------------------
def build_thigh_pouch(body: BodyRef) -> Tuple[List[MeshPart], Dict[str, dict]]:
    pouch = MeshPart("mat_gaby_pouch")
    strap = MeshPart("mat_gaby_strap")
    metal = MeshPart("mat_gaby_hardware")
    mats = {
        "mat_gaby_pouch":    make_material("mat_gaby_pouch",    PALETTE["pouch"],   roughness=0.84),
        "mat_gaby_strap":    make_material("mat_gaby_strap",    PALETTE["leather"], roughness=0.76),
        "mat_gaby_hardware": make_material("mat_gaby_hardware", PALETTE["metal"],   roughness=0.30, metallic=0.55),
    }

    # Outer RIGHT thigh center sits snugly against the wide trouser wall
    pc = np.array([-0.186, 0.655, 0.010], dtype=np.float32)

    # Volumetric pouch main box built from walls around an ACTUAL top cavity opening!
    # Outer dims: x=0.044, y=0.135, z=0.106
    pw, ph, pd = 0.044, 0.135, 0.106
    wt = 0.007
    walls = [
        ((0, -ph/2 + wt/2, 0), (pw, wt, pd)),                  # bottom
        ((-pw/2 + wt/2, 0, 0), (wt, ph, pd)),                  # outer wall
        (( pw/2 - wt/2, 0, 0), (wt, ph, pd)),                  # inner wall (against trousers)
        ((0, 0,  pd/2 - wt/2), (pw, ph, wt)),                  # front wall
        ((0, 0, -pd/2 + wt/2), (pw, ph, wt)),                  # back wall
    ]
    for off, sz in walls:
        wV, wF = make_rounded_box(pc + np.array(off, dtype=np.float32), sz, radius=0.003, n_sub=1)
        wJ, wW = body.rigid_weights(len(wV), "RightUpperLeg")
        pouch.add(wV, wF, wJ, wW)

    # Front smaller pocket + flap + metal snap clasp
    fpV, fpF = make_rounded_box(pc + np.array([-0.025, -0.022, 0.0], dtype=np.float32),
                                (0.016, 0.078, 0.082), radius=0.003, n_sub=1)
    fpJ, fpW = body.rigid_weights(len(fpV), "RightUpperLeg")
    pouch.add(fpV, fpF, fpJ, fpW)

    flV, flF = make_rounded_box(pc + np.array([-0.028, 0.022, 0.0], dtype=np.float32),
                                (0.018, 0.022, 0.084), radius=0.003, n_sub=1)
    flJ, flW = body.rigid_weights(len(flV), "RightUpperLeg")
    strap.add(flV, flF, flJ, flW)

    clV, clF = make_rounded_box(pc + np.array([-0.036, 0.014, 0.0], dtype=np.float32),
                                (0.006, 0.014, 0.016), radius=0.002, n_sub=1)
    clJ, clW = body.rigid_weights(len(clV), "RightUpperLeg")
    metal.add(clV, clF, clJ, clW)

    # Dual horizontal retention straps wrapping snugly around the RIGHT wide trouser leg
    for sy in (0.618, 0.692):
        stV, stF = make_ring_band((-0.084, sy, 0.006), 0.104, 0.102, width=0.018, thickness=0.004, n_seg=22, n_h=2)
        stJ, stW = body.rigid_weights(len(stV), "RightUpperLeg")
        strap.add(stV, stF, stJ, stW)
        bkV, bkF = make_rounded_box((-0.184, sy, 0.048), (0.010, 0.022, 0.018), radius=0.002, n_sub=1)
        bkJ, bkW = body.rigid_weights(len(bkV), "RightUpperLeg")
        metal.add(bkV, bkF, bkJ, bkW)

    # Vertical hanger strap connecting pouch up to the right side of the utility belt
    hV, hF = make_rounded_box((-0.178, 0.785, 0.010), (0.009, 0.168, 0.022),
                              rot=rot_euler(0, 0, -0.22), radius=0.002, n_sub=1)
    hJ, hW = body.blend_weights(len(hV), [("RightUpperLeg", 0.55), ("Hips", 0.45)])
    strap.add(hV, hF, hJ, hW)

    return [pouch, strap, metal], mats

# ---------------------------------------------------------------------------
# 10. Independent Stylized Open-Ended Wrench (tool_gaby_wrench_v1)
#     Sits inside the RIGHT thigh pouch with head clearly visible above opening!
# ---------------------------------------------------------------------------
def build_wrench(body: BodyRef) -> Tuple[List[MeshPart], Dict[str, dict]]:
    metal = MeshPart("mat_gaby_wrench")
    mats = {
        "mat_gaby_wrench": make_material("mat_gaby_wrench", PALETTE["metal"], roughness=0.28, metallic=0.55),
    }

    # Positioned inside pouch cavity at x=-0.186, tilted slightly forward/outward so head is super readable!
    wc = np.array([-0.186, 0.720, 0.018], dtype=np.float32)
    rot = rot_euler(0.24, 0.10, 0.08)

    # Long beveled handle extending down into pouch cavity
    hdV, hdF = make_rounded_box((0.0, -0.020, 0.0), (0.008, 0.155, 0.019), radius=0.002, n_sub=2)
    # Open-ended C/U-jaw head protruding clearly ABOVE pouch top (y ~ 0.78..0.825!)
    base_h = np.array([0.0, 0.068, 0.0], dtype=np.float32)
    jw1V, jw1F = make_rounded_box(base_h + np.array([0.0, 0.012,  0.016], dtype=np.float32), (0.010, 0.036, 0.013), radius=0.002, n_sub=1)
    jw2V, jw2F = make_rounded_box(base_h + np.array([0.0, 0.012, -0.016], dtype=np.float32), (0.010, 0.036, 0.013), radius=0.002, n_sub=1)
    brV,  brF  = make_rounded_box(base_h + np.array([0.0, -0.008, 0.0],   dtype=np.float32), (0.010, 0.022, 0.044), radius=0.003, n_sub=1)

    V_list = [hdV, jw1V, jw2V, brV]
    F_list = []
    off = 0
    for vv, ff in ((hdV, hdF), (jw1V, jw1F), (jw2V, jw2F), (brV, brF)):
        F_list.append(ff + off)
        off += len(vv)
    V = np.vstack(V_list) @ rot.T + wc
    F = np.vstack(F_list)
    J, W = body.rigid_weights(len(V), "RightUpperLeg")
    metal.add(V, F, J, W)
    return [metal], mats

# ---------------------------------------------------------------------------
# Assemble Consolidated Neutral Rigged Full-Character GLB (gaby_v1.glb)
# ---------------------------------------------------------------------------
def build_consolidated_glb(out_path: Path, body: BodyRef, all_parts: List[MeshPart],
                           all_mats: Dict[str, dict], hair_glb_path: Path) -> dict:
    """
    Combines canonical Anya V2 body (with original baseColorTexture),
    approved simplified half-tied hair (head-parented), and all 10 modular Gaby V1 assets
    into one self-contained review GLB: review/original/v1/gaby_v1.glb
    """
    out_path.parent.mkdir(parents=True, exist_ok=True)
    src_g = body.g
    n_skel = len(body.joint_nodes)

    nodes = []
    for ji in range(n_skel):
        nd = dict(src_g["nodes"][ji])
        nd.pop("mesh", None)
        nd.pop("skin", None)
        if "children" in nd:
            nd["children"] = [c for c in nd["children"] if c < n_skel]
            if not nd["children"]:
                del nd["children"]
        nodes.append(nd)

    buf = bytearray()
    buffer_views = []
    accessors = []
    images = []
    textures = []
    samplers = []

    def append_bytes(raw: bytes, target=None) -> int:
        bv_idx = len(buffer_views)
        bv = {"buffer": 0, "byteOffset": len(buf), "byteLength": len(raw)}
        if target is not None:
            bv["target"] = target
        buffer_views.append(bv)
        buf.extend(raw)
        buf.extend(bytes(-len(buf) % 4))
        return bv_idx

    def add_accessor(arr: np.ndarray, comp_type: int, acc_type: str, target=None) -> int:
        bv_idx = append_bytes(arr.tobytes(), target=target)
        acc = {
            "bufferView": bv_idx,
            "componentType": comp_type,
            "count": int(len(arr)),
            "type": acc_type,
        }
        if acc_type == "VEC3":
            acc["min"] = [float(x) for x in arr.min(axis=0)]
            acc["max"] = [float(x) for x in arr.max(axis=0)]
        accessors.append(acc)
        return len(accessors) - 1

    # Embed canonical Anya V2 skin texture
    if body.glb.images:
        img_bv = append_bytes(body.glb.images[0])
        images.append({"bufferView": img_bv, "mimeType": "image/png"})
        samplers.append({"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497})
        textures.append({"source": 0, "sampler": 0})

    mat_list = [
        {
            "name": "mat_body_skin",
            "doubleSided": True,
            "pbrMetallicRoughness": {
                **({"baseColorTexture": {"index": 0}} if textures else {}),
                "baseColorFactor": [1, 1, 1, 1],
                "roughnessFactor": 0.80,
                "metallicFactor": 0.0,
            },
        }
    ]
    mat_idx_map = {"mat_body_skin": 0}

    # IBM
    ibm_arr = body.glb.a[body.glb.ibm].astype(np.float32).reshape(-1, 16)
    ibm_acc = add_accessor(ibm_arr, 5126, "MAT4", target=None)

    # --- Mesh 0: Canonical Anya V2 Body (with reversible visibility mask for completely covered interiors) ---
    bprim = src_g["meshes"][0]["primitives"][0]
    b_pos = body.glb.a[bprim["attributes"]["POSITION"]].astype(np.float32)
    b_nrm = body.glb.a[bprim["attributes"]["NORMAL"]].astype(np.float32)
    b_uv = body.glb.a[bprim["attributes"]["TEXCOORD_0"]].astype(np.float32)
    b_jnt = body.glb.a[bprim["attributes"]["JOINTS_0"]].astype(np.uint16)
    b_wgt = body.glb.a[bprim["attributes"]["WEIGHTS_0"]].astype(np.float32)
    b_idx = body.glb.a[bprim["indices"]].reshape(-1, 3).astype(np.uint32)

    # Mask ONLY vertices strictly inside the wide trousers, chunky boots, and lower tank torso
    # so exposed skin (face, neck, shoulders, collarbone, midriff, arms, hands) stays 100% intact!
    tri_c = b_pos[b_idx].mean(axis=1)  # triangle centroids
    cx, cy, cz = tri_c[:, 0], tri_c[:, 1], tri_c[:, 2]
    in_boots = cy < 0.165
    in_trousers = (cy >= 0.165) & (cy <= 0.855) & (np.abs(cx) < 0.145)
    in_tank_core = (cy >= 1.005) & (cy <= 1.115) & (np.abs(cx) < 0.105)
    keep_tri = ~(in_boots | in_trousers | in_tank_core)
    b_idx_masked = b_idx[keep_tri].reshape(-1).astype(np.uint32)

    body_mesh = {
        "name": "AnyaBodyMesh",
        "primitives": [{
            "attributes": {
                "POSITION": add_accessor(b_pos, 5126, "VEC3", 34962),
                "NORMAL": add_accessor(b_nrm, 5126, "VEC3", 34962),
                "TEXCOORD_0": add_accessor(b_uv, 5126, "VEC2", 34962),
                "JOINTS_0": add_accessor(b_jnt, 5123, "VEC4", 34962),
                "WEIGHTS_0": add_accessor(b_wgt, 5126, "VEC4", 34962),
            },
            "indices": add_accessor(b_idx_masked, 5125, "SCALAR", 34963),
            "material": 0,
        }],
    }
    meshes = [body_mesh]
    body_node_idx = len(nodes)
    nodes.append({"name": "AnyaBodyMesh", "mesh": 0, "skin": 0})
    scene_nodes = [0, body_node_idx]

    # --- Mesh 1: Approved Simplified Half-Tied Hair (rigged to Head joint) ---
    h_raw = hair_glb_path.read_bytes()
    h_clen = struct.unpack_from("<I", h_raw, 12)[0]
    hg = json.loads(h_raw[20:20 + h_clen])
    h_bin = h_raw[28 + h_clen:]

    def read_h_acc(ai):
        a = hg["accessors"][ai]
        v = hg["bufferViews"][a["bufferView"]]
        off = v.get("byteOffset", 0) + a.get("byteOffset", 0)
        dt = {5123: "<u2", 5125: "<u4", 5126: "<f4", 5121: "u1"}[a["componentType"]]
        st = {"VEC3": 3, "VEC2": 2, "VEC4": 4, "SCALAR": 1}[a["type"]]
        return np.frombuffer(h_bin, dt, offset=off, count=a["count"] * st).reshape(a["count"], -1).copy()

    head_pos = body.joint_pos["Head"]
    h_prims = []
    for hp in hg["meshes"][0]["primitives"]:
        hp_pos = read_h_acc(hp["attributes"]["POSITION"]).astype(np.float32) + head_pos
        hp_nrm = read_h_acc(hp["attributes"]["NORMAL"]).astype(np.float32)
        hp_idx = read_h_acc(hp["indices"]).reshape(-1).astype(np.uint32)
        hp_j, hp_w = body.rigid_weights(len(hp_pos), "Head")
        hm = hg["materials"][hp["material"]]
        hm_name = hm.get("name", f"mat_hair_{len(mat_list)}")
        if hm_name not in mat_idx_map:
            mat_idx_map[hm_name] = len(mat_list)
            # Strip texture refs if any and keep clean Anime V2 factor
            mat_list.append({
                "name": hm_name,
                "doubleSided": True,
                "pbrMetallicRoughness": {
                    "baseColorFactor": hm.get("pbrMetallicRoughness", {}).get("baseColorFactor", hex_to_linear_rgba(PALETTE["hair"])),
                    "roughnessFactor": 0.68,
                    "metallicFactor": 0.04,
                },
            })
        h_prims.append({
            "attributes": {
                "POSITION": add_accessor(hp_pos, 5126, "VEC3", 34962),
                "NORMAL": add_accessor(hp_nrm, 5126, "VEC3", 34962),
                "JOINTS_0": add_accessor(hp_j, 5123, "VEC4", 34962),
                "WEIGHTS_0": add_accessor(hp_w, 5126, "VEC4", 34962),
            },
            "indices": add_accessor(hp_idx, 5125, "SCALAR", 34963),
            "material": mat_idx_map[hm_name],
        })
    hair_mesh_idx = len(meshes)
    meshes.append({"name": "hair_gaby_half_tied_v1", "primitives": h_prims})
    hair_node_idx = len(nodes)
    nodes.append({"name": "hair_gaby_half_tied_v1", "mesh": hair_mesh_idx, "skin": 0})
    scene_nodes.append(hair_node_idx)

    # --- Mesh 2: All Gaby V1 Garments & Accessories ---
    garment_prims = []
    for part in all_parts:
        if not part.verts:
            continue
        V, N, F, J, W = part.build()
        if part.material_name not in mat_idx_map:
            mat_idx_map[part.material_name] = len(mat_list)
            mat_list.append(all_mats[part.material_name])
        garment_prims.append({
            "attributes": {
                "POSITION": add_accessor(V, 5126, "VEC3", 34962),
                "NORMAL": add_accessor(N, 5126, "VEC3", 34962),
                "JOINTS_0": add_accessor(J, 5123, "VEC4", 34962),
                "WEIGHTS_0": add_accessor(W, 5126, "VEC4", 34962),
            },
            "indices": add_accessor(F.reshape(-1).astype(np.uint32), 5125, "SCALAR", 34963),
            "material": mat_idx_map[part.material_name],
        })
    g_mesh_idx = len(meshes)
    meshes.append({"name": "GabyV1_Outfit", "primitives": garment_prims})
    g_node_idx = len(nodes)
    nodes.append({"name": "GabyV1_Outfit", "mesh": g_mesh_idx, "skin": 0})
    scene_nodes.append(g_node_idx)

    gltf = {
        "asset": {"version": "2.0", "generator": "Morphora Gaby V1 Builder"},
        "scene": 0,
        "scenes": [{"name": "gaby_v1", "nodes": scene_nodes}],
        "nodes": nodes,
        "skins": [{
            "name": "humanoid_v1",
            "inverseBindMatrices": ibm_acc,
            "joints": list(body.joint_nodes),
            "skeleton": 0,
        }],
        "meshes": meshes,
        "materials": mat_list,
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(buf)}],
        **({"images": images, "samplers": samplers, "textures": textures} if textures else {}),
    }
    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    json_bytes += b" " * (-len(json_bytes) % 4)
    total_len = 12 + 8 + len(json_bytes) + 8 + len(buf)
    raw = (
        struct.pack("<4sII", b"glTF", 2, total_len)
        + struct.pack("<II", len(json_bytes), 0x4E4F534A)
        + json_bytes
        + struct.pack("<II", len(buf), 0x004E4942)
        + bytes(buf)
    )
    out_path.write_bytes(raw)
    return {
        "file": str(out_path.relative_to(ROOT)),
        "sizeBytes": len(raw),
        "sha256": hashlib.sha256(raw).hexdigest(),
        "materials": len(mat_list),
        "meshes": len(meshes),
    }

# ---------------------------------------------------------------------------
# Main Build
# ---------------------------------------------------------------------------
def main():
    print("Loading canonical Anya V2 body...")
    body = BodyRef(BODY_PATH)
    body_sha = hashlib.sha256(BODY_PATH.read_bytes()).hexdigest()
    hair_sha = hashlib.sha256(HAIR_PATH.read_bytes()).hexdigest()

    specs = [
        ("upper_gaby_crop_tank_v1",         build_crop_tank,        {"slot": "upperClothing", "layer": "base"}),
        ("upper_gaby_oversized_jacket_v1",  build_oversized_jacket, {"slot": "upperClothing", "layer": "outer", "asymmetry": "left_shoulder_exposed"}),
        ("lower_gaby_wide_trousers_v1",     build_wide_trousers,    {"slot": "lowerClothing", "silhouette": "wide_baggy"}),
        ("footwear_gaby_chunky_boots_v1",   build_chunky_boots,     {"slot": "footwear", "soleThicknessMeters": 0.032}),
        ("accessory_gaby_goggles_v1",       build_goggles,          {"slot": "accessory", "socket": "socket_head_top"}),
        ("accessory_gaby_choker_v1",        build_choker,           {"slot": "accessory", "socket": "neck"}),
        ("accessory_gaby_wristband_v1",     build_wristband,        {"slot": "accessory", "socket": "wrists", "notGlove": True}),
        ("accessory_gaby_utility_belt_v1",  build_utility_belt,     {"slot": "accessory", "socket": "waist"}),
        ("accessory_gaby_thigh_tool_pouch_v1", build_thigh_pouch,   {"slot": "accessory", "socket": "right_thigh"}),
        ("tool_gaby_wrench_v1",             build_wrench,           {"slot": "prop", "socket": "right_thigh_pouch", "handSocket": "right_hand"}),
    ]

    all_parts: List[MeshPart] = []
    all_mats: Dict[str, dict] = {}
    stats: Dict[str, dict] = {}

    for asset_id, builder, extras in specs:
        parts, mats = builder(body)
        info = write_rigged_glb(OUT_ASSETS / f"{asset_id}.glb", body, parts, mats, asset_id, extras=extras)
        stats[asset_id] = info
        all_parts.extend(parts)
        all_mats.update(mats)
        print(f"  built {asset_id:36s} v={info['verts']:5d} t={info['tris']:5d} mats={info['materials']} ({info['sizeBytes']/1024:.1f} KB)")

    full_info = build_consolidated_glb(OUT_REVIEW / "gaby_v1.glb", body, all_parts, all_mats, HAIR_PATH)
    outfit_tris = sum(s["tris"] for s in stats.values())
    print(f"\nConsolidated review GLB: {full_info['file']} ({full_info['sizeBytes']/1024:.1f} KB)")
    print(f"Outfit+accessories tris: {outfit_tris} | Hair tris: 5732 | Body tris: 13784 | TOTAL: {outfit_tris + 5732 + 13784}")

    report = {
        "characterId": "gaby_v1",
        "version": "1.0.0",
        "canonicalBody": {
            "assetId": "body_female_anya_v2",
            "path": str(BODY_PATH.relative_to(ROOT)),
            "sha256": body_sha,
            "joints": len(body.joint_nodes),
            "verts": len(body.V),
            "tris": len(body.F),
        },
        "reusedHair": {
            "assetId": "hair_gaby_half_tied_v1",
            "path": str(HAIR_PATH.relative_to(ROOT)),
            "sha256": hair_sha,
            "tris": 5732,
        },
        "assets": stats,
        "consolidatedGlb": full_info,
        "totalTriangles": outfit_tris + 5732 + 13784,
        "outfitTriangles": outfit_tris,
    }
    OUT_REVIEW.mkdir(parents=True, exist_ok=True)
    (OUT_REVIEW / "build_stats.json").write_text(json.dumps(report, indent=2) + "\n")
    print(f"Wrote {OUT_REVIEW / 'build_stats.json'}")

if __name__ == "__main__":
    main()
