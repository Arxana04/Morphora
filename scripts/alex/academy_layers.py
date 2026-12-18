"""Layered anatomical garment builder for Alex's uniform (Layer 1 Shirt, Layer 2 Tie, Layer 3 Sweater Vest)."""

from __future__ import annotations

import copy
import hashlib
import json
from pathlib import Path
from typing import Dict, Tuple

import numpy as np
from build import normals
from glb import GLB, out, save
from scipy.spatial import cKDTree


def smoothstep(t: np.ndarray | float) -> np.ndarray | float:
    x = np.clip(t, 0.0, 1.0)
    return x * x * (3.0 - 2.0 * x)


class AlexAnatomyField:
    """Symmetric continuous anatomical surface sampler built from AlexBodyMesh + Trousers."""

    def __init__(self, base_dir: Path | None = None):
        base = base_dir or (out / "creator-dev")
        self.body_glb = GLB(base / "male_base_v2.glb")
        self.pants_glb = GLB(base / "trousers.glb")
        self.shorts_glb = GLB(base / "shorts.glb")
        self.template_glb = GLB(base / "crew_tee.glb")

        mesh = self.body_glb.g["meshes"][0]
        self.cage_offset = mesh["extras"]["cageOffset"]
        all_pos = self.body_glb.a[0].astype(float) * 1000.0
        self.skin_pos = all_pos[self.cage_offset :]
        self.skin_norm = self.body_glb.a[1][self.cage_offset :].astype(float)

        n_joints = len(self.body_glb.j)
        w = np.zeros((len(self.body_glb.a[0]), n_joints), dtype=float)
        np.add.at(w, (np.arange(len(w))[:, None], self.body_glb.a[4]), self.body_glb.a[5])
        self.skin_w = w[self.cage_offset :]

        faces = self.body_glb.a[mesh["primitives"][0]["indices"]].reshape(-1, 3).astype(int)
        self.skin_faces = faces[faces.min(1) >= self.cage_offset] - self.cage_offset

        # Exclude arm triangles from torso sampler so upper chest & shoulder sections stay clean.
        arm_w = self.skin_w[:, [17, 18, 19, 40, 41, 42]].sum(1)
        tri_arm = arm_w[self.skin_faces].max(1) > 0.25
        tri_mid = self.skin_pos[self.skin_faces].mean(1)
        torso_mask = (~tri_arm) & ((tri_mid[:, 1] >= 1272.0) | (np.abs(tri_mid[:, 0]) <= 165.0))
        self.torso_faces = self.skin_faces[torso_mask]

        u, v = self.skin_faces.ravel(), np.roll(self.skin_faces, 1, axis=1).ravel()
        n = self.skin_norm
        self.skin_samples = np.vstack([
            self.skin_pos,
            self.skin_pos[self.skin_faces].mean(1),
            0.5 * (self.skin_pos[u] + self.skin_pos[v]),
        ])
        sdirs = np.vstack([n, n[self.skin_faces].mean(1), 0.5 * (n[u] + n[v])])
        sdirs /= np.maximum(1e-8, np.linalg.norm(sdirs, axis=1)[:, None])
        self.skin_sample_tree = cKDTree(self.skin_samples)
        self.skin_sample_dirs = sdirs

        torso_v_ids = np.unique(self.torso_faces)
        self.torso_v_ids = torso_v_ids
        self.torso_v_tree = cKDTree(self.skin_pos[torso_v_ids])
        self.all_v_tree = cKDTree(self.skin_pos)

        # Trousers sampler
        ppos = self.pants_glb.a[0].astype(float) * 1000.0
        pfaces = self.pants_glb.a[self.pants_glb.g["meshes"][0]["primitives"][0]["indices"]].reshape(-1, 3).astype(int)
        self.pants_pos = ppos
        self.pants_faces = pfaces
        self.pants_norm = self.pants_glb.a[1].astype(float)
        self.pants_tree = cKDTree(ppos)
        pu, pv = pfaces.ravel(), np.roll(pfaces, 1, axis=1).ravel()
        self.pants_samples = np.vstack([ppos, ppos[pfaces].mean(1), 0.5 * (ppos[pu] + ppos[pv])])
        pdirs = np.vstack([self.pants_norm, self.pants_norm[pfaces].mean(1), 0.5 * (self.pants_norm[pu] + self.pants_norm[pv])])
        pdirs /= np.maximum(1e-8, np.linalg.norm(pdirs, axis=1)[:, None])
        self.pants_sample_tree = cKDTree(self.pants_samples)
        self.pants_sample_dirs = pdirs

        # Shorts sampler (ensures zero clipping in shorts inspection too)
        spos = self.shorts_glb.a[0].astype(float) * 1000.0
        sfaces = self.shorts_glb.a[self.shorts_glb.g["meshes"][0]["primitives"][0]["indices"]].reshape(-1, 3).astype(int)
        su, sv = sfaces.ravel(), np.roll(sfaces, 1, axis=1).ravel()
        sn = self.shorts_glb.a[1].astype(float)
        self.shorts_samples = np.vstack([spos, spos[sfaces].mean(1), 0.5 * (spos[su] + spos[sv])])
        sh_dirs = np.vstack([sn, sn[sfaces].mean(1), 0.5 * (sn[su] + sn[sv])])
        sh_dirs /= np.maximum(1e-8, np.linalg.norm(sh_dirs, axis=1)[:, None])
        self.shorts_sample_tree = cKDTree(self.shorts_samples)
        self.shorts_sample_dirs = sh_dirs

        # Arm joints in mm
        self.j17 = self.body_glb.world[17, :3, 3] * 1000.0
        self.j18 = self.body_glb.world[18, :3, 3] * 1000.0
        u_arm = self.j18 - self.j17
        self.arm_len = float(np.linalg.norm(u_arm))
        self.u_arm_L = u_arm / self.arm_len
        self.e_fwd = np.array([0.0, 0.0, 1.0])
        # Outward lateral normal orthogonal to u_arm_L in XY plane: (+X direction)
        self.e_lat_L = np.array([-self.u_arm_L[1], self.u_arm_L[0], 0.0])
        self.e_lat_L /= np.linalg.norm(self.e_lat_L)

        self._build_torso_grid()
        self._build_pants_grid()
        self._build_arm_grid()

    def arm_frame(self, sign: float):
        p17 = np.array([sign * self.j17[0], self.j17[1], self.j17[2]])
        u_ax = np.array([sign * self.u_arm_L[0], self.u_arm_L[1], self.u_arm_L[2]])
        e_fwd = np.array([0.0, 0.0, 1.0])
        e_lat = np.array([sign * self.e_lat_L[0], self.e_lat_L[1], 0.0])
        return p17, u_ax, e_fwd, e_lat

    @staticmethod
    def _slice_pts(pts: np.ndarray, faces: np.ndarray, y: float) -> np.ndarray:
        t = pts[faces]
        t = t[(t[:, :, 1].min(1) <= y) & (t[:, :, 1].max(1) > y)]
        if len(t) == 0:
            return np.zeros((0, 3))
        a = t.reshape(-1, 3)
        b = np.roll(t, 1, axis=1).reshape(-1, 3)
        good = (a[:, 1] <= y) != (b[:, 1] <= y)
        a, b = a[good], b[good]
        return a + (b - a) * ((y - a[:, 1]) / (b[:, 1] - a[:, 1]))[:, None]

    def _build_polar_grid(self, pts: np.ndarray, faces: np.ndarray, y_vals: np.ndarray, n_th: int = 96) -> np.ndarray:
        th_grid = np.linspace(-np.pi, np.pi, n_th, endpoint=False)
        grid = np.zeros((len(y_vals), n_th), dtype=float)
        for iy, y in enumerate(y_vals):
            sp = self._slice_pts(pts, faces, float(y))
            if len(sp) < 6:
                continue
            th = np.arctan2(sp[:, 0], sp[:, 2])
            r = np.hypot(sp[:, 0], sp[:, 2])
            for it, t0 in enumerate(th_grid):
                dt = np.abs(np.arctan2(np.sin(th - t0), np.cos(th - t0)))
                near = dt < (2.5 * np.pi / n_th)
                if not near.any():
                    near = dt < (6.0 * np.pi / n_th)
                grid[iy, it] = float(r[near].max()) if near.any() else float(r.mean())
            for it in range(n_th):
                t_sym = (-th_grid[it] + np.pi) % (2 * np.pi) - np.pi
                it_sym = int(round((t_sym + np.pi) / (2 * np.pi) * n_th)) % n_th
                val = max(grid[iy, it], grid[iy, it_sym])
                grid[iy, it] = val
                grid[iy, it_sym] = val
            # Convex envelope across spine/gluteal groove (|th - pi| < 0.42) so fabric bridges naturally
            spine_idx = [it for it in range(n_th) if abs(abs(th_grid[it]) - np.pi) < 0.42]
            if len(spine_idx) >= 3:
                left_e = max(grid[iy, spine_idx])
                for it in spine_idx:
                    grid[iy, it] = max(grid[iy, it], 0.96 * left_e)
        return grid

    def _build_torso_grid(self):
        self.ty = np.linspace(845.0, 1365.0, 65)
        self.t_nth = 96
        self.t_grid = self._build_polar_grid(self.skin_pos, self.torso_faces, self.ty, self.t_nth)

    def _build_pants_grid(self):
        self.py = np.linspace(845.0, 940.0, 20)
        self.p_nth = 96
        g_pants = self._build_polar_grid(self.pants_pos, self.pants_faces, self.py, self.p_nth)
        spos = self.shorts_glb.a[0].astype(float) * 1000.0
        sfaces = self.shorts_glb.a[self.shorts_glb.g["meshes"][0]["primitives"][0]["indices"]].reshape(-1, 3).astype(int)
        g_shorts = self._build_polar_grid(spos, sfaces, self.py, self.p_nth)
        # Ensure lower hem envelope clears BOTH trousers and shorts
        self.p_grid = np.maximum(g_pants, np.where(self.py[:, None] <= 955.0, g_shorts, 0.0))

    def _build_arm_grid(self):
        arm_mask = (self.skin_w[:, [17, 18]].sum(1) > 0.30) & (self.skin_pos[:, 0] > 115.0)
        apts = self.skin_pos[arm_mask]
        rel = apts - self.j17[None, :]
        s_pts = rel @ self.u_arm_L
        perp = rel - s_pts[:, None] * self.u_arm_L[None, :]
        phi_pts = np.arctan2(perp @ self.e_lat_L, perp @ self.e_fwd)
        r_pts = np.linalg.norm(perp, axis=1)

        self.as_vals = np.linspace(-25.0, 190.0, 24)
        self.a_nphi = 48
        phi_grid = np.linspace(-np.pi, np.pi, self.a_nphi, endpoint=False)
        agrid = np.zeros((len(self.as_vals), self.a_nphi), dtype=float)
        for is0, s0 in enumerate(self.as_vals):
            ms = np.abs(s_pts - s0) < 18.0
            if not ms.any():
                ms = np.abs(s_pts - s0) < 38.0
            sp, sr = phi_pts[ms], r_pts[ms]
            for ip, p0 in enumerate(phi_grid):
                dp = np.abs(np.arctan2(np.sin(sp - p0), np.cos(sp - p0)))
                near = dp < (2.8 * np.pi / self.a_nphi)
                if not near.any():
                    near = dp < (6.0 * np.pi / self.a_nphi)
                agrid[is0, ip] = float(sr[near].max()) if near.any() else 42.0
        for _ in range(2):
            agrid = np.maximum(agrid, 0.25 * np.roll(agrid, 1, 1) + 0.5 * agrid + 0.25 * np.roll(agrid, -1, 1))
        self.arm_grid = agrid

    def _sample_grid(self, y: np.ndarray, th: np.ndarray, y_vals: np.ndarray, grid: np.ndarray) -> np.ndarray:
        n_th = grid.shape[1]
        yc = np.clip(y, y_vals[0], y_vals[-1])
        dy = (yc - y_vals[0]) / (y_vals[-1] - y_vals[0]) * (len(y_vals) - 1)
        i0 = np.clip(np.floor(dy).astype(int), 0, len(y_vals) - 2)
        fy = dy - i0

        u = ((th + np.pi) / (2.0 * np.pi)) % 1.0 * n_th
        j0 = np.floor(u).astype(int) % n_th
        j1 = (j0 + 1) % n_th
        fu = u - np.floor(u)

        r00 = grid[i0, j0]
        r01 = grid[i0, j1]
        r10 = grid[i0 + 1, j0]
        r11 = grid[i0 + 1, j1]
        return (1.0 - fy) * ((1.0 - fu) * r00 + fu * r01) + fy * ((1.0 - fu) * r10 + fu * r11)

    def torso_r(self, y: np.ndarray, th: np.ndarray) -> np.ndarray:
        return self._sample_grid(y, th, self.ty, self.t_grid)

    def pants_r(self, y: np.ndarray, th: np.ndarray) -> np.ndarray:
        return np.where(
            y <= 942.0,
            self._sample_grid(y, th, self.py, self.p_grid),
            0.0,
        )

    def arm_r(self, s: np.ndarray, phi: np.ndarray) -> np.ndarray:
        return self._sample_grid(s, phi, self.as_vals, self.arm_grid)


