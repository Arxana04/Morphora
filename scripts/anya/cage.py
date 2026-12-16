"""Anya's connected quad cage. Coordinates in world rest-space millimetres, +Y up, +Z forward, +X left."""
import numpy as np
from math import cos, sin, pi, exp
from collections import defaultdict


def smooth(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3.0 - 2.0 * t)


def blend(i, j, t):
    t = min(1.0, max(0.0, t))
    return {i: 1.0 - t, j: t}


def ring(n, fn):
    return [fn(2.0 * pi * i / n) for i in range(n)]


def bump(x, a, w):
    return exp(-((x - a) / w) ** 2)


def lerp(a, b, t):
    return a + (b - a) * t


# Joint X centers matching Anya's relaxed ~5.5° A-pose (world mm) for clean arm-to-hip/garment clearance
SHOULDER_X = 152.1
ELBOW_X = 174.8
WRIST_X = 197.4


def arm_cx(y):
    if y >= 954.6:
        return lerp(ELBOW_X, SHOULDER_X, smooth(954.6, 1205.1, y))
    return lerp(WRIST_X, ELBOW_X, min(1.0, max(0.0, (y - 744.5) / (954.6 - 744.5))))


class Cage:
    def __init__(self):
        self.points = []
        self.faces = []
        self.weights = []
        self.regions = []

    def add(self, p, w, r):
        self.points.append(p)
        self.weights.append(w)
        self.regions.append(r)
        return len(self.points) - 1

    def bridge(self, a, b, skip=()):
        assert len(a) == len(b)
        for i in range(len(a)):
            if i not in skip:
                self.faces.append([a[i], a[i - 1], b[i - 1], b[i]])

    def cap(self, loop):
        center = self.add(
            np.mean([self.points[i] for i in loop], 0),
            self.weights[loop[0]],
            self.regions[loop[0]],
        )
        for k in range(0, len(loop), 2):
            self.faces.append([center, loop[k - 1], loop[k], loop[k + 1]])

    def finish(self):
        # Propagate consistent outward winding and enforce closed genus-0 manifold topology (V - E + F = 2)
        edges = defaultdict(list)
        for i, f in enumerate(self.faces):
            for a, b in zip(f, f[1:] + f[:1]):
                edges[min(a, b), max(a, b)].append((i, a < b))
        adj = defaultdict(list)
        for e, pairs in edges.items():
            assert len(pairs) == 2, (e, pairs)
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
                assert flip[b] == flip[a] ^ x
        assert len(flip) == len(self.faces) and len(self.points) - len(edges) + len(flip) == 2
        q = np.array([f[::-1] if flip[i] else f for i, f in enumerate(self.faces)])
        p = np.array(self.points, dtype=float)
        # Relax shared branch junctions in the quad graph before triangulation
        a, b = q.ravel(), np.roll(q, 1, axis=1).ravel()
        for _ in range(2):
            avg = np.zeros_like(p)
            np.add.at(avg, a, p[b])
            rate = np.array([0.25 if r in ('shoulder', 'hip', 'web') else 0.085 for r in self.regions])
            p += rate[:, None] * (avg / np.bincount(a)[:, None] - p)
        p[:, 1] -= p[:, 1].min()
        f = q[:, [0, 1, 2, 0, 2, 3]].reshape(-1, 3)
        x, y, z = p[f].transpose(1, 0, 2)
        if (x * np.cross(y, z)).sum() < 0:
            f = f[:, ::-1]
            q = q[:, ::-1]
        self.quads = q
        w = np.zeros((len(p), 62))
        for i, d in enumerate(self.weights):
            for j, t in d.items():
                w[i, j] = t
        j = np.argsort(-w)[:, :4]
        w = np.take_along_axis(w, j, 1)
        j[w == 0] = 0
        assert np.allclose(w.sum(1), 1.0) and w.min() >= 0.0
        return p, f, j, w, np.array(self.regions)


def trunk(y):
    if y < 995:
        return blend(1, 2, smooth(850, 955, y))
    if y < 1105:
        return blend(2, 3, smooth(995, 1100, y))
    return blend(3, 58, smooth(1105, 1175, y))


