"""Phase 1 Anya Base Mesh Generator (Pre-Rigging, Neutral Gray Clay, 100% Quads).

Builds a single continuous closed genus-0 all-quad manifold mesh (V - E + F = 2)
including head (with orbital eye loops, nose, mouth loop, sculpted ears),
continuous neck, clavicle/scapula shoulder flow, torso with pectoral & abdominal
oval loops, pelvis with gluteal & hip loops, ~38-degree humanoid_v1 relaxed
A-pose arms with elbow loops and 5-finger hands, and legs with knee patella
loops, calves, ankles, and 5-toe flat feet.

Coordinates: world metres/mm, +Y up, +Z forward, +X character left, floor Y=0.
"""
from __future__ import annotations

import json
from collections import defaultdict
from math import cos, exp, pi, sin
from pathlib import Path
import numpy as np


def smooth(a: float, b: float, x: float) -> float:
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3.0 - 2.0 * t)


def bump(x: float, c: float, w: float) -> float:
    return exp(-((x - c) / w) ** 2)


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def ring(n: int, fn):
    return [fn(2.0 * pi * i / n) for i in range(n)]


class QuadCage:
    """Closed manifold all-quad mesh builder with topological disk-inset support."""

    def __init__(self):
        self.points: list[list[float]] = []
        self.faces: list[list[int]] = []
        self.regions: list[str] = []
        self.face_groups: list[str] = []
        self.loop_edges: set[tuple[int, int]] = set()
        self.head_crown_centers: list[int] = []

    def add(self, p, region: str) -> int:
        self.points.append([float(p[0]), float(p[1]), float(p[2])])
        self.regions.append(region)
        return len(self.points) - 1

    def add_face(self, quad: list[int], group: str):
        assert len(quad) == 4 and len(set(quad)) == 4, f"Invalid quad: {quad}"
        self.faces.append(list(quad))
        self.face_groups.append(group)

    def bridge(self, a: list[int], b: list[int], skip=(), group: str = "body"):
        assert len(a) == len(b)
        for i in range(len(a)):
            if i not in skip:
                self.add_face([a[i], a[i - 1], b[i - 1], b[i]], group)

    def cap_quads(self, loop: list[int], region: str, group: str):
        """Cap an even-length circular tip cleanly with 100% quads."""
        n = len(loop)
        assert n >= 8 and n % 2 == 0, f"Unsupported cap loop length: {n}"
        if n == 16:
            pts = np.array([self.points[i] for i in loop])
            perim = [
                (4, 2), (4, 3), (4, 4),
                (3, 4), (2, 4), (1, 4), (0, 4),
                (0, 3), (0, 2), (0, 1), (0, 0),
                (1, 0), (2, 0), (3, 0), (4, 0), (4, 1),
            ]
            grid = {}
            for idx, rc in enumerate(perim):
                grid[rc] = loop[idx]
            for r in (1, 2, 3):
                v = r / 4.0
                for c_col in (1, 2, 3):
                    u = c_col / 4.0
                    p_tb = (1 - v) * np.array(self.points[grid[(0, c_col)]]) + v * np.array(self.points[grid[(4, c_col)]])
                    p_lr = (1 - u) * np.array(self.points[grid[(r, 0)]]) + u * np.array(self.points[grid[(r, 4)]])
                    c00 = np.array(self.points[grid[(0, 0)]])
                    c04 = np.array(self.points[grid[(0, 4)]])
                    c40 = np.array(self.points[grid[(4, 0)]])
                    c44 = np.array(self.points[grid[(4, 4)]])
                    p_bi = (1 - u) * (1 - v) * c00 + u * (1 - v) * c04 + (1 - u) * v * c40 + u * v * c44
                    p_co = p_tb + p_lr - p_bi
                    dome = 16.0 * sin(pi * u) * sin(pi * v)
                    p_co[1] += dome
                    if c_col == 2:
                        p_co[0] = 0.0
                    grid[(r, c_col)] = self.add(p_co, region)
            for r in range(4):
                for c_col in range(4):
                    self.add_face(
                        [grid[(r, c_col)], grid[(r, c_col + 1)], grid[(r + 1, c_col + 1)], grid[(r + 1, c_col)]],
                        group,
                    )
            return
        center = self.add(np.mean([self.points[i] for i in loop], 0), region)
        for k in range(0, n, 2):
            self.add_face([center, loop[k - 1], loop[k], loop[(k + 1) % n]], group)

    def mark_loop(self, vert_cycle: list[int]):
        for a, b in zip(vert_cycle, vert_cycle[1:] + vert_cycle[:1]):
            self.loop_edges.add((min(a, b), max(a, b)))

    def orient_and_verify(self):
        edges = defaultdict(list)
        for i, f in enumerate(self.faces):
            for a, b in zip(f, f[1:] + f[:1]):
                edges[min(a, b), max(a, b)].append((i, a < b))
        adj = defaultdict(list)
        for e, pairs in edges.items():
            assert len(pairs) == 2, f"Non-manifold edge {e}: {pairs}"
            (a, u), (b, v) = pairs
            adj[a].append((b, u == v))
            adj[b].append((a, u == v))
        flip = {0: False}
        todo = [0]
        while todo:
            a = todo.pop()
            for b, x in adj[a]:
                if b not in flip:
                    todo.append(b)
                    flip[b] = flip[a] ^ x
                assert flip[b] == (flip[a] ^ x), "Non-orientable manifold"
        assert len(flip) == len(self.faces), "Disconnected components"
        euler = len(self.points) - len(edges) + len(flip)
        assert euler == 2, f"Euler != 2: {euler} (V={len(self.points)}, E={len(edges)}, F={len(flip)})"
        self.faces = [f[::-1] if flip[i] else f for i, f in enumerate(self.faces)]
        # Ensure outward signed volume > 0
        p = np.array(self.points, dtype=float)
        q = np.array(self.faces, dtype=int)
        tris = q[:, [0, 1, 2, 0, 2, 3]].reshape(-1, 3)
        x, y, z = p[tris].transpose(1, 0, 2)
        if (x * np.cross(y, z)).sum() < 0:
            self.faces = [f[::-1] for f in self.faces]
        return len(edges)

    def inset_disk(
        self,
        face_ids: list[int],
        shrink: float = 0.28,
        push_normal: float = 0.0,
        group: str = "loop",
        round_weight: float = 0.35,
    ) -> tuple[list[int], list[int]]:
        """Insert a concentric quad ring around a topological disk of faces.
        Preserves 100% quads and Euler characteristic (dV - dE + dF = L - 2L + L = 0).
        Returns (outer_boundary_cycle, inner_boundary_cycle).
        """
        disk_set = set(face_ids)
        # Directed boundary half-edges where edge is used only once inside disk_set
        dir_count = defaultdict(list)
        for fid in face_ids:
            f = self.faces[fid]
            for a, b in zip(f, f[1:] + f[:1]):
                dir_count[(min(a, b), max(a, b))].append((a, b))
        next_vert = {}
        for _, pairs in dir_count.items():
            if len(pairs) == 1:
                a, b = pairs[0]
                assert a not in next_vert, "Disk boundary is non-simple"
                next_vert[a] = b
        start = min(next_vert.keys())
        cycle = [start]
        cur = next_vert[start]
        while cur != start:
            cycle.append(cur)
            cur = next_vert[cur]
        assert len(cycle) == len(next_vert), "Disk boundary has multiple loops"

        pts = np.array(self.points, dtype=float)
        center = pts[cycle].mean(axis=0)
        # Compute average disk normal
        n_avg = np.zeros(3)
        for fid in face_ids:
            v0, v1, v2, v3 = [pts[k] for k in self.faces[fid]]
            n_avg += np.cross(v2 - v0, v3 - v1)
        n_norm = np.linalg.norm(n_avg)
        if n_norm > 1e-9:
            n_avg /= n_norm

        # Fit circular/elliptical radius around center for smooth anatomical loops
        rel = pts[cycle] - center
        radii = np.linalg.norm(rel, axis=1)
        mean_r = radii.mean()

        cycle_set = set(cycle)
        inner_map: dict[int, int] = {}
        L = len(cycle)
        for idx, vid in enumerate(cycle):
            p_b = pts[vid].copy()
            r_cur = radii[idx] if radii[idx] > 1e-6 else mean_r
            p_circle = center + (p_b - center) * (mean_r / r_cur)
            p_target = (1.0 - round_weight) * p_b + round_weight * p_circle
            p_new = lerp(p_target, center, shrink) + n_avg * push_normal
            inner_map[vid] = self.add(p_new, self.regions[vid])

        # Rewire disk faces onto inner boundary vertices
        for fid in face_ids:
            self.faces[fid] = [inner_map[v] if v in cycle_set else v for v in self.faces[fid]]

        inner_cycle = [inner_map[v] for v in cycle]
        # Stitch outer cycle to inner cycle matching face orientation
        for i in range(L):
            b0, b1 = cycle[i], cycle[(i + 1) % L]
            r0, r1 = inner_cycle[i], inner_cycle[(i + 1) % L]
            self.add_face([b0, b1, r1, r0], group)

        self.mark_loop(cycle)
        self.mark_loop(inner_cycle)
        return cycle, inner_cycle