def _quad_to_tris(q: np.ndarray) -> np.ndarray:
    t1 = q[:, [0, 1, 2]]
    t2 = q[:, [0, 2, 3]]
    return np.vstack([t1, t2]).astype(int)


def _push_out(pos: np.ndarray, samples: np.ndarray, dirs: np.ndarray, tree: cKDTree, gap: float, max_dist: float = 28.0) -> np.ndarray:
    p = pos.copy()
    for _ in range(5):
        d, idx = tree.query(p)
        n = dirs[idx]
        depth = ((p - samples[idx]) * n).sum(1)
        need = np.where(d < max_dist, np.clip(gap - depth, 0.0, 10.0), 0.0)
        p += n * need[:, None]
    return p


def _push_triangles_out(
    pos: np.ndarray,
    faces: np.ndarray,
    mask_v: np.ndarray,
    samples: np.ndarray,
    dirs: np.ndarray,
    tree: cKDTree,
    gap: float,
    iters: int = 4,
) -> np.ndarray:
    """Push both vertices AND triangle centroids/edge midpoints out so coarse chords never clip."""
    p = pos.copy()
    f_mask = mask_v[faces].all(1)
    f_sub = faces[f_mask]
    if len(f_sub) == 0:
        return p
    for _ in range(iters):
        idx_v = np.where(mask_v)[0]
        d, idx = tree.query(p[idx_v])
        n = dirs[idx]
        depth = ((p[idx_v] - samples[idx]) * n).sum(1)
        p[idx_v] += n * np.where(d < 28.0, np.clip(gap - depth, 0.0, 8.0), 0.0)[:, None]
        # Edge/centroid midpoint checks distribute push smoothly back to vertices
        shift = np.zeros_like(p)
        for ix in (f_sub, f_sub[:, [0, 1]], f_sub[:, [1, 2]], f_sub[:, [2, 0]]):
            mids = p[ix].mean(1)
            dm, im = tree.query(mids)
            nm = dirs[im]
            depm = ((mids - samples[im]) * nm).sum(1)
            corr = nm * np.where(dm < 26.0, np.clip(gap - 0.6 - depm, 0.0, 5.0), 0.0)[:, None]
            for col_i in ix.T:
                np.add.at(shift, col_i, corr / 6.0)
        p += shift * 0.65
    return p


class MeshBuilder:
    """Clean quad-derived triangle mesh collector with verified outward face winding."""

    def __init__(self):
        self.pts: list[np.ndarray] = []
        self.cols: list[np.ndarray] = []
        self.uvs: list[np.ndarray] = []
        self.quads: list[np.ndarray] = []
        self.tags: list[np.ndarray] = []

    def add_grid(
        self,
        xyz: np.ndarray,
        col: np.ndarray,
        uv: np.ndarray,
        tag: np.ndarray | str,
        wrap_u: bool = False,
        mask: np.ndarray | None = None,
        flip: bool = False,
        outward_ref: np.ndarray | None = None,
    ) -> np.ndarray:
        R, C = xyz.shape[:2]
        base = sum(len(p) for p in self.pts)
        flat_xyz = xyz.reshape(-1, 3)
        self.pts.append(flat_xyz)
        self.cols.append(col.reshape(-1, 4))
        self.uvs.append(uv.reshape(-1, 2))
        if isinstance(tag, str):
            self.tags.append(np.full(R * C, tag, dtype=object))
        else:
            self.tags.append(tag.reshape(-1))

        idx_grid = (np.arange(R * C) + base).reshape(R, C)
        c_end = C if wrap_u else C - 1
        qs = []
        for r in range(R - 1):
            for c in range(c_end):
                if mask is not None and not mask[r, c]:
                    continue
                cn = (c + 1) % C
                if flip:
                    qs.append([idx_grid[r, c], idx_grid[r + 1, c], idx_grid[r + 1, cn], idx_grid[r, cn]])
                else:
                    qs.append([idx_grid[r, c], idx_grid[r, cn], idx_grid[r + 1, cn], idx_grid[r + 1, c]])
        if qs:
            q_arr = np.array(qs, dtype=int)
            if outward_ref is not None:
                # Auto-verify normal orientation against explicit interior/direction check
                p0 = flat_xyz[q_arr[:, 0] - base]
                p1 = flat_xyz[q_arr[:, 1] - base]
                p2 = flat_xyz[q_arr[:, 2] - base]
                fn = np.cross(p1 - p0, p2 - p0)
                if callable(outward_ref):
                    dots = (fn * outward_ref(p0)).sum(1)
                else:
                    dots = (fn * (p0 - outward_ref)).sum(1)
                if dots.mean() < 0:
                    q_arr = q_arr[:, [0, 3, 2, 1]]
            self.quads.append(q_arr)
        return idx_grid

    def build(self) -> Tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
        pos = np.vstack(self.pts).astype(float)
        col = np.clip(np.vstack(self.cols).astype(float), 0.0, 1.0)
        uv = np.vstack(self.uvs).astype(float)
        tags = np.concatenate(self.tags)
        q = np.vstack(self.quads) if self.quads else np.zeros((0, 4), dtype=int)
        faces = _quad_to_tris(q)
        return pos, faces, col, uv, tags


# Palette (matched to Alex's crisp anime school uniform)
COL_SHIRT_BASE = np.array([0.900, 0.900, 0.990, 1.0])
COL_SHIRT_SHAD = np.array([0.785, 0.785, 0.895, 1.0])
COL_SHIRT_CUFF = np.array([0.700, 0.700, 0.820, 1.0])
COL_SHIRT_DARK = np.array([0.550, 0.550, 0.660, 1.0])

COL_TIE_GREEN = np.array([0.025, 0.145, 0.085, 1.0])
COL_TIE_DARK = np.array([0.015, 0.090, 0.052, 1.0])
COL_TIE_STRIPE = np.array([0.840, 0.840, 0.810, 1.0])

COL_VEST_IVORY = np.array([0.865, 0.750, 0.585, 1.0])
COL_VEST_SHAD = np.array([0.790, 0.675, 0.515, 1.0])
COL_VEST_RIB = np.array([0.855, 0.742, 0.578, 1.0])
COL_VEST_RIB_STR = np.array([0.585, 0.478, 0.358, 1.0])
COL_VEST_HEM_STR = np.array([0.020, 0.105, 0.060, 1.0])


