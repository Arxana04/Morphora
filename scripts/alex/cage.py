"""Alex's connected quad cage. Coordinates in rest-space millimetres, +Z forward."""

from collections import defaultdict
from math import cos, exp, pi, sin

import numpy as np


def smooth(a, b, x):
    t = min(1, max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def blend(i, j, t):
    return {i: 1 - t, j: t}


def ring(n, fn):
    return [fn(2 * pi * i / n) for i in range(n)]


def bump(x, a, w):
    return exp(-(((x - a) / w) ** 2))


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
        # Four quads around a shared centre for each fingertip.
        center = self.add(
            np.mean([self.points[i] for i in loop], 0),
            self.weights[loop[0]],
            self.regions[loop[0]],
        )
        for k in range(0, len(loop), 2):
            self.faces.append([center, loop[k - 1], loop[k], loop[k + 1]])

    def finish(self):
        # Propagate winding from an arbitrary face and enforce a closed sphere topology.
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
        assert (
            len(flip) == len(self.faces)
            and len(self.points) - len(edges) + len(flip) == 2
        )
        q = np.array([f[::-1] if flip[i] else f for i, f in enumerate(self.faces)])
        p = np.array(self.points, dtype=float)
        # Relax the shared branch junctions in the quad graph before triangulation.
        a, b = q.ravel(), np.roll(q, 1, axis=1).ravel()
        for _ in range(2):
            avg = np.zeros_like(p)
            np.add.at(avg, a, p[b])
            rate = np.array(
                [
                    0.27 if r in ("shoulder", "hip", "web") else 0.095
                    for r in self.regions
                ]
            )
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
        # Continue thigh weights through the shared pelvic rows without crossing sides.
        for i, (x, y, z) in enumerate(p):
            r = self.regions[i]
            if r in ("hip", "torso") and 789 < y < 970:
                side = smooth(-45, 45, x)
                t = smooth(978, 698, y)
                w[i] = 0
                w[i, 1] = 1 - t
                w[i, 12] = t * side
                w[i, 35] = t * (1 - side)
            if r in ("hand", "web", "finger") and 678 < y < 711 and abs(z) < 37:
                base = 19 if x > 0 else 42
                digit = base + 4 + 3 * int(np.clip(np.floor((34 - z) / 17), 0, 3))
                t = smooth(709, 677, y)
                w[i] = 0
                w[i, base] = 1 - t
                if r == "web":
                    u = np.clip((25.5 - z) / 17, 0, 3)
                    k = int(u)
                    w[i, base + 4 + 3 * k] = t * (1 - u + k)
                    if k < 3:
                        w[i, base + 7 + 3 * k] = t * (u - k)
                else:
                    w[i, digit] = t
            if (
                r in ("shoulder", "arm", "web", "hand", "finger")
                and abs(x) > 125
                and y > 560
            ):
                p[i, 0] += np.sign(x) * 30 * np.clip((1260 - y) / 501, 0, 1)
        j = np.argsort(-w)[:, :4]
        w = np.take_along_axis(w, j, 1)
        assert np.allclose(w.sum(1), 1) and w.min() >= 0
        return p, f, j, w, np.array(self.regions)


def trunk(y):
    if y < 1050:
        return blend(1, 2, smooth(912, 1010, y))
    if y < 1170:
        return blend(2, 3, smooth(1050, 1165, y))
    return blend(3, 58, smooth(1170, 1250, y))


def build():
    c = Cage()
    add = c.add
    rows = []
    for y, r, d, z in [
        (810, 139, 85, -5),
        (836, 143, 94, -8),
        (866, 142, 96, -8),
        (892, 136, 92, -5),
        (923, 126, 86, -2),
        (955, 118, 81, 1),
        (986, 112, 78, 4),
        (1010, 111, 77, 5),
        (1040, 113, 77, 5),
        (1075, 118, 79, 2),
        (1110, 122, 82, 0),
        (1140, 124, 83, -2),
        (1166, 126, 84, -3),
        (1184, 128, 85, -3),
    ]:

        def section(t):
            x = r * cos(t)
            s = sin(t)
            depth = (
                z
                + d * s
                + 4 * bump(y, 1160, 45) * bump(abs(x), 58, 35) * max(0, s)
                - 5 * bump(y, 850, 48) * bump(abs(x), 63, 40) * max(0, -s)
                + 4 * bump(x, 0, 17) * min(1, max(0, -s))
            )
            return add(
                [x, y + 10 * abs(cos(t)) ** 4 * bump(y, 1184, 28), depth],
                trunk(y),
                "hip" if y < 900 else "torso",
            )

        rows.append(ring(40, section))
        if len(rows) > 1:
            c.bridge(rows[-2], rows[-1])
    split = rows[-1]
    ridge = {}
    panels = []
    for sign, start in [(1, 4), (-1, 24)]:
        panel = [split[start : start + 13]]
        for k in range(1, 7):
            t = k / 6
            row = []
            for i in range(13):
                u = (6 - i) * sign
                q = abs(u)
                a = min(3, q) * pi / 6
                span = max(0, q - 3) / 3
                if k == 6 and u in ridge:
                    row.append(ridge[u])
                    continue
                x, y, z = c.points[panel[0][i]]
                tx = np.sign(u) * (57 * sin(a) + 85 * span)
                ty = 1312 - 27 * span - (22 if sign > 0 else 2) * cos(a) ** 2
                tz = -6 + sign * 52 * cos(a)
                x = x * (1 - t) + tx * t + 12 * u / 6 * sin(pi * t)
                z = (
                    z * (1 - t)
                    + tz * t
                    + sign * sin(pi * t) * (12 + 10 * bump(q, 3, 2))
                )
                w = smooth(52, 142, abs(x)) * t
                row.append(
                    add(
                        [x, y * (1 - t) + ty * t, z],
                        blend(58, 16 if u > 0 else 39, w),
                        "shoulder",
                    )
                )
                if k == 6 and q >= 3:
                    ridge[u] = row[-1]
            c.bridge(panel[-1], row, [0])
            panel.append(row)
        panels.append(panel)
    front, back = panels
    last = front[-1][3:10] + back[-1][4:9]
    for y, r, d, z in [
        (1318, 49, 45, -7),
        (1330, 44, 42, -8),
        (1348, 42, 41, -9),
        (1367, 43, 43, -9),
        (1394, 48, 49, -8),
        (1410, 49, 48, -8),
    ]:
        w = (
            blend(58, 4, smooth(1290, 1345, y))
            if y < 1348
            else blend(4, 5, smooth(1348, 1394, y))
        )
        row = ring(
            12,
            lambda t: add(
                [(r + 1.8 * sin(2 * t) ** 2) * cos(t), y, z + d * sin(t)], w, "neck"
            ),
        )
        c.bridge(last, row)
        last = row
    c.cap(last)
    seam = [
        add([0, y, z], {1: 1}, "hip") for y, z in [(800, 41), (797, -4), (800, -49)]
    ]
    for s, o, start in [(1, 0, 0), (-1, 23, 20)]:
        near, far = panels[::s]
        hole = (
            split[start : start + 5]
            + [r[0] for r in near[1:]]
            + [r[-1] for r in far[5:0:-1]]
            + [split[i] for i in range(start - 4, start)]
        )
        arm(c, s, o, hole if s == 1 else hole[:1] + hole[:0:-1])
        hip = [rows[0][(start + i * s) % 40] for i in range(-10, 11)] + seam
        leg(c, s, o, hip[10:] + hip[:10])
    return c


def arm(c, s, o, last):
    add = c.add
    # The outer cap rises above the axilla and rolls down towards the biceps.
    for cx, y, rx, rz, lift in [
        (154, 1233, 19, 47, 46),
        (164, 1225, 26, 48, 39),
        (174, 1210, 32, 46, 31),
        (182, 1187, 36, 42, 18),
        (187, 1162, 34, 39, 6),
        (188, 1138, 33, 38, 0),
        (189, 1104, 34, 39, 0),
        (190, 1070, 32, 37, 0),
        (191, 1038, 28, 32, 0),
        (191, 1014, 27, 29, 0),
        (191, 1003, 28, 28, 0),
        (191, 995, 29, 28, 0),
        (192, 986, 28, 29, 0),
        (193, 973, 29, 32, 0),
        (195, 951, 32, 35, 0),
        (198, 926, 31, 34, 0),
        (200, 895, 27, 31, 0),
        (201, 853, 22, 26, 0),
        (201, 811, 18, 24, 0),
        (201, 783, 17, 24, 0),
        (201, 770, 18, 25, 0),
        (201, 759, 17, 24, 0),
    ]:

        def point(t):
            a = -cos(t)
            b = sin(t)
            h = y + lift * a
            z = (
                rz * b
                - 7 * bump(y, 995, 49)
                + 4 * bump(y, 1100, 54) * max(0, b)
                - 4 * bump(y, 995, 14) * max(0, -b)
            )
            if lift:
                w = blend(
                    o + 16,
                    o + 17,
                    smooth(132, 190, cx + rx * a) * 0.36 + 0.64 * smooth(1246, 1162, y),
                )
            elif y > 840:
                w = blend(o + 17, o + 18, smooth(1052 + 20 * b, 940 - 20 * b, y))
            else:
                w = blend(o + 18, o + 19, smooth(783, 738, y))
            return add([s * (cx + rx * a), h, z], w, "shoulder" if lift else "arm")

        row = ring(20, point)
        c.bridge(last, row)
        last = row

    # Palm runs from medial edge around the thumb to the back of the hand.
    palm = [last]
    for y, r, d in [
        (747, 18, 28),
        (733, 19, 32),
        (718, 17, 34),
        (705, 15, 35),
        (694, 13, 35),
    ]:
        row = ring(
            20,
            lambda t: add(
                [s * (201 - r * cos(t)), y, d * sin(t)],
                blend(18 + o, 19 + o, smooth(783, 738, y)),
                "hand",
            ),
        )
        c.bridge(palm[-1], row, [4, 5] if y in (733, 718) else [])
        palm.append(row)
    # Remove the unused interior vertex in the thumb opening by recycling it.
    hole = palm[1][3:6] + [palm[2][5]] + palm[3][3:6][::-1] + [palm[2][3]]
    spare = palm[2][4]
    for k, (x, y, z, r) in enumerate(
        [
            (189, 733, 39, 9),
            (185, 723, 44, 9),
            (184, 709, 43, 9),
            (184, 704, 43, 9),
            (183, 698, 43, 8),
            (182, 685, 43, 8),
            (182, 679, 43, 8),
            (181, 667, 42, 7),
            (181, 663, 42, 5),
        ]
    ):
        w = (
            blend(o + 19, o + 20, smooth(739, 721, y))
            if y > 710
            else blend(o + 20, o + 21, smooth(711, 699, y))
            if y > 691
            else blend(o + 21, o + 22, smooth(691, 678, y))
        )
        row = ring(
            8,
            lambda t: add(
                [
                    s * (x - r * cos(t + pi / 4)),
                    y + r * 0.75 * sin(t + pi / 4),
                    z + r * 0.66 * sin(t + pi / 4),
                ],
                w,
                "hand",
            ),
        )
        if not k:
            for buf in [c.points, c.weights, c.regions]:
                buf[spare] = buf.pop()
            row[-1] = spare
        c.bridge(hole, row)
        hole = row
    c.cap(hole)
    digits(c, palm[-1], s, o, False)


def leg(c, s, o, last):
    # Asymmetric posterior calf, flatter shin and an anterior patellar ridge.
    for y, x, r, d, z in [
        (797, 74, 69, 84, -4),
        (777, 74, 68, 82, -2),
        (751, 75, 66, 80, 1),
        (721, 76, 65, 77, 3),
        (683, 77, 63, 74, 5),
        (644, 78, 60, 70, 6),
        (608, 78, 56, 64, 6),
        (569, 77, 50, 56, 5),
        (535, 76, 46, 50, 4),
        (510, 76, 42, 45, 3),
        (493, 76, 41, 43, 2),
        (483, 76, 42, 42, 1),
        (474, 76, 42, 42, 0),
        (464, 76, 41, 42, -1),
        (451, 76, 39, 43, -2),
        (433, 77, 40, 44, -4),
        (404, 79, 43, 48, -9),
        (374, 80, 46, 52, -13),
        (344, 81, 47, 54, -16),
        (312, 82, 45, 52, -16),
        (276, 82, 40, 48, -14),
        (239, 81, 34, 42, -11),
        (198, 79, 29, 36, -8),
        (158, 77, 25, 32, -6),
        (122, 76, 23, 30, -5),
        (103, 76, 24, 31, -4),
        (89, 76, 27, 32, -3),
        (78, 76, 27, 36, 0),
        (65, 76, 28, 44, 4),
        (41, 76, 30, 49, 5),
        (14, 76, 31, 49, 5),
        (3, 76, 27, 43, 5),
    ]:

        def point(t):
            a, b = cos(t), sin(t)
            X = x + r * a - 4 * bump(y, 520, 34) * max(0, -a) ** 3
            Z = (
                z
                + d * b
                + (7 * bump(y, 480, 21) + 3 * bump(y, 350, 98)) * max(0, b) ** 6
            )
            if y > 700:
                w = blend(1, 12 + o, smooth(978, 698, y))
            elif y > 160:
                w = blend(12 + o, 13 + o, smooth(554 - 25 * b, 394 + 25 * b, y))
            else:
                w = blend(13 + o, 14 + o, smooth(125, 51, y))
            return c.add(
                [s * X, y, Z], w, "hip" if y > 760 else "leg" if y > 110 else "foot"
            )

        row = ring(24, point)
        c.bridge(last, row, range(2, 12) if y in (41, 14) else [])
        if y == 65:
            top = row
        if y == 41:
            mid = row
        if y == 14:
            bottom = row
        last = row
    c.cap(last)
    last = top[1:12] + [mid[11]] + bottom[1:12][::-1] + [mid[1]]
    last = last[5:] + last[:5]
    # Reuse the nine internal heel vertices for the first instep row.
    for z, x, r, h, base in [
        (54, 75, 32, 65, 4),
        (76, 74, 36, 56, 4),
        (100, 73, 42, 45, 2),
        (119, 73, 46, 37, 0),
        (132, 73, 47, 32, 0),
        (144, 73, 46, 28, 1),
    ]:

        def instep(t):
            a, b = cos(t), sin(t)
            Y = base + (h - base) * (
                (max(0, a) ** 0.85 + 0.15 * (1 - max(0, a) ** 0.85))
                if a > 0
                else 0.15 * (1 - abs(a) ** 0.45)
            )
            Y += 12 * bump(z, 65, 34) * max(0, b) * (1 - max(0, a))
            return c.add(
                [s * (x - r * b), Y, z + 6 * b],
                blend(14 + o, 15 + o, smooth(116, 151, z)),
                "foot",
            )

        row = ring(24, instep)
        if z == 54:
            for i in mid[2:11]:
                for buf in [c.points, c.weights, c.regions]:
                    buf[i] = buf.pop()
                row[row.index(len(c.points))] = i
        c.bridge(last, row)
        last = row
    digits(c, last, s, o, True)


def digits(c, last, s, o, foot):
    # Shared end grid splits the palm or forefoot into individual eight-edge webs.
    n = 5 if foot else 4
    widths = [23, 18, 17, 16, 15] if foot else [17, 17, 17, 16]
    bounds = np.r_[0, np.cumsum(widths)] - sum(widths) / 2
    lengths = [41, 39, 34, 28, 22] if foot else [62, 69, 63, 52]
    base = 15 + o if foot else 19 + o

    def grid(i, k):
        u = bounds[i // 2] + (widths[i // 2] * 0.5 if i % 2 else 0)
        p = (
            [s * (73 + u), 14 - 11 * k, 148 - u * 0.14]
            if foot
            else [s * (201 + 12 * k), 690, -u]
        )
        return c.add(p, {base: 1}, "web")

    a = [grid(i, 1) for i in range(2 * n + 1)]
    b = [grid(i, -1) for i in range(2 * n + 1)]
    m = [grid(i, 0) for i in range(0, 2 * n + 1, 2)]
    end = [m[0]] + a + [m[-1]] + b[::-1]
    c.bridge(last[n + 1 :] + last[: n + 1], end)
    for i, (width, length) in enumerate(zip(widths, lengths)):
        loop = [m[i]] + a[i * 2 : i * 2 + 3] + [m[i + 1]] + b[i * 2 : i * 2 + 3][::-1]
        u = bounds[i] + width / 2
        for t, r in [
            (0.08, 1),
            (0.25, 0.98),
            (0.35, 1),
            (0.45, 0.94),
            (0.61, 0.90),
            (0.69, 0.93),
            (0.79, 0.86),
            (0.92, 0.80),
            (0.99, 0.55),
        ]:

            def tip(angle):
                d = width * (0.47 if foot else 0.445) * r
                lateral = u - d * cos(angle)
                if foot:
                    return c.add(
                        [
                            s * (73 + lateral),
                            11 - d * sin(angle) * 0.94,
                            148 - u * 0.14 + length * t,
                        ],
                        {base: 1},
                        "toe",
                    )
                y = 690 - length * t
                j = o + 23 + 3 * i
                w = (
                    blend(base, j, smooth(693, 682, y))
                    if y > 678
                    else blend(j, j + 1, smooth(678, 665, y))
                    if y > 659
                    else blend(j + 1, j + 2, smooth(659, 644, y))
                )
                return c.add(
                    [s * (201 - 3 * t * t + d * sin(angle)), y, -lateral], w, "finger"
                )

            row = ring(8, tip)
            c.bridge(loop, row)
            loop = row
        c.cap(loop)