def build():
    c = Cage()
    add = c.add
    rows = []

    # Torso & pelvis cross-sections: (y, rx, rz, cz) in world mm
    # Youthful, naturally proportioned female silhouette (waist ~194mm, hips ~280mm, chest ~232mm)
    sections = [
        (782, 130, 79, -6),
        (810, 134, 85, -8),
        (842, 134, 87, -8),
        (875, 126, 82, -5),
        (908, 111, 75, -1),
        (942, 99, 70, 2),
        (974, 96, 68, 4),
        (1008, 101, 71, 4),
        (1042, 107, 74, 3),
        (1078, 112, 76, 1),
        (1112, 115, 78, -1),
        (1144, 117, 78, -3),
        (1168, 118, 78, -4),
    ]
    for y, r, d, z in sections:
        def section(t):
            x = r * cos(t)
            s = sin(t)
            # Gentle youthful anterior chest contour, natural lower abdomen, subtle gluteal fullness, spinal groove & scapulae
            chest_contour = 13.0 * bump(y, 1110, 42) * bump(abs(x), 46, 30) * max(0.0, s)
            sternum_soft = 3.0 * bump(y, 1115, 36) * bump(x, 0, 22) * max(0.0, s)
            ab_contour = 3.5 * bump(y, 910, 52) * bump(x, 0, 46) * max(0.0, s)
            glute_contour = -10.5 * bump(y, 826, 44) * bump(abs(x), 53, 36) * max(0.0, -s)
            glute_cleft = 4.5 * bump(x, 0, 14) * bump(y, 824, 46) * max(0.0, -s)
            spine_groove = 3.5 * bump(x, 0, 15) * bump(y, 1025, 120) * max(0.0, -s)
            scapulae = -3.2 * bump(y, 1142, 38) * bump(abs(x), 46, 26) * max(0.0, -s)
            depth = z + d * s + chest_contour + sternum_soft + ab_contour + glute_contour + glute_cleft + spine_groove + scapulae
            y_lift = y + 8.5 * abs(cos(t)) ** 4 * bump(y, 1168, 25)
            return add([x, y_lift, depth], trunk(y), 'hip' if y < 875 else 'torso')

        rows.append(ring(40, section))
        if len(rows) > 1:
            c.bridge(rows[-2], rows[-1])

    # Shoulder/clavicle/trapezius bridge panels joining torso to neck & armholes
    split = rows[-1]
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
                a = min(3.0, q) * pi / 6.0
                span = max(0.0, q - 3.0) / 3.0
                if k == 6 and u in ridge:
                    row.append(ridge[u])
                    continue
                x, y, z = c.points[panel[0][i]]
                tx = np.sign(u) * (44.0 * sin(a) + 84.0 * span)
                ty = 1244.0 - 36.0 * span - (18.0 if sign > 0 else 4.0) * cos(a) ** 2
                tz = -6.0 + sign * 42.0 * cos(a)
                nx = x * (1.0 - t) + tx * t + 8.0 * u / 6.0 * sin(pi * t)
                nz = z * (1.0 - t) + tz * t + sign * sin(pi * t) * (9.0 + 6.0 * bump(q, 3.0, 2.0))
                w = smooth(45.0, 128.0, abs(nx)) * t
                row.append(add([nx, y * (1.0 - t) + ty * t, nz], blend(58, 16 if u > 0 else 39, w), 'shoulder'))
                if k == 6 and q >= 3:
                    ridge[u] = row[-1]
            c.bridge(panel[-1], row, [0])
            panel.append(row)
        panels.append(panel)

    # Continuous anatomical neck tapering smoothly up inside jaw/skull (Head pivot at Y = 1320 mm)
    front, back = panels
    last = front[-1][3:10] + back[-1][4:9]
    neck_rows = [
        (1248, 42, 39, -6),
        (1262, 38, 36, -7),
        (1280, 36, 35, -7),
        (1298, 37, 37, -5),
        (1318, 40, 41, -3),
        (1338, 41, 41, -3),
    ]
    for y, r, d, z in neck_rows:
        w = blend(58, 4, smooth(1225, 1276, y)) if y < 1280 else blend(4, 5, smooth(1280, 1322, y))
        row = ring(12, lambda t: add([(r + 1.4 * sin(2 * t) ** 2) * cos(t), y, z + d * sin(t)], w, 'neck'))
        c.bridge(last, row)
        last = row
    c.cap(last)

    # Crotch seam & bilateral limbs
    seam = [add([0.0, y, z], {1: 1.0}, 'hip') for y, z in [(774, 34), (771, -4), (774, -44)]]
    for s, o, start in [(1, 0, 0), (-1, 23, 20)]:
        near, far = panels[::s]
        hole = split[start:start + 5] + [r[0] for r in near[1:]] + [r[-1] for r in far[5:0:-1]] + [split[i] for i in range(start - 4, start)]
        arm(c, s, o, hole if s == 1 else hole[:1] + hole[:0:-1])
        hip = [rows[0][(start + i * s) % 40] for i in range(-10, 11)] + seam
        leg(c, s, o, hip[10:] + hip[:10])
    return c