def build_shirt_layer(anat: AlexAnatomyField) -> MeshBuilder:
    """Construct Layer 1: Independent short-sleeved cotton shirt with tailored sleeves, collar & placket."""
    mb = MeshBuilder()

    NTH = 64
    y_rows = np.array([
        916., 924., 932., 942., 954., 970., 990., 1012., 1038., 1068., 1100., 1134.,
        1152., 1168., 1184., 1200., 1216., 1232., 1248., 1264., 1280.,
        1290., 1298., 1305., 1310., 1314.,
    ])
    NY = len(y_rows)
    th = np.linspace(-np.pi, np.pi, NTH, endpoint=False)
    YG = np.repeat(y_rows[:, None], NTH, axis=1)
    TG = np.repeat(th[None, :], NY, axis=0)

    r_body = anat.torso_r(YG, TG)
    r_pants = anat.pants_r(YG, TG)

    ease_tor = np.interp(YG, [916., 942., 1010., 1140., 1240., 1314.], [4.2, 4.5, 6.0, 5.0, 5.2, 4.4])
    r_raw = np.maximum(r_body + ease_tor, np.where(YG <= 948.0, r_pants + 4.4, 0.0))

    r_chest = anat.torso_r(np.full_like(TG, 1140.0), TG) + 5.0
    r_band = np.maximum(anat.torso_r(np.full_like(TG, 942.0), TG) + 4.5, anat.pants_r(np.full_like(TG, 940.0), TG) + 4.4)
    waist_bridge = (0.48 * r_chest + 0.52 * r_band) - 2.2
    waist_w = smoothstep((YG - 938.0) / 55.0) * smoothstep((1140.0 - YG) / 90.0)
    r_torso = r_raw + waist_w * np.maximum(0.0, (waist_bridge - r_raw) * 0.68)

    front_throat = smoothstep(np.cos(TG)) * smoothstep((YG - 1295.0) / 20.0)
    y_mesh = YG - front_throat * 14.0

    X = r_torso * np.sin(TG)
    Z = r_torso * np.cos(TG)

    mask = np.ones((NY - 1, NTH), dtype=bool)
    iy0, iy1 = 12, 20
    mask[iy0:iy1, 44:52] = False
    mask[iy0:iy1, 12:20] = False

    def shape_armhole(X_arr, Y_arr, Z_arr, c_center, sign):
        loop = []
        for ic in range(c_center - 4, c_center + 4):
            loop.append((iy0, ic))
        for iy in range(iy0, iy1):
            loop.append((iy, c_center + 4))
        for ic in range(c_center + 4, c_center - 4, -1):
            loop.append((iy1, ic))
        for iy in range(iy1, iy0, -1):
            loop.append((iy, c_center - 4))
        pts_loop = []
        iy_mid = 0.5 * (iy0 + iy1)
        half_y = 0.5 * (iy1 - iy0)
        for iy, ic in loop:
            u_z = (c_center - ic) / 4.0 if sign > 0 else (ic - c_center) / 4.0
            v_y = (iy - iy_mid) / half_y
            ang = np.arctan2(v_y, u_z)
            ca, sa = np.cos(ang), np.sin(ang)
            # Anatomical shoulder seam sitting cleanly outside acromion & pectoral/scapula crease
            y_target = 1217.0 + 66.0 * sa
            z_target = -1.0 + 62.0 * ca * (0.95 - 0.06 * sa)
            x_target = sign * (152.0 + 21.0 * np.maximum(0.0, sa) - 10.0 * np.maximum(0.0, -sa))
            X_arr[iy, ic] = x_target
            Y_arr[iy, ic] = y_target
            Z_arr[iy, ic] = z_target
            pts_loop.append((iy, ic, ang))
        # Smooth adjacent shoulder-seam column blend (c_center +- 5) so quad transitions stay flat & step-free
        for ic_n in (c_center - 5, c_center + 5):
            for iy in range(iy0, iy1 + 1):
                ic_arm = (c_center - 4) if ic_n < c_center else (c_center + 4)
                X_arr[iy, ic_n] = 0.62 * X_arr[iy, ic_n] + 0.38 * X_arr[iy, ic_arm]
        return pts_loop

    loop_L = shape_armhole(X, y_mesh, Z, 48, 1.0)
    loop_R = shape_armhole(X, y_mesh, Z, 16, -1.0)

    torso_xyz = np.stack([X, y_mesh, Z], axis=-1)
    torso_flat = _push_out(torso_xyz.reshape(-1, 3), anat.skin_samples, anat.skin_sample_dirs, anat.skin_sample_tree, 5.5)
    m_low = torso_flat[:, 1] <= 952.0
    torso_flat[m_low] = _push_out(torso_flat[m_low], anat.pants_samples, anat.pants_sample_dirs, anat.pants_sample_tree, 4.6)
    torso_flat[m_low] = _push_out(torso_flat[m_low], anat.shorts_samples, anat.shorts_sample_dirs, anat.shorts_sample_tree, 4.6)
    torso_xyz = torso_flat.reshape(NY, NTH, 3)

    for ic in range(NTH):
        ic_s = (NTH - ic) % NTH
        if ic < ic_s:
            xm = 0.5 * (abs(torso_xyz[:, ic, 0]) + abs(torso_xyz[:, ic_s, 0]))
            ym = 0.5 * (torso_xyz[:, ic, 1] + torso_xyz[:, ic_s, 1])
            zm = 0.5 * (torso_xyz[:, ic, 2] + torso_xyz[:, ic_s, 2])
            torso_xyz[:, ic, 0] = -xm if 0 < ic < 32 else (xm if ic > 32 else 0.0)
            torso_xyz[:, ic_s, 0] = -torso_xyz[:, ic, 0]
            torso_xyz[:, ic, 1] = torso_xyz[:, ic_s, 1] = ym
            torso_xyz[:, ic, 2] = torso_xyz[:, ic_s, 2] = zm
    torso_xyz[:, 0, 0] = 0.0
    torso_xyz[:, 32, 0] = 0.0

    torso_col = np.broadcast_to(COL_SHIRT_BASE, (NY, NTH, 4)).copy()
    torso_col[0] = COL_SHIRT_CUFF
    torso_col[:, [15, 16, 17, 47, 48, 49]] = 0.92 * COL_SHIRT_BASE + 0.08 * COL_SHIRT_SHAD
    torso_uv = np.full((NY, NTH, 2), 0.5, dtype=float)
    torso_uv[:, :, 1] = np.repeat(((y_rows[:, None] - 890.0) / 450.0), NTH, axis=1)

    def torso_out(pts):
        return np.c_[pts[:, 0], np.zeros(len(pts)), pts[:, 2]]

    torso_idx = mb.add_grid(torso_xyz, torso_col, torso_uv, "shirt_torso", wrap_u=True, mask=mask, outward_ref=torso_out)

    # Chord-safe push on torso against trousers, shorts, AND skin (include sacrum/lower-back & shoulder!)
    all_torso_faces = _quad_to_tris(mb.quads[-1])
    torso_all_v = np.ones(NY * NTH, dtype=bool)
    pushed_t = _push_triangles_out(
        torso_xyz.reshape(-1, 3), all_torso_faces, torso_all_v,
        anat.skin_samples, anat.skin_sample_dirs, anat.skin_sample_tree, 6.2, iters=4,
    )
    low_v_mask = pushed_t[:, 1] <= 958.0
    pushed_t = _push_triangles_out(
        pushed_t, all_torso_faces, low_v_mask,
        anat.pants_samples, anat.pants_sample_dirs, anat.pants_sample_tree, 4.8, iters=3,
    )
    pushed_t = _push_triangles_out(
        pushed_t, all_torso_faces, low_v_mask,
        anat.shorts_samples, anat.shorts_sample_dirs, anat.shorts_sample_tree, 4.8, iters=3,
    )
    # Final vertex-level safety pass ensures every torso vertex strictly clears skin (>= 6.2mm) and trousers/shorts
    pushed_t = _push_out(pushed_t, anat.skin_samples, anat.skin_sample_dirs, anat.skin_sample_tree, 6.2)
    m_pt = pushed_t[:, 1] <= 958.0
    pushed_t[m_pt] = _push_out(pushed_t[m_pt], anat.pants_samples, anat.pants_sample_dirs, anat.pants_sample_tree, 4.8)
    pushed_t[m_pt] = _push_out(pushed_t[m_pt], anat.shorts_samples, anat.shorts_sample_dirs, anat.shorts_sample_tree, 4.8)
    mb.pts[-1][:] = pushed_t
    torso_xyz = pushed_t.reshape(NY, NTH, 3)

    # 2) Stitch tailored short sleeves along u_ax with outward radial e_lat & verified outward normals!
    def add_sleeve(loop_spec, sign: float, tag: str):
        L = len(loop_spec)
        ring0_pts = np.array([torso_xyz[iy, ic] for iy, ic, _ in loop_spec])
        ring0_ids = np.array([torso_idx[iy, ic] for iy, ic, _ in loop_spec], dtype=int)

        p17, u_ax, e_fwd, e_lat = anat.arm_frame(sign)

        N_RINGS = 13
        s_steps = np.linspace(0.0, 152.0, N_RINGS)
        rings = np.zeros((N_RINGS + 2, L, 3), dtype=float)
        cols = np.zeros((N_RINGS + 2, L, 4), dtype=float)
        uvs = np.zeros((N_RINGS + 2, L, 2), dtype=float)
        rings[0] = ring0_pts

        phi0 = np.array([ang for _, _, ang in loop_spec], dtype=float)
        s0_eff = (ring0_pts - p17[None, :]) @ u_ax

        for kr in range(1, N_RINGS):
            t = kr / (N_RINGS - 1)
            st = smoothstep(t)
            # Keep shoulder cap arched gently over anterior/lateral deltoid before cylindrical sleeve drop
            s_target_k = np.interp(t, [0.0, 1.0], [10.0, 152.0])
            s_cur = (1.0 - st) * np.maximum(s0_eff + 5.0 * kr, s_target_k - 10.0) + st * s_target_k
            r_skin = anat.arm_r(s_cur, phi0)
            # Slim tailored woven cotton sleeve ease: ~11.8mm ease + 3.8mm underarm fold room + anterior cap clearance for Jump
            under = smoothstep(-np.sin(phi0))
            ant = smoothstep(np.cos(phi0))
            cap_ease = (3.4 + 2.2 * ant) * (1.0 - st)
            r_cyl = r_skin + 11.4 + 3.8 * under + cap_ease + 1.2 * smoothstep(t)
            r_cyl = np.maximum(r_cyl, 50.5 - 1.2 * t)
            p_axis = p17[None, :] + s_cur[:, None] * u_ax[None, :]
            offset_dir = np.cos(phi0)[:, None] * e_fwd[None, :] + np.sin(phi0)[:, None] * e_lat[None, :]
            pts_cyl = p_axis + r_cyl[:, None] * offset_dir
            w_cyl = smoothstep(kr / 3.2)
            pts = (1.0 - w_cyl) * ring0_pts + w_cyl * pts_cyl
            pts = _push_out(pts, anat.skin_samples, anat.skin_sample_dirs, anat.skin_sample_tree, 8.6)
            rings[kr] = pts

        cuff_edge = rings[N_RINGS - 1].copy()
        cuff_c = cuff_edge.mean(0)
        rad_dir = cuff_edge - cuff_c[None, :]
        rad_dir -= (rad_dir @ u_ax)[:, None] * u_ax[None, :]
        rad_dir /= np.maximum(1e-6, np.linalg.norm(rad_dir, axis=1)[:, None])
        rings[N_RINGS] = cuff_edge - 1.3 * rad_dir - 1.0 * u_ax[None, :]
        rings[N_RINGS + 1] = cuff_edge - 2.8 * rad_dir - 6.0 * u_ax[None, :]

        cols[:] = COL_SHIRT_BASE
        cols[0] = 0.68 * COL_SHIRT_BASE + 0.32 * COL_SHIRT_SHAD
        cols[N_RINGS - 2] = 0.55 * COL_SHIRT_BASE + 0.45 * COL_SHIRT_CUFF
        cols[N_RINGS - 1] = COL_SHIRT_CUFF
        cols[N_RINGS] = COL_SHIRT_SHAD
        cols[N_RINGS + 1] = COL_SHIRT_DARK

        for kr in range(N_RINGS + 2):
            uvs[kr, :, 0] = 0.5
            uvs[kr, :, 1] = kr / (N_RINGS + 1)

        def sleeve_out(pts):
            rel = pts - p17[None, :]
            s_v = rel @ u_ax
            ax_pt = p17[None, :] + s_v[:, None] * u_ax[None, :]
            return pts - ax_pt

        sub_ids = mb.add_grid(rings[1:], cols[1:], uvs[1:], tag, wrap_u=True, outward_ref=sleeve_out)

        bridge_q = []
        for k in range(L):
            kn = (k + 1) % L
            q = [ring0_ids[k], ring0_ids[kn], sub_ids[0, kn], sub_ids[0, k]]
            bridge_q.append(q)
        bq = np.array(bridge_q, dtype=int)
        all_pts_cur = np.vstack(mb.pts)
        p0 = all_pts_cur[bq[:, 0]]
        p1 = all_pts_cur[bq[:, 1]]
        p2 = all_pts_cur[bq[:, 2]]
        fn = np.cross(p1 - p0, p2 - p0)
        if (fn * sleeve_out(p0)).sum(1).mean() < 0:
            bq = bq[:, [0, 3, 2, 1]]
        mb.quads.append(bq)

        # Chord-safe push for sleeve rings + cap bridge against deltoid/upper arm skin!
        sl_tris = _quad_to_tris(np.vstack([bq, mb.quads[-2]]))
        v_max = sub_ids[-3].max() + 1
        sl_mask = np.zeros(len(all_pts_cur), dtype=bool)
        sl_mask[sub_ids[:-2]] = True
        sl_mask[ring0_ids] = True
        pushed_sl = _push_triangles_out(
            all_pts_cur, sl_tris, sl_mask,
            anat.skin_samples, anat.skin_sample_dirs, anat.skin_sample_tree, 6.5, iters=4,
        )
        # Write back updated sleeve coordinates to mb.pts[-1] & torso edge mb.pts[-2]
        n_tail = len(mb.pts[-1])
        base_tail = len(all_pts_cur) - n_tail
        mb.pts[-1][:] = pushed_sl[base_tail:]

    add_sleeve(loop_L, 1.0, "shirt_sleeve_L")
    add_sleeve(loop_R, -1.0, "shirt_sleeve_R")

    # 3) Neckband & Spread Collar Flaps + Center Placket
    NC = 36
    tc = np.linspace(-np.pi, np.pi, NC, endpoint=False)
    dip = 14.0 * smoothstep(np.cos(tc))
    y_bot_c = 1306.0 - dip
    y_top_c = 1334.0 - dip * 1.15
    stand_y = np.stack([y_bot_c + f * (y_top_c - y_bot_c) for f in (0.0, 0.35, 0.7, 1.0)], axis=0)
    stand_t = np.repeat(tc[None, :], 4, axis=0)
    r_neck = anat.torso_r(stand_y, stand_t) + np.array([5.8, 6.0, 6.1, 5.8])[:, None]
    stand_xyz = np.stack([r_neck * np.sin(stand_t), stand_y, r_neck * np.cos(stand_t)], axis=-1)
    stand_xyz = _push_out(stand_xyz.reshape(-1, 3), anat.skin_samples, anat.skin_sample_dirs, anat.skin_sample_tree, 5.6).reshape(4, NC, 3)
    stand_col = np.broadcast_to(COL_SHIRT_BASE, (4, NC, 4)).copy()
    stand_col[0] = COL_SHIRT_SHAD
    stand_col[-1] = COL_SHIRT_CUFF
    mb.add_grid(stand_xyz, stand_col, np.full((4, NC, 2), 0.5), "shirt_collar", wrap_u=True, outward_ref=torso_out)

    # Smooth spread collar leaves wrapping seamlessly off collar stand top ring (no jagged seam step!)
    for sign in (1.0, -1.0):
        nu, nv = 10, 5
        u_vals = np.linspace(0.0, 1.0, nu)
        v_vals = np.linspace(0.0, 1.0, nv)
        angs = sign * np.interp(u_vals, [0.0, 0.35, 0.7, 1.0], [0.16, 0.72, 1.55, 2.75])
        drop = np.interp(u_vals, [0.0, 0.25, 0.6, 1.0], [56.0, 48.0, 30.0, 20.0])
        flare = np.interp(u_vals, [0.0, 0.25, 0.7, 1.0], [11.5, 11.0, 7.8, 5.5])
        flap = np.zeros((nv, nu, 3), dtype=float)
        flap_c = np.zeros((nv, nu, 4), dtype=float)
        for iv, vf in enumerate(v_vals):
            for iu, uf in enumerate(u_vals):
                th_k = angs[iu]
                dip_k = 14.0 * smoothstep(np.cos(th_k))
                yt0 = 1334.0 - dip_k * 1.15
                yc = yt0 - vf * drop[iu]
                th_spread = th_k + sign * vf * (0.28 * smoothstep(1.0 - uf / 0.5))
                rb = max(anat.torso_r(np.array([yc]), np.array([th_spread]))[0], 54.0)
                rc = rb + 5.2 + flare[iu] * smoothstep(vf * 1.25) + (5.2 * (1.0 - uf) if vf > 0.15 else 0.0)
                flap[iv, iu] = [rc * np.sin(th_spread), yc, rc * np.cos(th_spread)]
        flap = _push_out(flap.reshape(-1, 3), anat.skin_samples, anat.skin_sample_dirs, anat.skin_sample_tree, 5.2).reshape(nv, nu, 3)
        flap_c[:] = COL_SHIRT_BASE
        flap_c[-1] = COL_SHIRT_SHAD
        flap_c[0] = 0.85 * COL_SHIRT_BASE + 0.15 * COL_SHIRT_SHAD
        mb.add_grid(flap, flap_c, np.full((nv, nu, 2), 0.5), "shirt_collar", wrap_u=False, outward_ref=torso_out)

    # Subtle front button placket (pushed cleanly outside pants/shorts & tucked inside vest)
    yp = np.linspace(924.0, 1294.0, 16)
    xp = np.array([-9.5, 0.0, 9.5])
    YPG = np.repeat(yp[:, None], 3, axis=1)
    XPG = np.repeat(xp[None, :], 16, axis=0)
    TPG = np.arctan2(XPG, 80.0)
    RPG = np.maximum(anat.torso_r(YPG, TPG) + 5.2, anat.pants_r(YPG, TPG) + 4.4)
    r_c0 = anat.torso_r(np.full_like(TPG, 1140.0), TPG) + 5.2
    r_b0 = np.maximum(anat.torso_r(np.full_like(TPG, 942.0), TPG) + 4.5, anat.pants_r(np.full_like(TPG, 940.0), TPG) + 4.4)
    wb0 = smoothstep((YPG - 938.0) / 55.0) * smoothstep((1140.0 - YPG) / 90.0)
    RPG = RPG + wb0 * np.maximum(0.0, (0.48 * r_c0 + 0.52 * r_b0 - 2.2 - RPG) * 0.68)
    ZPG = np.sqrt(np.maximum(1.0, RPG * RPG - XPG * XPG)) + 0.7
    pgrid = np.stack([XPG, YPG, ZPG], axis=-1)
    pflat = pgrid.reshape(-1, 3)
    m_plow = pflat[:, 1] <= 955.0
    pflat[m_plow] = _push_out(pflat[m_plow], anat.pants_samples, anat.pants_sample_dirs, anat.pants_sample_tree, 4.8)
    pflat[m_plow] = _push_out(pflat[m_plow], anat.shorts_samples, anat.shorts_sample_dirs, anat.shorts_sample_tree, 4.8)
    pgrid = pflat.reshape(16, 3, 3)
    pcol = np.broadcast_to(COL_SHIRT_BASE, (16, 3, 4)).copy()
    pcol[:, [0, 2]] = COL_SHIRT_CUFF
    mb.add_grid(pgrid, pcol, np.full((16, 3, 2), 0.5), "shirt_torso", wrap_u=False, outward_ref=torso_out)

    return mb