def build_anya_phase1():
    c = QuadCage()
    add = c.add

    # =========================================================================
    # 1. TORSO & PELVIS (Y = 778 .. 1172 mm, 40 vertices around, X=0 center seam)
    #    Anatomical landmarks aligned to humanoid_v1 + Reference 2 silhouette:
    #    - Pelvis / Gluteal max width ~ 282 mm (X = +/-141 mm at Y=826)
    #    - Natural waist ~ 192 mm (X = +/-96 mm at Y=974)
    #    - Youthful bust / ribcage ~ 232 mm (X = +/-116 mm at Y=1112)
    #    - Suprasternale / clavicle width ~ 238 mm at Y=1172
    # =========================================================================
    sections = [
        # (y, rx, rz_ellip, z_off, zone)
        (778, 134, 80, -6, "hip"),
        (806, 139, 86, -8, "hip"),
        (836, 140, 89, -8, "hip"),
        (868, 131, 83, -5, "hip"),
        (902, 114, 75, -1, "torso"),
        (938, 100, 69, 2, "torso"),
        (974, 96, 67, 4, "torso"),
        (1008, 101, 70, 4, "torso"),
        (1042, 108, 74, 3, "torso"),
        (1078, 113, 77, 1, "torso"),
        (1112, 116, 79, -1, "torso"),
        (1144, 118, 79, -3, "torso"),
        (1172, 119, 77, -5, "torso"),
    ]
    torso_rows = []
    torso_face_grid = []  # grid[row_pair][col] for precise anatomical disk selection

    for y, rx, rz, z0, region in sections:
        def sec(t):
            ca, sa = cos(t), sin(t)
            x = rx * ca
            # Front torso shaping (+Z when sa > 0)
            bust = 14.5 * bump(y, 1112, 40) * bump(abs(x), 47, 29) * max(0.0, sa)
            clav_hollow = -2.2 * bump(y, 1168, 22) * bump(x, 0, 24) * max(0.0, sa)
            ab_full = 4.0 * bump(y, 905, 55) * bump(x, 0, 48) * max(0.0, sa)
            # Back torso shaping (-Z when sa < 0)
            glute = -14.0 * bump(y, 824, 42) * bump(abs(x), 52, 34) * max(0.0, -sa)
            glute_cleft = 6.0 * bump(x, 0, 13) * bump(y, 820, 48) * max(0.0, -sa)
            lumbar_lord = 5.5 * bump(y, 955, 58) * bump(x, 0, 44) * max(0.0, -sa)
            spine_groove = 4.0 * bump(x, 0, 15) * bump(y, 1045, 115) * max(0.0, -sa)
            scapula = -4.0 * bump(y, 1138, 38) * bump(abs(x), 48, 26) * max(0.0, -sa)
            z = z0 + rz * sa + bust + clav_hollow + ab_full + glute + glute_cleft + lumbar_lord + spine_groove + scapula
            y_out = y + 8.0 * (abs(ca) ** 4) * bump(y, 1172, 24)
            return add([x, y_out, z], region)

        row = ring(40, sec)
        # Snap exact X=0 symmetry seam
        for idx in (10, 30):
            c.points[row[idx]][0] = 0.0
        torso_rows.append(row)
        if len(torso_rows) > 1:
            row_fids = []
            prev_r = torso_rows[-2]
            for col in range(40):
                fid = len(c.faces)
                c.add_face([prev_r[col], prev_r[col - 1], row[col - 1], row[col]], region)
                row_fids.append(fid)
            torso_face_grid.append(row_fids)

    # Mark waist & ribcage rings for loop visibility
    c.mark_loop(torso_rows[6])   # waist
    c.mark_loop(torso_rows[10])  # bust line

    # =========================================================================
    # 2. CLAVICLE / TRAPEZIUS COLLAR BRIDGE (exact 16-vert Neck + 20-vert Armholes)
    #    Front panel i=4..16 (13 cols, u=+6..0..-6), Back panel i=24..36 (13 cols)
    #    Outer 2 spans merge at k=6 (u in {6,5,4} and {-4,-5,-6}) -> leaves:
    #      Front neck arc: u=+4..-4 (8 edges)
    #      Back neck arc:  u=-4..+4 inner (8 edges)
    #      Total Neck Ring = 16 vertices!
    #    Armhole: 8 underarm torso edges + 6 front panel edges + 6 back panel edges = 20 vertices!
    # =========================================================================
    split = torso_rows[-1]
    ridge = {}
    panels = []
    for sign, start in [(1, 4), (-1, 24)]:
        panel = [split[start:start + 13]]
        for k in range(1, 7):
            t = k / 6.0
            row = []
            for i in range(13):
                u = (6 - i) * sign
                q = abs(u)
                # Outer wing edges q >= 4 meet at shoulder ridge k=6
                a = min(4.0, q) * (pi / 8.0)  # q=4 -> pi/2 (lateral neck side)
                span = max(0.0, q - 4.0) / 2.0
                if k == 6 and q >= 4 and u in ridge:
                    row.append(ridge[u])
                    continue
                x0, y0, z0 = c.points[panel[0][i]]
                tx = (1.0 if u > 0 else (-1.0 if u < 0 else 0.0)) * (41.0 * sin(a) + 96.0 * span)
                ty = 1246.0 - 38.0 * span - (16.0 if sign > 0 else 2.0) * (cos(a) ** 2)
                tz = -7.0 + sign * 39.0 * cos(a)
                nx = lerp(x0, tx, t) + 6.0 * (u / 6.0) * sin(pi * t)
                if u == 0:
                    nx = 0.0
                nz = lerp(z0, tz, t) + sign * sin(pi * t) * (8.0 + 4.0 * bump(q, 3.0, 2.0))
                row.append(add([nx, lerp(y0, ty, t), nz], "shoulder"))
                if k == 6 and q >= 4:
                    ridge[u] = row[-1]
            c.bridge(panel[-1], row, [0], group="shoulder")
            panel.append(row)
        panels.append(panel)

    # Assemble 16-vert Neck ring starting at front-center X=0 (+Z), CCW looking down:
    # front[-1] runs from u=+6 (i=0) to u=-6 (i=12).
    # u=0 is index 6. Front +X->0->-X: front[-1][6:1:-1] is u=0,+1,+2,+3,+4 (len 5)
    # Wait: let's order CCW looking from +Y down: (+Z)->(+X)->(-Z)->(-X):
    # u = 0,+1,+2,+3,+4 on front (indices 6,5,4,3,2), then back u=+3,+2,+1,0,-1,-2,-3 (back[-1][3..9]?! Check sign=-1 order!)
    # Check panel[1] (sign=-1): i=0..12 => u = -6..+6! So back[-1][6] is u=0, back[-1][9] is u=+3, back[-1][3] is u=-3, back[-1][10] is u=+4, back[-1][2] is u=-4!
    front, back = panels
    # Check front[-1][2] == ridge[+4] == back[-1][10] and front[-1][10] == ridge[-4] == back[-1][2]!
    assert front[-1][2] == back[-1][10] and front[-1][10] == back[-1][2]
    neck_ring = [
        front[-1][6], front[-1][5], front[-1][4], front[-1][3], front[-1][2],  # 0..4: +Z center -> +X shoulder ridge
        back[-1][9], back[-1][8], back[-1][7], back[-1][6], back[-1][5], back[-1][4], back[-1][3],  # 5..11: back right->center->left
        front[-1][10], front[-1][9], front[-1][8], front[-1][7],  # 12..15: -X ridge -> +Z front
    ]
    c.mark_loop(neck_ring)

    # =========================================================================
    # 3. NECK & SEAMLESS ANIME HEAD (fitted to Anya V2 cranial/facial bounds)
    #    Neck: Y = 1236 .. 1298 mm | Jaw/Chin: Y = 1312 mm | Eyes: Y = 1394 mm | Crown: Y = 1518 mm
    # =========================================================================
    last = neck_ring
    neck_levels = [
        (1248, 41, 38, -7),
        (1264, 37, 35, -8),
        (1280, 36, 35, -8),
        (1296, 37, 37, -5),
    ]
    for y, rx, rz, z0 in neck_levels:
        row = []
        for idx in range(16):
            th = 2.0 * pi * idx / 16.0
            sx = sin(th)
            cz = cos(th)
            scm = 1.4 * bump(abs(th), 0.7, 0.35) * smooth(1296, 1248, y)
            x = (rx + 1.2 * (cos(th) ** 2)) * sx
            z = z0 + rz * cz + scm
            if idx in (0, 8):
                x = 0.0
            row.append(add([x, y, z], "neck"))
        c.bridge(last, row, group="neck")
        last = row
    c.mark_loop(last)

    head_rows = []
    # Concentrating anterior facial angles so col 2 sits directly over eye X~31mm without touching X=0 midline
    half_deg = [0.0, 15.0, 41.0, 66.0, 90.0, 115.0, 138.0, 160.0, 180.0]
    head_thetas = [d * pi / 180.0 for d in half_deg] + [(360.0 - d) * pi / 180.0 for d in reversed(half_deg[1:-1])]
    # Exact Anya cranial/facial landmarks (in world mm, ground=0):
    # Wider anime skull crown matching Anya V2 silhouette cleanly (head height ~206mm, crown ~1516mm)
    # (row_name, y_front, y_back, rx, z_front, z_back)
    head_profile = [
        ("submental", 1312, 1320, 44, 62, -46),
        ("chin_jaw",  1318, 1340, 56, 86, -64),
        ("mouth",     1342, 1362, 65, 95, -75),
        ("cheek",     1368, 1386, 71, 100, -82),
        ("eye_mid",   1394, 1412, 74, 102, -85),
        ("brow",      1424, 1438, 75, 101, -86),
        ("forehead",  1456, 1464, 73, 95, -83),
        ("parietal",  1486, 1488, 65, 81, -72),
        ("crown_rim", 1506, 1505, 48, 57, -53),
    ]
    head_grid = []
    for rname, yf, yb, rx, zf, zb in head_profile:
        row = []
        for idx, th in enumerate(head_thetas):
            sx = sin(th)
            cz = cos(th)
            t_front = max(0.0, cz)
            y = lerp(yb, yf, 0.5 + 0.5 * cz)
            # Clean gentle anime chin curve (zero beak/knob)
            chin_v = -2.0 * bump(idx if idx <= 8 else 16 - idx, 0, 2.2) if rname == "chin_jaw" else 0.0
            w_scale = 0.80 if rname == "submental" else (0.90 if rname == "chin_jaw" else 1.0)
            x = rx * w_scale * sx
            if rname == "chin_jaw":
                z_ell = lerp(zb, zf, 0.5 + 0.5 * cz) + 3.0 * (t_front ** 2)
            else:
                z_ell = 0.5 * (zf + zb) + 0.5 * (zf - zb) * cz
            # Delicate anime nose apex at cheek/eye bridge & soft eye sockets centered at eye_mid..brow
            nose = 0.0
            if rname == "cheek" and idx == 0:
                nose = 5.5
            elif rname == "eye_mid" and idx == 0:
                nose = 3.0
            elif rname == "mouth" and idx == 0:
                nose = 1.5
            if rname in ("eye_mid", "brow") and 14 < abs(x) < 54 and cz > 0.55:
                z_ell -= 2.2 * bump(abs(abs(x) - 31.0), 0.0, 14.0)
            if idx in (0, 8):
                x = 0.0
            row.append(add([x, y + chin_v, z_ell + nose], "head"))
        row_fids = []
        for col in range(16):
            fid = len(c.faces)
            c.add_face([last[col], last[col - 1], row[col - 1], row[col]], "head")
            row_fids.append(fid)
        head_grid.append(row_fids)
        head_rows.append(row)
        last = row

    c.cap_quads(last, "head", "head")

    # =========================================================================
    # 4. PELVIS -> DUAL LEGS (24 vertices per leg) & FLAT 5-TOE FEET
    # =========================================================================
    seam = [add([0.0, y, z], "hip") for y, z in [(772, 34), (769, -4), (772, -44)]]
    arm_holes = []
    leg_holes = []
    for s, start in [(1, 0), (-1, 20)]:
        near, far = panels[::s]
        hole = (
            torso_rows[-1][start:start + 5]
            + [r[0] for r in near[1:]]
            + [r[-1] for r in far[5:0:-1]]
            + [torso_rows[-1][i] for i in range(start - 4, start)]
        )
        arm_holes.append((s, hole if s == 1 else hole[:1] + hole[:0:-1]))
        hip_loop = [torso_rows[0][(start + i * s) % 40] for i in range(-10, 11)] + seam
        leg_holes.append((s, hip_loop[10:] + hip_loop[:10]))

    leg_patella_disks = []
    for s, last_leg in leg_holes:
        leg_rows = []
        leg_fids = []
        leg_sec = [
            # (y, x, rx, rz, z0)
            (772, 70, 65, 74, -4),
            (744, 71, 63, 71, -2),
            (712, 72, 60, 68, 1),
            (676, 72, 59, 66, 3),
            (634, 72, 56, 62, 4),
            (592, 72, 51, 56, 4),
            (552, 72, 46, 51, 3),
            (516, 72, 42, 46, 2),
            (486, 72, 39, 43, 1),
            # 4 dense knee articulation loops (patella front / popliteal crease back)
            (464, 72, 38, 41, 1),
            (448, 72, 38, 41, 0),
            (432, 72, 37, 40, -1),
            (414, 72, 37, 41, -3),
            # Asymmetric gastrocnemius calf
            (382, 73, 40, 44, -7),
            (346, 74, 42, 48, -11),
            (312, 74, 42, 49, -12),
            (278, 73.5, 39, 46, -12),
            (242, 73, 34, 41, -10),
            (204, 72.5, 29, 35, -7),
            (166, 72, 25, 31, -5),
            (128, 72, 22.5, 28, -4),
            # Ankle & Heel
            (102, 72, 22.5, 28, -3),
            (86, 72, 24.5, 30, -2),
            (74, 72, 25.5, 34, 0),
            (60, 72, 26, 41, 4),
            (38, 72, 27, 45, 5),
            (13, 72, 28, 45, 5),
            (2.5, 72, 24, 39, 5),
        ]
        top_r = mid_r = bot_r = None
        for y, x0, rx, rz, z0 in leg_sec:
            def lp(t):
                a, b = cos(t), sin(t)
                X = x0 + rx * a - 3.5 * bump(y, 490, 32) * (max(0.0, -a) ** 3)
                # Subtle lateral/medial malleolus at ankle y=78
                if 66 <= y <= 92:
                    X += 2.5 * bump(y, 78, 10) * abs(a) ** 3
                Z = z0 + rz * b + (6.0 * bump(y, 450, 18) + 2.5 * bump(y, 325, 85)) * (max(0.0, b) ** 6)
                return add([s * X, y, Z], "leg" if y > 102 else "foot")

            row = ring(24, lp)
            fids = []
            for idx_col in range(24):
                if y in (38, 13) and idx_col in range(2, 12):
                    continue
                fid = len(c.faces)
                c.add_face([last_leg[idx_col], last_leg[idx_col - 1], row[idx_col - 1], row[idx_col]], "leg" if y > 102 else "foot")
                fids.append(fid)
            leg_fids.append((y, fids))
            leg_rows.append(row)
            if y == 60:
                top_r = row
            elif y == 38:
                mid_r = row
            elif y == 13:
                bot_r = row
            last_leg = row
        c.cap_quads(last_leg, "foot", "foot")

        # Mark knee crease and ankle rings
        c.mark_loop(leg_rows[10])  # patella Y=448
        c.mark_loop(leg_rows[23])  # ankle Y=74

        # Anterior patella patch centered cleanly on vertex 6 (+Z): cols 5, 6, 7, 8
        pat_fids = []
        for y_val, fl in leg_fids:
            if y_val in (448, 432):
                pat_fids.extend(fl[5:9])
        leg_patella_disks.append(pat_fids)

        # Instep & Forefoot -> 5 distinct splayed toes on floor Y=0
        last_foot = top_r[1:12] + [mid_r[11]] + bot_r[1:12][::-1] + [mid_r[1]]
        last_foot = last_foot[5:] + last_foot[:5]
        instep_rows = [
            (50, 71, 29, 59, 3.2),
            (72, 70, 33, 51, 3.0),
            (94, 69, 38, 41, 1.5),
            (113, 69, 41, 33, 0.0),
            (126, 69, 42, 29, 0.0),
            (138, 69, 41, 25, 0.6),
        ]
        for z, x0, rx, h, base in instep_rows:
            def fp(t):
                a, b = cos(t), sin(t)
                Y = base + (h - base) * (
                    (max(0.0, a) ** 0.85 + 0.14 * (1.0 - max(0.0, a) ** 0.85))
                    if a > 0
                    else 0.14 * (1.0 - abs(a) ** 0.45)
                )
                Y += 9.5 * bump(z, 60, 30) * max(0.0, b) * (1.0 - max(0.0, a))
                return add([s * (x0 - rx * b), Y, z + 5.0 * b], "foot")

            row = ring(24, fp)
            if z == 50:
                for i_rec in mid_r[2:11]:
                    for buf in [c.points, c.regions]:
                        buf[i_rec] = buf.pop()
                    row[row.index(len(c.points))] = i_rec
            c.bridge(last_foot, row, group="foot")
            last_foot = row

        # 5 anatomical splayed toes
        widths = [19, 15, 14, 13, 12]
        bounds = np.r_[0, np.cumsum(widths)] - sum(widths) / 2.0
        lengths = [36, 35, 30, 25, 20]

        def fgrid(i, k):
            u = bounds[i // 2] + (widths[i // 2] * 0.5 if i % 2 else 0.0)
            return add([s * (69.0 + u), 12.5 - 9.2 * k, 140.0 - u * 0.14], "toe")

        a_f = [fgrid(i, 1) for i in range(11)]
        b_f = [fgrid(i, -1) for i in range(11)]
        m_f = [fgrid(i, 0) for i in range(0, 11, 2)]
        end_f = [m_f[0]] + a_f + [m_f[-1]] + b_f[::-1]
        c.bridge(last_foot[6:] + last_foot[:6], end_f, group="toe")

        for i_t, (wt, lt) in enumerate(zip(widths, lengths)):
            tloop = [m_f[i_t]] + a_f[2 * i_t:2 * i_t + 3] + [m_f[i_t + 1]] + b_f[2 * i_t:2 * i_t + 3][::-1]
            u = bounds[i_t] + wt / 2.0
            for t, rad in [(0.10, 1.0), (0.32, 0.96), (0.58, 0.90), (0.84, 0.80), (0.98, 0.54)]:
                def tp(ang):
                    d = wt * 0.46 * rad
                    lat = u - d * cos(ang)
                    # Flat ground toe pad
                    y_toe = max(0.0, 9.6 - d * sin(ang) * 0.92)
                    return add([s * (69.0 + lat), y_toe, 140.0 - u * 0.14 + lt * t], "toe")

                trow = ring(8, tp)
                c.bridge(tloop, trow, group="toe")
                tloop = trow
            c.cap_quads(tloop, "toe", "toe")

    # =========================================================================
    # 5. RELAXED ~38° A-POSE ARMS (humanoid_v1 + Refs 1 & 2) & 5-FINGER HANDS
    #    Axis in (+X, +Y, +Z) for left side (s=+1):
    #      Shoulder center: (140, 1204, -5)
    #      Elbow center:    (326, 1058, -12)   -> 38.1 deg below horizontal
    #      Wrist center:    (494, 926, +12)    -> 38.2 deg below horizontal, gentle forward carry
    # =========================================================================
    elbow_disks = []
    for s, last_arm in arm_holes:
        sh_c = np.array([138.0, 1188.0, -5.0])
        el_c = np.array([326.0, 1052.0, -12.0])
        wr_c = np.array([494.0, 922.0, 12.0])

        u_up = el_c - sh_c
        L_up = np.linalg.norm(u_up)
        u_up /= L_up

        u_lo = wr_c - el_c
        L_lo = np.linalg.norm(u_lo)
        u_lo /= L_lo

        # Orthonormal frame along arm with gentle 20 deg open palm rotation
        def frame(axis, twist_rad=0.0):
            z_fwd = np.array([0.0, 0.0, 1.0])
            z_fwd = z_fwd - np.dot(z_fwd, axis) * axis
            z_fwd /= np.linalg.norm(z_fwd)
            up_orth = np.cross(z_fwd, axis)
            up_orth /= np.linalg.norm(up_orth)
            if twist_rad != 0.0:
                c_t, s_t = cos(twist_rad), sin(twist_rad)
                up_r = up_orth * c_t + z_fwd * s_t
                fwd_r = -up_orth * s_t + z_fwd * c_t
                return up_r, fwd_r
            return up_orth, z_fwd

        # Cross-section stations along upper arm and forearm
        arm_stations = []
        # Smooth deltoid cap descending cleanly from clavicle/acromion without an upward pinch
        for t in (0.06, 0.14, 0.24, 0.36, 0.50, 0.68, 0.84, 0.94):
            ctr = sh_c * (1.0 - t) + el_c * t
            r_up = lerp(33.5, 24.5, smooth(0.05, 0.85, t)) + 3.0 * bump(t, 0.18, 0.12)
            r_z = lerp(35.0, 25.5, smooth(0.0, 0.90, t)) + 2.5 * bump(t, 0.50, 0.22)
            arm_stations.append((ctr, u_up, r_up, r_z, "shoulder" if t < 0.28 else "arm", t, 0.10))
        # Elbow articulation (3 loops across bend)
        for t_el in (-0.02, 0.03, 0.08):
            u_mix = (u_up + u_lo) * 0.5
            u_mix /= np.linalg.norm(u_mix)
            ctr = el_c + u_lo * (t_el * L_lo)
            arm_stations.append((ctr, u_mix, 24.0, 25.0, "arm", 1.0 + t_el, 0.18))
        # Forearm tapering toward wrist with slight supination tilt (+0.32 rad) so palm & fingers open in Front/3/4
        for t in (0.18, 0.32, 0.48, 0.65, 0.82, 0.94, 1.00):
            ctr = el_c * (1.0 - t) + wr_c * t
            r_up = lerp(26.5, 16.5, smooth(0.15, 1.0, t))
            r_z = lerp(28.5, 22.0, smooth(0.15, 1.0, t))
            arm_stations.append((ctr, u_lo, r_up, r_z, "arm", 1.0 + t, lerp(0.18, 0.34, t)))

        arm_rows = []
        hole_pts_local = np.array([[s * c.points[v][0], c.points[v][1], c.points[v][2]] for v in last_arm])
        for idx_st, (ctr, axis, r_v, r_w, reg, t_prog, tw) in enumerate(arm_stations):
            v_up, v_fwd = frame(axis, tw)
            if idx_st == 0:
                angles = [
                    np.arctan2(np.dot(pt - ctr, v_fwd), np.dot(pt - ctr, v_up))
                    for pt in hole_pts_local
                ]
                angles = np.unwrap(angles)
                dir_sign = 1.0 if np.sin(angles[1] - angles[0]) >= 0 else -1.0
                phi0 = angles[0]

            def ap(i_ring):
                th = phi0 + dir_sign * 2.0 * pi * i_ring / 20.0
                cv, sv = cos(th), sin(th)
                elb_d = 0.0
                if 0.92 <= t_prog <= 1.08:
                    elb_d = -3.0 * bump(t_prog, 1.00, 0.06) * max(0.0, -sv) + 1.8 * bump(t_prog, 1.00, 0.07) * max(0.0, sv)
                pt_c = ctr + (r_v * cv) * v_up + (r_w * sv + elb_d) * v_fwd
                # Smoothly blend station 0 toward actual armhole profile so shoulder transition has zero shelf
                if idx_st == 0:
                    pt_c = 0.55 * hole_pts_local[i_ring] + 0.45 * pt_c
                elif idx_st == 1:
                    pt_c = 0.22 * hole_pts_local[i_ring] + 0.78 * pt_c
                return add([s * pt_c[0], pt_c[1], pt_c[2]], reg)

            row = [ap(k) for k in range(20)]
            c.bridge(last_arm, row, group=reg)
            arm_rows.append(row)
            last_arm = row

        c.mark_loop(arm_rows[9])   # elbow ring
        c.mark_loop(arm_rows[-1])  # wrist ring

        # Palm & 5 fanned digits tilted cleanly (~20 deg open) for clear separation in A-pose
        u_hand = u_lo + np.array([0.04, -0.07, 0.04])
        u_hand /= np.linalg.norm(u_hand)
        v_up_h, v_fwd_h = frame(u_hand, 0.34)

        # Normalize wrist loop orientation cleanly so palm grid has predictable +v_fwd (thumb) vs -v_fwd (pinky)
        # Re-align ring index offset from dir_sign so fingers align to v_fwd_h (+Z thumb side, -Z little finger side)
        palm = [last_arm]
        palm_coords = [
            (15.0, 17.5, 25.0),
            (30.0, 17.0, 29.0),
            (46.0, 15.0, 32.0),
            (61.0, 12.5, 31.5),
            (74.0, 11.0, 30.0),
        ]
        # Determine indices on last_arm closest to +v_fwd_h (thumb side)
        wrist_pts = np.array([[s * c.points[v][0], c.points[v][1], c.points[v][2]] for v in last_arm])
        wrist_d = wrist_pts - wr_c
        wrist_angles = np.arctan2(wrist_d @ v_fwd_h, wrist_d @ v_up_h)
        # Walk direction & index of thumb side (angle ~ pi/2)
        thumb_center_idx = int(np.argmax(wrist_d @ v_fwd_h))

        for k_p, (dist, r_v, r_w) in enumerate(palm_coords):
            ctr_p = wr_c + u_hand * dist
            # Slight natural palmar cup
            cup_d = -3.0 * bump(dist, 46.0, 20.0)
            row_p = []
            for k in range(20):
                th = phi0 + dir_sign * 2.0 * pi * k / 20.0
                cv, sv = cos(th), sin(th)
                pt_l = ctr_p + (r_v * cv + cup_d * max(0.0, -cv)) * v_up_h + (r_w * sv) * v_fwd_h
                row_p.append(add([s * pt_l[0], pt_l[1], pt_l[2]], "hand"))
            # Skip bridge indices flanking thumb socket on rows 1 & 2 (palm[1], palm[2])
            t0 = (thumb_center_idx) % 20
            skip_t = [(t0) % 20, (t0 + 1) % 20] if k_p in (1, 2) else []
            c.bridge(palm[-1], row_p, skip_t, group="hand")
            palm.append(row_p)

        # Thumb hole on +v_fwd_h side of palm (centered at t0)
        ti_m1 = (t0 - 1) % 20
        ti_0 = t0 % 20
        ti_p1 = (t0 + 1) % 20
        hole_th = [palm[1][ti_m1], palm[1][ti_0], palm[1][ti_p1], palm[2][ti_p1], palm[3][ti_p1], palm[3][ti_0], palm[3][ti_m1], palm[2][ti_m1]]
        spare = palm[2][ti_0]
        # Verify thumb base starts cleanly at the exact palm opening centroid so there is zero palm-thumb twist/overlap
        u_th = u_hand * 0.65 + v_fwd_h * 0.72 - v_up_h * 0.24
        u_th /= np.linalg.norm(u_th)
        v_up_t, v_fwd_t = frame(u_th)
        th_pts = np.array([[s * c.points[v][0], c.points[v][1], c.points[v][2]] for v in hole_th])
        th_base = th_pts.mean(axis=0)
        h_angles = [
            np.arctan2(np.dot(pt - th_base, v_fwd_t), np.dot(pt - th_base, v_up_t))
            for pt in th_pts
        ]
        # Signed winding sum guarantees right-hand match around thumb axis
        win_sin = sum(sin(h_angles[(i + 1) % 8] - h_angles[i]) for i in range(8))
        t_dir = 1.0 if win_sin >= 0 else -1.0
        # Best circular phase alignment across all 8 perimeter vertices
        xs = sum(cos(h_angles[i] - t_dir * 2.0 * pi * i / 8.0) for i in range(8))
        ys = sum(sin(h_angles[i] - t_dir * 2.0 * pi * i / 8.0) for i in range(8))
        t_phi = np.arctan2(ys, xs)
        for k_t, (dt, rad) in enumerate([(13.0, 8.2), (23.0, 7.5), (33.0, 7.2), (42.0, 6.8), (50.0, 6.0), (57.0, 4.6)]):
            ctr_t = th_base + u_th * dt
            trow = []
            for k_r in range(8):
                th = t_phi + t_dir * 2.0 * pi * k_r / 8.0
                pt_l = ctr_t + (rad * cos(th)) * v_up_t + (rad * sin(th)) * v_fwd_t
                trow.append(add([s * pt_l[0], pt_l[1], pt_l[2]], "finger"))
            if k_t == 0:
                for buf in [c.points, c.regions]:
                    buf[spare] = buf.pop()
                trow[-1] = spare
            c.bridge(hole_th, trow, group="finger")
            hole_th = trow
        c.cap_quads(hole_th, "finger", "finger")

        # 4 articulated splayed fingers emerging from palm[-1] (`dist=74` knuckle edge)
        # Re-order palm[-1] starting at pinky-dorsal seam so 4 fingers map cleanly from +v_fwd_h (index) to -v_fwd_h (little)
        knuckle_pts = np.array([[s * c.points[v][0], c.points[v][1], c.points[v][2]] for v in palm[-1]]) - (wr_c + u_hand * 74.0)
        k_angles = [np.arctan2(np.dot(pt, v_fwd_h), np.dot(pt, v_up_h)) for pt in knuckle_pts]
        # Find vertex closest to +v_fwd_h edge (side edge between palm back and front on thumb side, angle ~ +pi/2)
        idx_thumb_edge = int(np.argmin([abs(np.arctan2(sin(a - pi / 2.0), cos(a - pi / 2.0))) for a in k_angles]))
        # Walk along palm[-1] cleanly aligned with +v_fwd_h -> +v_up_h -> -v_fwd_h -> -v_up_h
        # Check whether +dir walks through dorsal (+v_up_h, idx angle ~ 0) or palmar (-v_up_h, angle ~ pi)
        a_next = k_angles[(idx_thumb_edge + 1) % 20]
        ordered_palm = [palm[-1][(idx_thumb_edge + k) % 20] for k in range(20)]

        # Determine which half (+1..+9 vs +11..+19) is dorsal (+v_up_h)
        mid1 = np.mean([np.dot(np.array([s * c.points[v][0], c.points[v][1], c.points[v][2]]) - wr_c, v_up_h) for v in ordered_palm[1:10]])
        if mid1 > 0:
            side_a_target = 1.0   # ordered_palm[1..9] is dorsal (+v_up_h)
        else:
            side_a_target = -1.0  # ordered_palm[1..9] is palmar (-v_up_h)

        f_widths = [14.5, 14.5, 14.0, 12.5]  # Index, Middle, Ring, Little
        f_bounds = np.r_[0, np.cumsum(f_widths)] - sum(f_widths) / 2.0
        f_lengths = [58.0, 65.0, 59.0, 46.0]
        f_splays = [0.15, 0.04, -0.06, -0.17]  # clear A-pose finger separation

        def kgrid(i, k):
            u = f_bounds[i // 2] + (f_widths[i // 2] * 0.5 if i % 2 else 0.0)
            pt_l = wr_c + u_hand * 76.0 - v_fwd_h * u + v_up_h * (6.2 * k * side_a_target)
            return add([s * pt_l[0], pt_l[1], pt_l[2]], "finger")

        fa = [kgrid(i, 1) for i in range(9)]
        fb = [kgrid(i, -1) for i in range(9)]
        fm = [kgrid(i, 0) for i in range(0, 9, 2)]
        end_h = [fm[0]] + fa + [fm[-1]] + fb[::-1]
        # Wait: bridge ordered_palm cleanly onto end_h!
        # Verify signed orientation of bridge ordered_palm[0..19] to end_h[0..19]:
        # ordered_palm[0] is +v_fwd_h, end_h[0] = fm[0] (+v_fwd_h), ordered_palm[5] is middle dorsal/palmar = fa[4] (index=5 in end_h)
        c.bridge(ordered_palm, end_h, group="finger")

        for i_f, (wf, lf, splay) in enumerate(zip(f_widths, f_lengths, f_splays)):
            floop = [fm[i_f]] + fa[2 * i_f:2 * i_f + 3] + [fm[i_f + 1]] + fb[2 * i_f:2 * i_f + 3][::-1]
            u = f_bounds[i_f] + wf / 2.0
            f_axis = u_hand + v_fwd_h * splay - v_up_h * 0.07
            f_axis /= np.linalg.norm(f_axis)
            f_base = wr_c + u_hand * 76.0 - v_fwd_h * u
            # Compute start phase of floop[0] relative to (v_up_h, -v_fwd_h)
            f_pts = np.array([[s * c.points[v][0], c.points[v][1], c.points[v][2]] for v in floop]) - f_base
            f_angs = [np.arctan2(np.dot(pt, v_fwd_h), np.dot(pt, v_up_h)) for pt in f_pts]
            f_dir = 1.0 if np.sin(f_angs[1] - f_angs[0]) >= 0 else -1.0
            f_phi = f_angs[0]
            for t, rad in [(0.12, 1.0), (0.30, 0.94), (0.50, 0.90), (0.68, 0.86), (0.85, 0.78), (0.98, 0.54)]:
                ctr_f = f_base + f_axis * (lf * t)
                d = wf * 0.43 * rad
                frow = []
                for kr in range(8):
                    th = f_phi + f_dir * 2.0 * pi * kr / 8.0
                    pt_l = ctr_f + (d * cos(th)) * v_up_h + (d * sin(th)) * v_fwd_h
                    frow.append(add([s * pt_l[0], pt_l[1], pt_l[2]], "finger"))
                c.bridge(floop, frow, group="finger")
                floop = frow
            c.cap_quads(floop, "finger", "finger")

    # =========================================================================
    # 6. ORIENTATION FIRST (so outward face normals are strictly +outward!),
    #    THEN TOPOLOGICAL INSET LOOPS (Eyes, Mouth, Ears, Pectorals, Abdomen/Navel,
    #    Scapulae, Glutes, Knee Patella)
    # =========================================================================
    c.orient_and_verify()

    # Head face patches (outward normals verified!):
    # Eyes centered on cheek..eye_mid..brow (head_grid[4] & [5])
    c.inset_disk([head_grid[4][2], head_grid[5][2]], shrink=0.22, push_normal=-1.8, group="eye_loop", round_weight=0.60)
    c.inset_disk([head_grid[4][2], head_grid[5][2]], shrink=0.28, push_normal=1.4, group="eye_loop", round_weight=0.70)
    c.inset_disk([head_grid[4][15], head_grid[5][15]], shrink=0.22, push_normal=-1.8, group="eye_loop", round_weight=0.60)
    c.inset_disk([head_grid[4][15], head_grid[5][15]], shrink=0.28, push_normal=1.4, group="eye_loop", round_weight=0.70)
    # Subtle flush mouth / lip loop cleanly above chin (head_grid[2][0..1], zero chin knob)
    c.inset_disk([head_grid[2][0], head_grid[2][1]], shrink=0.34, push_normal=0.3, group="mouth_loop", round_weight=0.45)
    # Sculpted ears protruding OUTWARD on temporal patch (L col 5 & R col 12 at eye/cheek level)
    c.inset_disk([head_grid[3][5], head_grid[4][5]], shrink=0.16, push_normal=9.5, group="ear", round_weight=0.35)
    c.inset_disk([head_grid[3][5], head_grid[4][5]], shrink=0.35, push_normal=-3.5, group="ear", round_weight=0.45)
    c.inset_disk([head_grid[3][12], head_grid[4][12]], shrink=0.16, push_normal=9.5, group="ear", round_weight=0.35)
    c.inset_disk([head_grid[3][12], head_grid[4][12]], shrink=0.35, push_normal=-3.5, group="ear", round_weight=0.45)

    # Torso & Pelvic Anatomical Loops (topology flow with silky-smooth spherical clay curvature):
    l_pec = [torso_face_grid[9][k] for k in (7, 8, 9)] + [torso_face_grid[10][k] for k in (7, 8, 9)]
    r_pec = [torso_face_grid[9][k] for k in (12, 13, 14)] + [torso_face_grid[10][k] for k in (12, 13, 14)]
    c.inset_disk(l_pec, shrink=0.22, push_normal=0.2, group="pectoral_loop", round_weight=0.08)
    c.inset_disk(l_pec, shrink=0.28, push_normal=0.1, group="pectoral_loop", round_weight=0.08)
    c.inset_disk(r_pec, shrink=0.22, push_normal=0.2, group="pectoral_loop", round_weight=0.08)
    c.inset_disk(r_pec, shrink=0.28, push_normal=0.1, group="pectoral_loop", round_weight=0.08)

    ab_patch = [torso_face_grid[r][k] for r in (3, 4, 5, 6, 7) for k in (9, 10, 11, 12)]
    c.inset_disk(ab_patch, shrink=0.14, push_normal=0.0, group="abdomen_loop", round_weight=0.10)
    c.inset_disk([torso_face_grid[4][10], torso_face_grid[4][11], torso_face_grid[5][10], torso_face_grid[5][11]], shrink=0.36, push_normal=-0.8, group="navel_loop", round_weight=0.30)

    l_scap = [torso_face_grid[9][k] for k in (27, 28, 29)] + [torso_face_grid[10][k] for k in (27, 28, 29)]
    r_scap = [torso_face_grid[9][k] for k in (32, 33, 34)] + [torso_face_grid[10][k] for k in (32, 33, 34)]
    c.inset_disk(l_scap, shrink=0.22, push_normal=0.1, group="scapula_loop", round_weight=0.10)
    c.inset_disk(r_scap, shrink=0.22, push_normal=0.1, group="scapula_loop", round_weight=0.10)

    l_glute = [torso_face_grid[r][k] for r in (0, 1, 2) for k in (26, 27, 28, 29)]
    r_glute = [torso_face_grid[r][k] for r in (0, 1, 2) for k in (32, 33, 34, 35)]
    c.inset_disk(l_glute, shrink=0.18, push_normal=0.0, group="glute_loop", round_weight=0.05)
    c.inset_disk(l_glute, shrink=0.24, push_normal=0.0, group="glute_loop", round_weight=0.05)
    c.inset_disk(r_glute, shrink=0.18, push_normal=0.0, group="glute_loop", round_weight=0.05)
    c.inset_disk(r_glute, shrink=0.24, push_normal=0.0, group="glute_loop", round_weight=0.05)

    for pat_fids in leg_patella_disks:
        c.inset_disk(pat_fids, shrink=0.24, push_normal=0.6, group="patella_loop", round_weight=0.5)

    # Re-verify Euler & manifold after all insets
    n_edges = c.orient_and_verify()

    pts = np.array(c.points, dtype=float)
    quads = np.array(c.faces, dtype=int)

    # Enforce strict bilateral X symmetry across mirror vertex pairs (zero drift)
    # Match every vertex with -X counterpart by nearest-neighbor on mirrored coordinates
    mirrored = pts.copy()
    mirrored[:, 0] *= -1.0
    pos_mask = pts[:, 0] > 0.5
    neg_mask = pts[:, 0] < -0.5
    mid_mask = ~(pos_mask | neg_mask)
    pts[mid_mask, 0] = 0.0

    # Fairing pass (smooth junctions at shoulder, hip/glute & neck while keeping fingers/toes/eyes crisp)
    a_idx = quads.ravel()
    b_idx = np.roll(quads, 1, axis=1).ravel()
    deg = np.bincount(a_idx, minlength=len(pts)).astype(float)[:, None]
    rates = np.array([
        0.03 if r in ("finger", "toe") else (0.07 if r == "head" else (0.30 if r in ("shoulder", "hip") else 0.16))
        for r in c.regions
    ])[:, None]
    for _ in range(4):
        avg = np.zeros_like(pts)
        np.add.at(avg, a_idx, pts[b_idx])
        avg /= deg
        pts += rates * (avg - pts)
        pts[mid_mask, 0] = 0.0

    # Ground soles cleanly at Y = 0.000
    pts[:, 1] -= pts[:, 1].min()

    # Exact symmetry projection (average left & mirrored right where paired)
    pos_ids = np.where(pts[:, 0] > 0.5)[0]
    neg_ids = np.where(pts[:, 0] < -0.5)[0]
    sym_max_err_mm = 0.0
    if len(pos_ids) == len(neg_ids):
        p_pos = pts[pos_ids]
        p_neg_m = pts[neg_ids].copy()
        p_neg_m[:, 0] *= -1.0
        # Match nearest partner
        dists = np.linalg.norm(p_pos[:, None, :] - p_neg_m[None, :, :], axis=2)
        pair_j = dists.argmin(axis=1)
        sym_max_err_mm = float(dists[np.arange(len(pos_ids)), pair_j].max())
        if sym_max_err_mm < 6.0 and len(np.unique(pair_j)) == len(pos_ids):
            avg_sym = 0.5 * (p_pos + p_neg_m[pair_j])
            pts[pos_ids] = avg_sym
            avg_sym_r = avg_sym.copy()
            avg_sym_r[:, 0] *= -1.0
            pts[neg_ids[pair_j]] = avg_sym_r
            sym_max_err_mm = 0.0

    c.points = pts.tolist()
    return c, n_edges, sym_max_err_mm


if __name__ == "__main__":
    c, n_edges, sym_err = build_anya_phase1()
    p = np.array(c.points)
    print(f"Anya Phase 1 quad mesh: V={len(p)}, E={n_edges}, F={len(c.faces)} (100% quads), Euler={len(p)-n_edges+len(c.faces)}")
    print(f"Symmetry max err: {sym_err:.4f} mm | Bounds mm: min={p.min(0).round(2)} max={p.max(0).round(2)}")