def arm(c, s, o, last):
    add = c.add
    # Shoulder cap rolls smoothly from clavicle/acromion over deltoid into slender upper arm, elbow, forearm, and wrist
    stations = [
        (141, 1175, 15, 36, 31),
        (147, 1170, 20, 36, 26),
        (152, 1162, 24, 35, 20),
        (156, 1146, 26, 33, 11),
        (158, 1122, 26, 31, 3),
        (arm_cx(1098), 1098, 26, 30, 0),
        (arm_cx(1062), 1062, 26, 30, 0),
        (arm_cx(1024), 1024, 25, 28, 0),
        (arm_cx(988), 988, 23, 25, 0),
        (arm_cx(968), 968, 23, 24, 0),
        (arm_cx(955), 955, 24, 24, 0),
        (arm_cx(942), 942, 24, 24, 0),
        (arm_cx(925), 925, 25, 26, 0),
        (arm_cx(902), 902, 26, 28, 0),
        (arm_cx(876), 876, 25, 27, 0),
        (arm_cx(846), 846, 22, 24, 0),
        (arm_cx(812), 812, 18, 22, 0),
        (arm_cx(780), 780, 16, 20, 0),
        (arm_cx(760), 760, 16, 21, 0),
        (arm_cx(744.5), 744.5, 16, 21, 0),
    ]
    for cx, y, rx, rz, lift in stations:
        def point(t):
            a = -cos(t)
            b = sin(t)
            h = y + lift * a
            # Subtle bicep/tricep curve and elbow olecranon/cubital articulation
            z = (
                rz * b
                - 5.0 * bump(y, 955, 42)
                + 3.0 * bump(y, 1055, 48) * max(0.0, b)
                - 3.5 * bump(y, 955, 13) * max(0.0, -b)
                + 2.0 * bump(y, 955, 16) * max(0.0, b)
            )
            if lift:
                w = blend(o + 16, o + 17, smooth(124, 158, cx + rx * a) * 0.45 + 0.55 * smooth(1196, 1135, y))
            elif y > 820:
                w = blend(o + 17, o + 18, smooth(988, 922, y))
            else:
                w = blend(o + 18, o + 19, smooth(772, 728, y))
            return add([s * (cx + rx * a), h, z], w, 'shoulder' if lift else 'arm')

        row = ring(20, point)
        c.bridge(last, row)
        last = row

    # Palm transitions cleanly from wrist to knuckle web and thumb saddle
    palm = [last]
    for y, r, d in [(733, 16, 24), (721, 16, 27), (708, 15, 29), (697, 13, 29), (688, 12, 29)]:
        row = ring(
            20,
            lambda t: add(
                [s * (WRIST_X - r * cos(t)), y, d * sin(t)],
                blend(18 + o, 19 + o, smooth(772, 728, y)),
                'hand',
            ),
        )
        c.bridge(palm[-1], row, [4, 5] if y in (721, 708) else [])
        palm.append(row)

    # Thumb emerges from palm opening; recycle the interior spare vertex cleanly
    hole = palm[1][3:6] + [palm[2][5]] + palm[3][3:6][::-1] + [palm[2][3]]
    spare = palm[2][4]
    thumb_rows = [
        (185, 720, 35, 6.8),
        (182, 711, 39, 6.6),
        (180, 700, 39, 6.4),
        (180, 695, 39, 6.4),
        (179, 690, 39, 5.9),
        (178, 680, 39, 5.8),
        (178, 675, 39, 5.6),
        (177, 666, 38, 5.0),
        (177, 662, 38, 3.8),
    ]
    for k, (x, y, z, r) in enumerate(thumb_rows):
        w = (
            blend(o + 19, o + 20, smooth(725, 710, y))
            if y > 702
            else blend(o + 20, o + 21, smooth(702, 692, y))
            if y > 685
            else blend(o + 21, o + 22, smooth(685, 673, y))
        )
        row = ring(8, lambda t: add([s * (x - r * cos(t + pi / 4)), y + r * 0.75 * sin(t + pi / 4), z + r * 0.66 * sin(t + pi / 4)], w, 'hand'))
        if not k:
            for buf in [c.points, c.weights, c.regions]:
                buf[spare] = buf.pop()
            row[-1] = spare
        c.bridge(hole, row)
        hole = row
    c.cap(hole)
    digits(c, palm[-1], s, o, False)