def build_tie_layer(anat: AlexAnatomyField) -> MeshBuilder:
    """Construct Layer 2: Independent dark green striped necktie seated cleanly under collar & behind vest."""
    mb = MeshBuilder()

    def shirt_front_z(y: np.ndarray, x: np.ndarray) -> np.ndarray:
        th = np.arctan2(x, 80.0)
        r = anat.torso_r(y, th) + 6.4
        return np.sqrt(np.maximum(1.0, r * r - x * x)) + 0.4

    def tie_out(pts):
        return np.c_[0.2 * pts[:, 0], np.zeros(len(pts)), np.ones(len(pts))]

    s_prof = np.array([-0.85, -1.0, -0.45, 0.45, 1.0, 0.85])
    z_prof = np.array([0.05, 0.55, 1.0, 1.0, 0.55, 0.05])

    yk = np.linspace(1272.0, 1291.0, 5)
    w_k = np.interp(yk, [1272.0, 1282.0, 1291.0], [7.4, 11.0, 12.2])
    thick_k = np.interp(yk, [1272.0, 1282.0, 1291.0], [1.4, 1.7, 1.5])
    knot = np.zeros((5, 6, 3), dtype=float)
    knot_c = np.zeros((5, 6, 4), dtype=float)
    for iy, y0 in enumerate(yk):
        xk = s_prof * w_k[iy]
        zf = shirt_front_z(np.full_like(xk, y0), xk)
        knot[iy] = np.stack([xk, np.full_like(xk, y0), zf + thick_k[iy] * z_prof], axis=-1)
    knot_c[:] = COL_TIE_GREEN
    knot_c[:, [0, 5]] = COL_TIE_DARK
    mb.add_grid(knot, knot_c, np.full((5, 6, 2), 0.5), "tie", wrap_u=True, outward_ref=tie_out)

    # Blade tucked snugly over chest placket (clears chest skin behind AND hands swinging past chest in Jump!)
    yb = np.array([1273., 1260., 1250., 1249., 1245., 1244., 1230., 1216., 1215., 1211., 1210., 1196., 1184., 1170., 1160.])
    wb = np.array([7.4,   9.6,   11.0,  11.2,  11.8,  12.0,  13.4,  14.6,  14.7,  15.0,  15.1,  15.2,  13.8,  7.8,   0.4])
    nb = len(yb)
    blade = np.zeros((nb, 6, 3), dtype=float)
    blade_c = np.zeros((nb, 6, 4), dtype=float)
    for iy, y0 in enumerate(yb):
        xb = s_prof * wb[iy]
        y_off = np.where((iy in (2, 3, 4, 5, 7, 8, 9, 10)), s_prof * 2.8, 0.0)
        zf = shirt_front_z(np.full_like(xb, y0) + y_off, xb)
        blade[iy] = np.stack([xb, np.full_like(xb, y0) + y_off, zf + 1.3 * z_prof], axis=-1)
    blade_c[:] = COL_TIE_GREEN
    blade_c[:, [0, 5]] = COL_TIE_DARK
    blade_c[3:5, 1:5] = COL_TIE_STRIPE
    blade_c[8:10, 1:5] = COL_TIE_STRIPE
    mb.add_grid(blade, blade_c, np.full((nb, 6, 2), 0.5), "tie", wrap_u=True, outward_ref=tie_out)

    return mb


def build_vest_layer(anat: AlexAnatomyField, mb_shirt: MeshBuilder | None = None, mb_tie: MeshBuilder | None = None) -> MeshBuilder:
    """Construct Layer 3: Independent knitted V-neck sweater vest (no pad overhang, no hourglass pinch, upper-hip hem)."""
    mb = MeshBuilder()

    NTH = 64
    th = np.linspace(-np.pi, np.pi, NTH, endpoint=False)
    ath = np.abs(th)
    y_top = np.where(
        ath <= 0.56,
        1188.0 + (1314.0 - 1188.0) * (ath / 0.56),
        np.interp(ath, [0.56, 1.45, 2.35, np.pi], [1314.0, 1304.0, 1310.0, 1308.0]),
    )

    y_lower = np.array([890., 895.8, 896.0, 900.8, 901.0, 906.8, 907.0, 913.8, 914.0, 920., 926., 934., 944., 956., 972., 992., 1016., 1044., 1076., 1112., 1152.])
    fracs = np.linspace(0.0, 1.0, 10)[1:]
    NY = len(y_lower) + len(fracs)

    YG = np.zeros((NY, NTH), dtype=float)
    TG = np.repeat(th[None, :], NY, axis=0)
    YG[: len(y_lower)] = y_lower[:, None]
    for k, fk in enumerate(fracs):
        YG[len(y_lower) + k] = 1152.0 + fk * (y_top - 1152.0)

    r_body = anat.torso_r(YG, TG)
    r_pants = anat.pants_r(YG, TG)

    r_chest_line = anat.torso_r(np.full_like(TG, 1140.0), TG) + 10.5
    r_hip_line = np.maximum(
        anat.torso_r(np.full_like(TG, 910.0), TG) + 9.8,
        anat.pants_r(np.full_like(TG, 910.0), TG) + 8.0,
    )
    t_drape = smoothstep((YG - 910.0) / (1140.0 - 910.0))
    r_straight = (1.0 - t_drape) * r_hip_line + t_drape * r_chest_line

    r_min_req = np.maximum(r_body + 9.5, np.where(YG <= 952.0, r_pants + 8.0, 0.0))
    r_vest = np.where(
        YG <= 1145.0,
        np.maximum(r_min_req, r_straight),
        r_body + np.interp(YG, [1145., 1240., 1315.], [10.5, 9.5, 8.5]),
    )

    tie_clear = 5.5 * smoothstep((0.40 - ath) / 0.25) * smoothstep((YG - 1140.0) / 25.0) * smoothstep((1235.0 - YG) / 35.0)
    r_vest += tie_clear

    bunch = 1.6 * np.exp(-((YG - 936.0) / 14.0) ** 2) * smoothstep((YG - 918.0) / 8.0) * smoothstep((2.2 - ath) / 0.8)
    r_vest += bunch

    rib_snug = -1.0 * smoothstep((920.0 - YG) / 22.0) * smoothstep((YG - 888.0) / 10.0)
    r_vest = np.maximum(r_min_req, r_vest + rib_snug)

    X = r_vest * np.sin(TG)
    Z = r_vest * np.cos(TG)

    mask = np.ones((NY - 1, NTH), dtype=bool)
    iy0, iy1 = len(y_lower) - 1, len(y_lower) + 6  # rows 20..27 (y=1152..1280)
    mask[iy0:iy1, 45:52] = False
    mask[iy0:iy1, 12:19] = False

    def shape_vest_armhole(X_arr, Y_arr, Z_arr, sign):
        c_min = 45 if sign > 0 else 12
        c_max = 52 if sign > 0 else 19
        loop = []
        for ic in range(c_min, c_max):
            loop.append((iy0, ic))
        for iy in range(iy0, iy1):
            loop.append((iy, c_max))
        for ic in range(c_max, c_min, -1):
            loop.append((iy1, ic))
        for iy in range(iy1, iy0, -1):
            loop.append((iy, c_min))

        c_mid = 0.5 * (c_min + c_max)
        half_c = 0.5 * (c_max - c_min)
        iy_mid = 0.5 * (iy0 + iy1)
        half_y = 0.5 * (iy1 - iy0)

        for iy, ic in loop:
            u_z = (c_mid - ic) / half_c if sign > 0 else (ic - c_mid) / half_c
            v_y = (iy - iy_mid) / half_y
            ang = np.arctan2(v_y, u_z)
            ca, sa = np.cos(ang), np.sin(ang)
            y_t = 1221.0 + 53.0 * sa
            z_t = -1.0 + 56.0 * ca * (0.94 - 0.08 * sa)
            x_t = sign * (143.0 + 12.0 * np.maximum(0.0, sa) - 2.0 * np.maximum(0.0, -sa))
            X_arr[iy, ic] = x_t
            Y_arr[iy, ic] = y_t
            Z_arr[iy, ic] = z_t
        # Smoothly match upper shoulder strap rows (iy1+1 .. NY-1) & front/back edges to avoid corner notches
        for ic_n in (c_min - 1, c_max + 1):
            for iy in range(iy0, iy1 + 1):
                ic_arm = c_min if abs(ic_n - c_min) <= 1 else c_max
                X_arr[iy, ic_n] = 0.60 * X_arr[iy, ic_n] + 0.40 * X_arr[iy, ic_arm]
        for ic in range(c_min, c_max + 1):
            for iy_up in range(iy1 + 1, NY):
                f_up = 0.55 * (1.0 - (iy_up - iy1 - 1) / max(1, NY - iy1 - 1))
                X_arr[iy_up, ic] = (1.0 - f_up) * X_arr[iy_up, ic] + f_up * X_arr[iy1, ic]
        # Filter armhole loop perimeter itself so corner transitions are silk-smooth ovals (no pointed horns!)
        pts_l = np.array([[X_arr[iy, ic], Y_arr[iy, ic], Z_arr[iy, ic]] for iy, ic in loop])
        for _ in range(4):
            pts_l = 0.50 * pts_l + 0.25 * np.roll(pts_l, 1, axis=0) + 0.25 * np.roll(pts_l, -1, axis=0)
        for idx_k, (iy, ic) in enumerate(loop):
            X_arr[iy, ic], Y_arr[iy, ic], Z_arr[iy, ic] = pts_l[idx_k]
        return loop

    loop_L = shape_vest_armhole(X, YG, Z, 1.0)
    loop_R = shape_vest_armhole(X, YG, Z, -1.0)

    # Horizontal-only clearance dirs for lower trousers/shorts so waistband stripe rows stay razor-flat in Y!
    pants_xz_dirs = np.c_[anat.pants_sample_dirs[:, 0], np.zeros(len(anat.pants_sample_dirs)), anat.pants_sample_dirs[:, 2]]
    pants_xz_dirs /= np.maximum(1e-6, np.linalg.norm(pants_xz_dirs, axis=1)[:, None])
    shorts_xz_dirs = np.c_[anat.shorts_sample_dirs[:, 0], np.zeros(len(anat.shorts_sample_dirs)), anat.shorts_sample_dirs[:, 2]]
    shorts_xz_dirs /= np.maximum(1e-6, np.linalg.norm(shorts_xz_dirs, axis=1)[:, None])

    vest_xyz = np.stack([X, YG, Z], axis=-1)
    v_flat = _push_out(vest_xyz.reshape(-1, 3), anat.skin_samples, anat.skin_sample_dirs, anat.skin_sample_tree, 6.4)
    m_low = v_flat[:, 1] <= 960.0
    v_flat[m_low] = _push_out(v_flat[m_low], anat.pants_samples, pants_xz_dirs, anat.pants_sample_tree, 6.4)
    v_flat[m_low] = _push_out(v_flat[m_low], anat.shorts_samples, shorts_xz_dirs, anat.shorts_sample_tree, 6.4)
    sh_tree = None
    sh_pts_core = None
    sh_dirs_core = None
    if mb_shirt is not None:
        s_pos, s_faces, _, _, s_tags = mb_shirt.build()
        s_nrm_all = normals(s_pos, s_faces)
        s_tri_core = (s_tags != "shirt_collar")[s_faces].all(1)
        sf_core = s_faces[s_tri_core]
        su, sv = sf_core.ravel(), np.roll(sf_core, 1, axis=1).ravel()
        sh_pts_core = np.vstack([s_pos[sf_core].mean(1), 0.5 * (s_pos[su] + s_pos[sv]), s_pos[s_tags != "shirt_collar"]])
        sn_face = np.cross(s_pos[sf_core[:, 1]] - s_pos[sf_core[:, 0]], s_pos[sf_core[:, 2]] - s_pos[sf_core[:, 0]])
        sn_face /= np.maximum(1e-8, np.linalg.norm(sn_face, axis=1)[:, None])
        sn_edge = 0.5 * (s_nrm_all[su] + s_nrm_all[sv])
        sn_edge /= np.maximum(1e-8, np.linalg.norm(sn_edge, axis=1)[:, None])
        sh_dirs_core = np.vstack([sn_face, sn_edge, s_nrm_all[s_tags != "shirt_collar"]])
        keep_sh = (sh_pts_core[:, 1] <= 1315.0) & (np.abs(sh_pts_core[:, 0]) <= 162.0)
        sh_pts_core = sh_pts_core[keep_sh]
        sh_dirs_core = sh_dirs_core[keep_sh]
        if len(sh_pts_core):
            sh_tree = cKDTree(sh_pts_core)
            m_below_v = (v_flat[:, 1] <= 1315.0) & ((np.abs(v_flat[:, 0]) > 42.0) | (v_flat[:, 1] < 1192.0))
            v_flat[m_below_v] = _push_out(v_flat[m_below_v], sh_pts_core, sh_dirs_core, sh_tree, 3.8, max_dist=22.0)
    vest_xyz = v_flat.reshape(NY, NTH, 3)

    for ic in range(NTH):
        ic_s = (NTH - ic) % NTH
        if ic < ic_s:
            xm = 0.5 * (abs(vest_xyz[:, ic, 0]) + abs(vest_xyz[:, ic_s, 0]))
            ym = 0.5 * (vest_xyz[:, ic, 1] + vest_xyz[:, ic_s, 1])
            zm = 0.5 * (vest_xyz[:, ic, 2] + vest_xyz[:, ic_s, 2])
            vest_xyz[:, ic, 0] = -xm if 0 < ic < 32 else (xm if ic > 32 else 0.0)
            vest_xyz[:, ic_s, 0] = -vest_xyz[:, ic, 0]
            vest_xyz[:, ic, 1] = vest_xyz[:, ic_s, 1] = ym
            vest_xyz[:, ic, 2] = vest_xyz[:, ic_s, 2] = zm
    vest_xyz[:, 0, 0] = 0.0
    vest_xyz[:, 32, 0] = 0.0

    vest_col = np.broadcast_to(COL_VEST_IVORY, (NY, NTH, 4)).copy()
    vest_col[0:10] = COL_VEST_RIB
    vest_col[2:4] = COL_VEST_HEM_STR
    vest_col[6:8] = COL_VEST_HEM_STR
    vest_col[0:10:2, ::2] = 0.90 * vest_col[0:10:2, ::2] + 0.10 * COL_VEST_RIB_STR
    vest_col[9] = COL_VEST_SHAD

    vest_uv = np.full((NY, NTH, 2), 0.5, dtype=float)
    vest_uv[:, :, 1] = np.repeat(np.linspace(0.0, 1.0, NY)[:, None], NTH, axis=1)

    def torso_out(pts):
        return np.c_[pts[:, 0], np.zeros(len(pts)), pts[:, 2]]

    mb.add_grid(vest_xyz, vest_col, vest_uv, "vest_torso", wrap_u=True, mask=mask, outward_ref=torso_out)

    # Chord-safe push keeping lower cuff rows (y<=945) horizontally cleared (no Y-wobble on stripes!)
    v_faces = _quad_to_tris(mb.quads[-1])
    flat_v = vest_xyz.reshape(-1, 3)
    all_v_mask = flat_v[:, 1] > 945.0
    flat_v = _push_triangles_out(
        flat_v, v_faces, all_v_mask,
        anat.skin_samples, anat.skin_sample_dirs, anat.skin_sample_tree, 6.8, iters=3,
    )
    low_v_mask = flat_v[:, 1] <= 965.0
    flat_v = _push_triangles_out(
        flat_v, v_faces, low_v_mask,
        anat.pants_samples, pants_xz_dirs, anat.pants_sample_tree, 7.0, iters=3,
    )
    flat_v = _push_triangles_out(
        flat_v, v_faces, low_v_mask,
        anat.shorts_samples, shorts_xz_dirs, anat.shorts_sample_tree, 7.0, iters=3,
    )
    if sh_tree is not None:
        m_cover = (flat_v[:, 1] <= 1315.0) & ((np.abs(flat_v[:, 0]) > 42.0) | (flat_v[:, 1] < 1192.0))
        flat_v = _push_triangles_out(
            flat_v, v_faces, m_cover,
            sh_pts_core, sh_dirs_core, sh_tree, 3.8, iters=4,
        )
    v_grid_tmp = flat_v.reshape(NY, NTH, 3)
    # Lock exact horizontal height y_lower on waistband cuff (rows 0..9) + smooth XZ radius evenly across rows 0..14!
    v_grid_tmp[:10, :, 1] = y_lower[:10, None]
    for _ in range(4):
        sl_xz = v_grid_tmp[0:15, :, [0, 2]]
        v_grid_tmp[0:15, :, [0, 2]] = 0.5 * sl_xz + 0.25 * np.roll(sl_xz, 1, axis=1) + 0.25 * np.roll(sl_xz, -1, axis=1)
    flat_v = v_grid_tmp.reshape(-1, 3)
    flat_v = _push_out(flat_v, anat.skin_samples, anat.skin_sample_dirs, anat.skin_sample_tree, 6.8)
    m_vlow = flat_v[:, 1] <= 965.0
    flat_v[m_vlow] = _push_out(flat_v[m_vlow], anat.pants_samples, pants_xz_dirs, anat.pants_sample_tree, 7.1)
    flat_v[m_vlow] = _push_out(flat_v[m_vlow], anat.shorts_samples, shorts_xz_dirs, anat.shorts_sample_tree, 7.1)
    if sh_tree is not None:
        m_cover2 = (flat_v[:, 1] <= 1315.0) & ((np.abs(flat_v[:, 0]) > 42.0) | (flat_v[:, 1] < 1192.0))
        flat_v[m_cover2] = _push_out(flat_v[m_cover2], sh_pts_core, sh_dirs_core, sh_tree, 3.8, max_dist=22.0)
    v_grid_tmp = flat_v.reshape(NY, NTH, 3)
    v_grid_tmp[:10, :, 1] = y_lower[:10, None]
    flat_v = v_grid_tmp.reshape(-1, 3)
    mb.pts[-1][:] = flat_v
    vest_xyz = flat_v.reshape(NY, NTH, 3)

    # Bottom inward cuff return (thin 1.5mm hem return so inner edge stays well clear of trousers during crouch/jump)
    bot_pts = vest_xyz[0]
    in_pts = bot_pts.copy()
    rad_xy = np.hypot(in_pts[:, 0], in_pts[:, 2])
    in_pts[:, 0] *= (rad_xy - 1.5) / np.maximum(1.0, rad_xy)
    in_pts[:, 2] *= (rad_xy - 1.5) / np.maximum(1.0, rad_xy)
    in_pts[:, 1] += 2.2
    lip_grid = np.stack([bot_pts, in_pts], axis=0)
    lip_col = np.stack([np.full((NTH, 4), COL_VEST_RIB), np.full((NTH, 4), COL_VEST_SHAD)], axis=0)
    mb.add_grid(lip_grid, lip_col, np.full((2, NTH, 2), 0.5), "vest_torso", wrap_u=True, outward_ref=lambda pts: -torso_out(pts))

    # 2) Thin, Flat-Contoured Armhole Ribbing (radially smooth inward vector -> zero upper-corner horns!)
    def add_armhole_rib(loop_spec, sign: float):
        pts0 = np.array([vest_xyz[iy, ic] for iy, ic in loop_spec])
        L = len(pts0)
        c_pos = np.array([sign * 85.0, 1214.0, 0.0])
        n_surf = pts0 - c_pos[None, :]
        n_surf /= np.maximum(1e-6, np.linalg.norm(n_surf, axis=1)[:, None])
        # Outward from armhole opening centroid into vest fabric (always smooth, never flips at corners!)
        open_c = np.array([sign * 145.0, 1216.0, 0.0])
        inward = pts0 - open_c[None, :]
        inward -= (inward * n_surf).sum(1)[:, None] * n_surf
        inward /= np.maximum(1e-6, np.linalg.norm(inward, axis=1)[:, None])
        for _ in range(4):
            inward = 0.50 * inward + 0.25 * np.roll(inward, 1, axis=0) + 0.25 * np.roll(inward, -1, axis=0)
            inward -= (inward * n_surf).sum(1)[:, None] * n_surf
            inward /= np.maximum(1e-6, np.linalg.norm(inward, axis=1)[:, None])

        # Flatten relief along top shoulder ridge (pts0.y > 1245) so armhole sits seamlessly tailored
        top_flat = 1.0 - 0.72 * smoothstep((pts0[:, 1] - 1242.0) / 30.0)
        n_rel = n_surf * top_flat[:, None]
        rib_rings = np.stack([
            pts0 + 0.0 * n_rel - 0.3 * inward,
            pts0 + 1.0 * n_rel + 0.4 * inward,
            pts0 + 1.4 * n_rel + 2.2 * inward,
            pts0 + 1.4 * n_rel + 2.5 * inward,
            pts0 + 1.4 * n_rel + 4.8 * inward,
            pts0 + 1.4 * n_rel + 5.1 * inward,
            pts0 + 1.0 * n_rel + 8.5 * inward,
            pts0 + 0.05 * n_rel + 11.2 * inward,
        ], axis=0)
        rib_c = np.zeros((8, L, 4), dtype=float)
        rib_c[0] = COL_VEST_SHAD
        rib_c[1] = COL_VEST_RIB
        rib_c[2] = COL_VEST_RIB
        rib_c[3] = COL_VEST_RIB_STR
        rib_c[4] = COL_VEST_RIB_STR
        rib_c[5] = COL_VEST_RIB
        rib_c[6] = COL_VEST_RIB
        rib_c[7] = COL_VEST_SHAD

        def rib_out(pts):
            return pts - c_pos[None, :]

        mb.add_grid(rib_rings, rib_c, np.full((8, L, 2), 0.5), "vest_rib", wrap_u=True, outward_ref=rib_out)

    add_armhole_rib(loop_L, 1.0)
    add_armhole_rib(loop_R, -1.0)

    # 3) Crisp Thin V-Neck & Nape Ribbing
    pts_neck = vest_xyz[-1]
    n_neck = np.stack([np.sin(th), np.zeros_like(th) + 0.25, np.cos(th)], axis=-1)
    n_neck /= np.linalg.norm(n_neck, axis=1, keepdims=True)
    down_neck = vest_xyz[-2] - pts_neck
    down_neck /= np.maximum(1e-6, np.linalg.norm(down_neck, axis=1)[:, None])
    v_rings = np.stack([
        pts_neck + 0.0 * n_neck - 0.5 * down_neck,
        pts_neck + 1.8 * n_neck + 0.5 * down_neck,
        pts_neck + 2.4 * n_neck + 2.6 * down_neck,
        pts_neck + 2.4 * n_neck + 2.9 * down_neck,
        pts_neck + 2.4 * n_neck + 5.4 * down_neck,
        pts_neck + 2.4 * n_neck + 5.7 * down_neck,
        pts_neck + 2.0 * n_neck + 9.2 * down_neck,
        pts_neck + 0.1 * n_neck + 12.2 * down_neck,
    ], axis=0)
    v_c = np.zeros((8, NTH, 4), dtype=float)
    v_c[0] = COL_VEST_SHAD
    v_c[1] = COL_VEST_RIB
    v_c[2] = COL_VEST_RIB
    v_c[3] = COL_VEST_RIB_STR
    v_c[4] = COL_VEST_RIB_STR
    v_c[5] = COL_VEST_RIB
    v_c[6] = COL_VEST_RIB
    v_c[7] = COL_VEST_SHAD
    mb.add_grid(v_rings, v_c, np.full((8, NTH, 2), 0.5), "vest_rib", wrap_u=True, outward_ref=torso_out)

    return mb