def leg(c, s, o, last):
    # Natural youthful female thigh, patellar knee loops, asymmetric calf, ankle, and flat-footed sole
    leg_sections = [
        (772, 69, 64, 73, -4),
        (748, 70, 63, 71, -2),
        (720, 71, 61, 69, 1),
        (688, 72, 61, 68, 3),
        (648, 72, 58, 64, 4),
        (608, 72, 54, 59, 5),
        (572, 72, 50, 54, 4),
        (536, 72, 45, 49, 3),
        (506, 72, 41, 45, 2),
        (482, 72, 39, 42, 1),
        (464, 72, 38, 40, 1),
        (446, 72, 38, 40, 0),
        (430, 72, 37, 40, -1),
        (410, 72, 37, 41, -3),
        (380, 73, 40, 44, -7),
        (348, 74, 42, 48, -10),
        (316, 74, 42, 49, -12),
        (284, 74, 39, 46, -12),
        (248, 73, 34, 41, -10),
        (210, 72, 29, 35, -7),
        (170, 72, 25, 31, -5),
        (130, 71.6, 22, 28, -4),
        (104, 71.6, 22, 28, -3),
        (88, 71.6, 24, 30, -2),
        (76, 71.6, 25, 34, 0),
        (62, 71.6, 26, 41, 4),
        (39, 71.6, 27, 45, 5),
        (13, 71.6, 28, 45, 5),
        (3, 71.6, 24, 39, 5),
    ]
    for y, x, r, d, z in leg_sections:
        def point(t):
            a, b = cos(t), sin(t)
            X = x + r * a - 3.5 * bump(y, 490, 32) * max(0.0, -a) ** 3
            Z = z + d * b + (5.5 * bump(y, 452, 19) + 2.5 * bump(y, 330, 88)) * max(0.0, b) ** 6
            if y > 670:
                w = blend(1, 12 + o, smooth(845, 748, y))
            elif y > 150:
                w = blend(12 + o, 13 + o, smooth(495, 398, y))
            else:
                w = blend(13 + o, 14 + o, smooth(118, 48, y))
            return c.add([s * X, y, Z], w, 'hip' if y > 730 else 'leg' if y > 105 else 'foot')

        row = ring(24, point)
        c.bridge(last, row, range(2, 12) if y in (39, 13) else [])
        if y == 62:
            top = row
        if y == 39:
            mid = row
        if y == 13:
            bottom = row
        last = row
    c.cap(last)

    last = top[1:12] + [mid[11]] + bottom[1:12][::-1] + [mid[1]]
    last = last[5:] + last[:5]
    # Instep and forefoot rows with arch relief and flat ground contact
    instep_rows = [
        (50, 71, 29, 60, 3.5),
        (71, 70, 33, 52, 3.5),
        (93, 69, 38, 42, 2.0),
        (111, 69, 41, 34, 0.0),
        (124, 69, 42, 30, 0.0),
        (135, 69, 41, 26, 1.0),
    ]
    for z, x, r, h, base in instep_rows:
        def instep(t):
            a, b = cos(t), sin(t)
            Y = base + (h - base) * ((max(0.0, a) ** 0.85 + 0.15 * (1.0 - max(0.0, a) ** 0.85)) if a > 0 else 0.15 * (1.0 - abs(a) ** 0.45))
            Y += 10.0 * bump(z, 60, 32) * max(0.0, b) * (1.0 - max(0.0, a))
            return c.add([s * (x - r * b), Y, z + 5.0 * b], blend(14 + o, 15 + o, smooth(106, 142, z)), 'foot')

        row = ring(24, instep)
        if z == 50:
            for i in mid[2:11]:
                for buf in [c.points, c.weights, c.regions]:
                    buf[i] = buf.pop()
                row[row.index(len(c.points))] = i
        c.bridge(last, row)
        last = row
    digits(c, last, s, o, True)


def digits(c, last, s, o, foot):
    n = 5 if foot else 4
    widths = [19, 15, 14, 13, 12] if foot else [13.5, 13.5, 13.5, 12.5]
    bounds = np.r_[0, np.cumsum(widths)] - sum(widths) / 2.0
    lengths = [36, 35, 30, 25, 20] if foot else [52, 58, 53, 43]
    base = 15 + o if foot else 19 + o

    def grid(i, k):
        u = bounds[i // 2] + (widths[i // 2] * 0.5 if i % 2 else 0.0)
        p = [s * (69.0 + u), 13.0 - 9.5 * k, 139.0 - u * 0.14] if foot else [s * (WRIST_X + 10.0 * k), 686.0, -u]
        return c.add(p, {base: 1.0}, 'web')

    a = [grid(i, 1) for i in range(2 * n + 1)]
    b = [grid(i, -1) for i in range(2 * n + 1)]
    m = [grid(i, 0) for i in range(0, 2 * n + 1, 2)]
    end = [m[0]] + a + [m[-1]] + b[::-1]
    c.bridge(last[n + 1:] + last[:n + 1], end)

    for i, (width, length) in enumerate(zip(widths, lengths)):
        loop = [m[i]] + a[i * 2:i * 2 + 3] + [m[i + 1]] + b[i * 2:i * 2 + 3][::-1]
        u = bounds[i] + width / 2.0
        for t, r in [(0.08, 1.0), (0.25, 0.98), (0.35, 1.0), (0.45, 0.94), (0.61, 0.90), (0.69, 0.93), (0.79, 0.86), (0.92, 0.80), (0.99, 0.55)]:
            def tip(angle):
                d = width * 0.47 * r
                lateral = u - d * cos(angle)
                if foot:
                    return c.add([s * (69.0 + lateral), 10.0 - d * sin(angle) * 0.94, 139.0 - u * 0.14 + length * t], {base: 1.0}, 'toe')
                y = 686.0 - length * t
                j = o + 23 + 3 * i
                w = (
                    blend(base, j, smooth(689, 678, y))
                    if y > 674
                    else blend(j, j + 1, smooth(674, 661, y))
                    if y > 654
                    else blend(j + 1, j + 2, smooth(654, 639, y))
                )
                return c.add([s * (WRIST_X - 8.5 * t * t + d * sin(angle)), y, -lateral], w, 'finger')

            row = ring(8, tip)
            c.bridge(loop, row)
            loop = row
        c.cap(loop)


if __name__ == '__main__':
    c = build()
    p, f, j, w, r = c.finish()
    print(f'Anya cage built: {len(p)} verts, {len(c.quads)} quads, {len(f)} tris')
    print(f'Bounds mm: min={p.min(0).round(1)} max={p.max(0).round(1)}')