def assign_regional_weights_and_morphs(
    anat: AlexAnatomyField,
    pos_mm: np.ndarray,
    tags: np.ndarray,
) -> Tuple[np.ndarray, np.ndarray, Dict[str, np.ndarray]]:
    """Compute regional skinning weights (no Root, no upper-arm vest pull) and morph deltas."""
    N = len(pos_mm)
    W = np.zeros((N, len(anat.body_glb.j)), dtype=float)
    x, y, z = pos_mm.T
    u = np.abs(x)

    d_t, t_idx_rel = anat.torso_v_tree.query(pos_mm, k=6)
    t_ids = anat.torso_v_ids[t_idx_rel]
    wt_dist = 1.0 / (d_t + 6.0) ** 2
    wt_dist /= wt_dist.sum(1)[:, None]
    bw_torso = (anat.skin_w[t_ids] * wt_dist[:, :, None]).sum(1)
    bw_torso[:, 0] = 0.0
    bw_torso[:, [17, 18, 19, 40, 41, 42]] = 0.0

    d_p, p_idx = anat.pants_tree.query(pos_mm, k=6)
    wp_dist = 1.0 / (d_p + 6.0) ** 2
    wp_dist /= wp_dist.sum(1)[:, None]
    pw_full = np.zeros((len(anat.pants_pos), len(anat.body_glb.j)), dtype=float)
    np.add.at(pw_full, (np.arange(len(anat.pants_pos))[:, None], anat.pants_glb.a[4]), anat.pants_glb.a[5])
    pw_tr = (pw_full[p_idx] * wp_dist[:, :, None]).sum(1)

    d_all, all_idx = anat.all_v_tree.query(pos_mm, k=6)
    wall_dist = 1.0 / (d_all + 6.0) ** 2
    wall_dist /= wall_dist.sum(1)[:, None]
    bw_full = (anat.skin_w[all_idx] * wall_dist[:, :, None]).sum(1)
    bw_full[:, 0] = 0.0

    is_sleeve_L = tags == "shirt_sleeve_L"
    is_sleeve_R = tags == "shirt_sleeve_R"
    is_sleeve = is_sleeve_L | is_sleeve_R
    is_vest = np.isin(tags, ["vest_torso", "vest_rib"])
    is_tie = tags == "tie"
    is_collar = tags == "shirt_collar"

    W[:] = bw_torso
    # Blend natural arm-socket anatomical weights around shirt torso armhole & underarm seam (zero tear on raise & combat!)
    m_sh_seam = (tags == "shirt_torso") & (u > 82.0) & (y > 1090.0)
    if m_sh_seam.any():
        f_seam = smoothstep((u[m_sh_seam] - 82.0) / 48.0) * smoothstep((y[m_sh_seam] - 1090.0) / 55.0)
        W[m_sh_seam] = (1.0 - f_seam[:, None]) * W[m_sh_seam] + f_seam[:, None] * bw_full[m_sh_seam]

    # Blend collar and upper neck/throat openings smoothly with bw_full (Chest -> Neck -> Head) so Jump/Sprint never clips neck
    if is_collar.any():
        W[is_collar] = bw_full[is_collar]
    m_nk = (~is_collar) & (~is_sleeve) & (y > 1248.0) & (u < 95.0)
    if m_nk.any():
        f_nk = smoothstep((y[m_nk] - 1248.0) / 48.0) * smoothstep((95.0 - u[m_nk]) / 45.0)
        W[m_nk] = (1.0 - f_nk[:, None]) * W[m_nk] + f_nk[:, None] * bw_full[m_nk]

    if is_tie.any():
        t_ch = smoothstep((y[is_tie] - 1140.0) / 80.0)
        t_knot = smoothstep((y[is_tie] - 1255.0) / 30.0)
        W[is_tie] = 0.0
        W[is_tie, 2] = 0.15 * (1.0 - t_ch)
        W[is_tie, 3] = 1.0 - 0.15 * (1.0 - t_ch)
        # Upper tie knot tracks Neck/Head nod subtly during Jump so chin never clips into knot
        W[is_tie] = (1.0 - 0.72 * t_knot[:, None]) * W[is_tie] + (0.72 * t_knot[:, None]) * bw_full[is_tie]

    low_blend = (~is_sleeve) & (~is_collar) & (~is_tie) & (y < 975.0)
    if low_blend.any():
        f_low = smoothstep((975.0 - y[low_blend]) / 55.0)
        W[low_blend] = (1.0 - f_low[:, None]) * W[low_blend] + f_low[:, None] * pw_tr[low_blend]
        # Blend subtle front-thigh flexion weight (LeftUpperLeg 12 / RightUpperLeg 35) at hem so crouch/jump clear trousers
        yl = y[low_blend]
        xl = x[low_blend]
        zl = z[low_blend]
        leg = smoothstep((968.0 - yl) / 170.0) * (0.20 + 0.54 * smoothstep((zl + 32.0) / 109.0))
        w_leg = np.zeros_like(W[low_blend])
        w_leg[:, 1] = 1.0 - leg
        w_leg[:, 12] = leg * smoothstep((xl + 49.0) / 98.0)
        w_leg[:, 35] = leg - w_leg[:, 12]
        f_leg = smoothstep((950.0 - yl) / 48.0) * 0.75
        W[low_blend] = (1.0 - f_leg[:, None]) * W[low_blend] + f_leg[:, None] * w_leg

    if is_vest.any():
        # Follow shoulder & upper axilla border gently along armhole without pulling chest
        m_vh = is_vest & (u > 105.0) & (y > 1100.0) & (y < 1275.0)
        if m_vh.any():
            f_vh = 0.62 * smoothstep((u[m_vh] - 105.0) / 35.0) * smoothstep((y[m_vh] - 1100.0) / 45.0)
            W[m_vh] = (1.0 - f_vh[:, None]) * W[m_vh] + f_vh[:, None] * bw_full[m_vh]
        for side_sign, sh_j in [(1.0, 16), (-1.0, 39)]:
            m_sh = is_vest & (x * side_sign > 70.0) & (y > 1190.0)
            if m_sh.any():
                f_sh = 0.42 * smoothstep((x[m_sh] * side_sign - 75.0) / 70.0) * smoothstep((y[m_sh] - 1190.0) / 70.0)
                W[m_sh] *= (1.0 - f_sh[:, None])
                W[m_sh, sh_j] += f_sh

    # Keep authentic continuous body weights (bw_full) across sleeve shoulder -> arm so skin never shears on raise!
    # Taper gently into UpperArm only at distal cuff (s_along > 125mm)
    for m_arm, sign, sh_j, ua_j in [(is_sleeve_L, 1.0, 16, 17), (is_sleeve_R, -1.0, 39, 40)]:
        if m_arm.any():
            p17, u_ax, _, _ = anat.arm_frame(sign)
            s_along = (pos_mm[m_arm] - p17[None, :]) @ u_ax
            # Query closest arm-specific vertices where possible, blending from bw_full at ring0
            t_arm = smoothstep((s_along - 25.0) / 55.0)
            t_pure = smoothstep((s_along - 125.0) / 40.0)
            d_a_sl, a_rel_sl = anat.all_v_tree.query(pos_mm[m_arm], k=4)
            wa_sl = 1.0 / (d_a_sl + 4.0) ** 2
            wa_sl /= wa_sl.sum(1)[:, None]
            w_local = (anat.skin_w[a_rel_sl] * wa_sl[:, :, None]).sum(1)
            w_Arm = np.zeros((m_arm.sum(), len(anat.body_glb.j)), dtype=float)
            w_Arm[:, ua_j] = 1.0
            W[m_arm] = (1.0 - t_pure[:, None]) * ((1.0 - t_arm[:, None]) * bw_full[m_arm] + t_arm[:, None] * w_local) + t_pure[:, None] * w_Arm

    W[:, 0] = 0.0
    w_sum = W.sum(1)
    bad = w_sum < 1e-6
    if bad.any():
        W[bad, 3] = 1.0
        w_sum = W.sum(1)
    W /= w_sum[:, None]

    top4 = W.argsort(1)[:, -4:][:, ::-1]
    w4 = np.take_along_axis(W, top4, axis=1)
    w4 = np.where(w4 > 1e-4, w4, 0.0)
    w4 /= np.maximum(1e-8, w4.sum(1))[:, None]
    j4 = np.where(w4 > 0, top4, 0).astype(np.uint16)

    b_mesh = anat.body_glb.g["meshes"][0]
    b_prim = b_mesh["primitives"][0]
    b_names = b_mesh["extras"]["targetNames"]
    p_prim = anat.pants_glb.g["meshes"][0]["primitives"][0]

    arm_v_mask = anat.skin_w[:, [17, 18, 40, 41]].sum(1) > 0.35
    arm_v_ids = np.where(arm_v_mask)[0]
    arm_tree = cKDTree(anat.skin_pos[arm_v_ids])
    d_a, a_rel = arm_tree.query(pos_mm, k=6)
    wa_dist = 1.0 / (d_a + 6.0) ** 2
    wa_dist /= wa_dist.sum(1)[:, None]
    a_ids = arm_v_ids[a_rel]

    morphs: Dict[str, np.ndarray] = {}
    outward_xz = np.c_[x, np.zeros_like(x), z]
    outward_xz /= np.maximum(1.0, np.linalg.norm(outward_xz, axis=1))[:, None]
    band_layer = (~is_sleeve) * smoothstep((995.0 - y) / 65.0)

    heavy_w = {
        "bodyMass": 0.88,
        "muscularity": 0.35,
        "shoulderWidth": 0.65,
        "chestWidth": 0.75,
        "waistWidth": 0.85,
        "hipWidth": 0.75,
    }
    heavy_skin = anat.skin_pos.copy()
    heavy_pants = anat.pants_pos.copy()

    pelvis_ids = np.where(
        (anat.skin_w[:, [1, 2, 12, 35]].sum(1) > 0.60)
        & (anat.skin_pos[:, 1] > 840.0)
        & (anat.skin_pos[:, 1] < 1040.0)
        & (np.abs(anat.skin_pos[:, 0]) < 165.0)
    )[0]

    for k in range(6):
        tname = b_names[k]
        b_delta_mm = anat.body_glb.a[b_prim["targets"][k]["POSITION"]][anat.cage_offset :].astype(float) * 1000.0
        p_delta_mm = anat.pants_glb.a[p_prim["targets"][k]["POSITION"]].astype(float) * 1000.0
        w_h = heavy_w.get(tname, 0.0)
        heavy_skin += w_h * b_delta_mm
        heavy_pants += w_h * p_delta_mm

        td = (b_delta_mm[t_ids] * wt_dist[:, :, None]).sum(1)
        if is_sleeve.any():
            td[is_sleeve] = (b_delta_mm[a_ids[is_sleeve]] * wa_dist[is_sleeve, :, None]).sum(1) * 1.12
        if k in (0, 3, 4, 5):
            tor_m = (~is_sleeve) & (~is_collar) & (y < 1185.0)
            td[tor_m] *= 1.10
            pd = (p_delta_mm[p_idx] * wp_dist[:, :, None]).sum(1)
            extra = np.maximum(0.0, ((pd - td) * outward_xz).sum(1))
            # Keep width (X) tied to torso morphs so heavy hem never flares into hanging forearms (~202mm)!
            # Apply trouser waistband flare strictly in depth (Z) + slight front-fly cushion.
            td[:, 2] += outward_xz[:, 2] * (band_layer * (extra + 1.5))
        if is_tie.any():
            td[is_tie, 0] *= 0.25
        morphs[tname] = td

    # Push heavy_hem ONLY in Z-depth over heavy pelvis skin & heavy trousers so X width never hits hanging forearms (~187mm)!
    if "bodyMass" in morphs:
        p_heavy = pos_mm.copy()
        for tname, td in morphs.items():
            p_heavy += heavy_w.get(tname, 0.0) * td
        hs_pel = heavy_skin[pelvis_ids]
        hs_tree = cKDTree(hs_pel)
        hp_tree = cKDTree(heavy_pants)
        hem_m = (~is_sleeve) & (~is_collar) & (~is_tie) & (y < 975.0)
        for _ in range(3):
            dh_s, ih_s = hs_tree.query(p_heavy)
            s_out = np.c_[np.zeros(len(p_heavy)), np.zeros(len(p_heavy)), np.sign(p_heavy[:, 2])]
            dep_s = ((p_heavy - hs_pel[ih_s]) * s_out).sum(1)
            push_s = np.where(hem_m & (dh_s < 28.0) & (np.abs(p_heavy[:, 2]) > 20.0), np.clip(6.0 - dep_s, 0.0, 12.0), 0.0)
            dh_p, ih_p = hp_tree.query(p_heavy)
            dep_p = ((p_heavy - heavy_pants[ih_p]) * s_out).sum(1)
            push_p = np.where(hem_m & (dh_p < 28.0) & (np.abs(p_heavy[:, 2]) > 20.0), np.clip(5.2 - dep_p, 0.0, 12.0), 0.0)
            push = np.maximum(push_s, push_p)
            dp_tot = s_out * push[:, None]
            p_heavy += dp_tot
            morphs["bodyMass"] += dp_tot / heavy_w["bodyMass"]

    morphs["armFit"] = np.zeros_like(pos_mm)

    for sign, side in [(1.0, "Left"), (-1.0, "Right")]:
        on_side = smoothstep((sign * x + 18.0) / 45.0)
        sleeve_side = (tags == f"shirt_sleeve_{side[0]}").astype(float)
        # Armhole corrective pushes sleeve outward along deltoid/bicep normal & keeps vest armhole clear on 2.25 rad raise
        cap_w = sleeve_side * smoothstep((y - 1165.0) / 55.0)
        under_w = sleeve_side * smoothstep((1190.0 - y) / 55.0) * smoothstep((185.0 - u) / 45.0)
        ah_vec = np.c_[
            sign * (cap_w * 5.5 + under_w * 4.5),
            cap_w * 7.5 + under_w * 3.0,
            np.tanh(z / 24.0) * (cap_w * 4.5 + under_w * 3.5),
        ]
        # Shirt torso anterior/lateral collar-armhole & axilla gusset clearance (combat + arm raise)
        st_w = (tags == "shirt_torso").astype(float) * on_side * smoothstep((u - 88.0) / 38.0) * smoothstep((y - 1090.0) / 50.0)
        ah_vec += np.c_[sign * st_w * 5.0, st_w * 5.5, np.tanh(z / 22.0) * st_w * 5.0]
        # Vest armhole clearance cushion around pectoral/scapula/axilla border
        vest_ax_w = is_vest * on_side * smoothstep((u - 102.0) / 32.0) * smoothstep((y - 1090.0) / 50.0)
        vest_top_w = vest_ax_w * smoothstep((y - 1210.0) / 45.0)
        vest_low_w = vest_ax_w * smoothstep((1210.0 - y) / 50.0)
        ah_vec += np.c_[
            -sign * vest_top_w * 2.0 + sign * vest_low_w * 6.5,
            vest_top_w * 4.0 + vest_low_w * 6.5,
            np.tanh(z / 22.0) * vest_low_w * 5.0,
        ]
        morphs[f"armhole{side}"] = ah_vec

        hip_w = (~is_sleeve) * on_side * smoothstep((960.0 - y) / 58.0) * smoothstep((z + 18.0) / 55.0)
        morphs[f"hipBreak{side}"] = np.c_[sign * hip_w * 4.5, hip_w * 6.5, hip_w * 14.5]

    return j4, w4.astype(np.float32), morphs


def export_layered_glb(
    anat: AlexAnatomyField,
    builder: MeshBuilder,
    save_path: Path,
    mesh_name: str,
    spec: dict,
):
    pos_mm, faces, col, uv, tags = builder.build()
    j4, w4, morphs = assign_regional_weights_and_morphs(anat, pos_mm, tags)

    b = copy.deepcopy(anat.template_glb)
    g = b.g
    g["meshes"][0]["name"] = mesh_name
    mesh = g["meshes"][0]
    prim = mesh["primitives"][0]

    ibm_acc = copy.deepcopy(g["accessors"][b.ibm])
    ibm_data = b.a[b.ibm].copy()

    n_verts = len(pos_mm)
    pos_m = (pos_mm / 1000.0).astype(np.float32)
    nrm = normals(pos_m, faces).astype(np.float32)
    bad_n = np.linalg.norm(nrm, axis=1) < 0.5
    nrm[bad_n] = np.array([0.0, 0.0, 1.0], dtype=np.float32)

    uv_f = uv.astype(np.float32)
    col_f = col.astype(np.float32)
    j_u16 = j4.astype(np.uint16)
    w_f = w4.astype(np.float32)
    idx_type = 5125 if n_verts > 65535 else 5123
    idx_arr = faces.reshape(-1, 1).astype(np.uint32 if idx_type == 5125 else np.uint16)
    n_idx = len(idx_arr)

    new_accs = [
        {"componentType": 5126, "type": "VEC3", "count": n_verts},
        {"componentType": 5126, "type": "VEC3", "count": n_verts},
        {"componentType": 5126, "type": "VEC2", "count": n_verts},
        {"componentType": 5126, "type": "VEC4", "count": n_verts},
        {"componentType": 5123, "type": "VEC4", "count": n_verts},
        {"componentType": 5126, "type": "VEC4", "count": n_verts},
        {"componentType": idx_type, "type": "SCALAR", "count": n_idx},
        ibm_acc,
    ]
    new_data = [pos_m, nrm, uv_f, col_f, j_u16, w_f, idx_arr, ibm_data]

    prim["attributes"] = {
        "POSITION": 0,
        "NORMAL": 1,
        "TEXCOORD_0": 2,
        "COLOR_0": 3,
        "JOINTS_0": 4,
        "WEIGHTS_0": 5,
    }
    prim["indices"] = 6
    b.ibm = 7
    g["skins"][0]["inverseBindMatrices"] = 7

    target_names = list(morphs.keys())
    prim["targets"] = []
    for k, tname in enumerate(target_names):
        acc_id = len(new_accs)
        new_accs.append({"componentType": 5126, "type": "VEC3", "count": n_verts})
        new_data.append((morphs[tname] / 1000.0).astype(np.float32))
        prim["targets"].append({"POSITION": acc_id})

    mesh["extras"] = {
        "targetNames": target_names,
        "upperFit": spec,
    }
    mesh["weights"] = [0.0] * len(target_names)
    g["accessors"] = new_accs
    b.a = new_data

    for node in g["nodes"]:
        if "mesh" in node:
            node["name"] = mesh_name.replace("Mesh", "")

    save_path.parent.mkdir(parents=True, exist_ok=True)
    save(b, save_path)
    return len(pos_mm), len(faces)


def build_all_academy_assets(anat: AlexAnatomyField, folder: Path | None = None) -> dict:
    folder = folder or (out / "upper-r1")
    layers_dir = folder / "layers"
    models_dir = folder / "models"
    layers_dir.mkdir(parents=True, exist_ok=True)
    models_dir.mkdir(parents=True, exist_ok=True)

    mb_shirt = build_shirt_layer(anat)
    mb_tie = build_tie_layer(anat)
    mb_vest = build_vest_layer(anat, mb_shirt, mb_tie)

    body_hash = hashlib.sha256((out / "creator-dev/male_base_v2.glb").read_bytes()).hexdigest()
    common_spec = {
        "revision": "upper-r1",
        "body": "male_base_v2",
        "bodyHash": body_hash,
        "rig": "humanoid_v1",
        "approval": "review_required",
    }

    shirt_info = export_layered_glb(
        anat, mb_shirt, layers_dir / "cotton_shirt.glb", "CottonShirtMesh",
        {**common_spec, "layer": 1, "material": "cotton poplin", "length": "waist-overlap", "construction": "short-sleeved collared"},
    )
    tie_info = export_layered_glb(
        anat, mb_tie, layers_dir / "tie.glb", "TieMesh",
        {**common_spec, "layer": 2, "material": "woven polyester", "length": "chest", "construction": "necktie"},
    )
    vest_info = export_layered_glb(
        anat, mb_vest, layers_dir / "sweater_vest.glb", "SweaterVestMesh",
        {**common_spec, "layer": 3, "material": "knitted wool-cotton", "length": "upper-hip", "construction": "sleeveless v-neck vest"},
    )

    mb_all = MeshBuilder()
    for part in (mb_shirt, mb_tie, mb_vest):
        offset = sum(len(p) for p in mb_all.pts)
        mb_all.pts.extend(part.pts)
        mb_all.cols.extend(part.cols)
        mb_all.uvs.extend(part.uvs)
        mb_all.tags.extend(part.tags)
        for q in part.quads:
            mb_all.quads.append(q + offset)

    src_path = out / "creator-dev/academy_shirt.glb"
    combined_spec = {
        **common_spec,
        "sourceHash": hashlib.sha256(src_path.read_bytes()).hexdigest(),
        "length": "upper-hip",
        "construction": "layered",
        "material": "knit over poplin",
        "layers": ["cotton_shirt", "tie", "sweater_vest"],
        "targetHemMm": 890.0,
    }
    all_info = export_layered_glb(anat, mb_all, models_dir / "academy_shirt.glb", "AcademyShirtMesh", combined_spec)
    return {
        "cotton_shirt": shirt_info,
        "tie": tie_info,
        "sweater_vest": vest_info,
        "academy_shirt": all_info,
    }


if __name__ == "__main__":
    anat = AlexAnatomyField()
    res = build_all_academy_assets(anat)
    print("Built academy layers:", json.dumps(res, indent=2))
