#!/usr/bin/env python3
"""Trace Mahi's MORPHORA wordmark PNG into a crisp two-layer SVG.

    node scripts/png-pixels.mjs apps/creator/src/assets/morphora-wordmark.png /tmp/wm.json
    python3 scripts/trace-wordmark.py /tmp/wm.json apps/creator/src/brand/wordmarkPaths.ts

The PNG is 778x96: white letters, violet accent cuts and a thin dark edge. Each
layer becomes a scalar field that is contoured with marching squares at
sub-pixel precision, then simplified (Ramer-Douglas-Peucker). The output is a
TypeScript module with SVG path data for evenodd filling.
"""
import json
import sys


def load(path):
    d = json.load(open(path))
    return d['w'], d['h'], d['px']


def fields(w, h, px):
    letters = [[0.0] * w for _ in range(h)]
    accents = [[0.0] * w for _ in range(h)]
    for y in range(h):
        for x in range(w):
            i = (y * w + x) * 4
            r, g, b, a = px[i:i + 4]
            alpha = a / 255
            lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255
            # Light pixels form a glyph; the dark outline does not.
            letters[y][x] = alpha * min(1.0, max(0.0, (lum - 0.25) / 0.5))
            violet = max(0.0, (b - g) - 18) / 40  # accents are bluish-violet, letters neutral
            accents[y][x] = alpha * min(1.0, violet) * (1.0 if lum > 0.45 else lum / 0.45)
    return letters, accents


def blur(f, w, h):
    """Light 3x3 smoothing so jaggies don't become path detail."""
    k = [[1, 2, 1], [2, 4, 2], [1, 2, 1]]
    out = [[0.0] * w for _ in range(h)]
    for y in range(h):
        for x in range(w):
            s = n = 0.0
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    yy, xx = y + dy, x + dx
                    if 0 <= yy < h and 0 <= xx < w:
                        wt = k[dy + 1][dx + 1]
                        s += f[yy][xx] * wt
                        n += wt
            out[y][x] = s / n
    return out


def contours(f, w, h, t=0.5):
    """Marching squares over a field padded with zeros; returns closed loops."""
    W, H = w + 2, h + 2

    def v(x, y):
        x -= 1
        y -= 1
        return f[y][x] if 0 <= x < w and 0 <= y < h else 0.0

    def interp(p1, p2, v1, v2):
        k = 0.5 if v1 == v2 else (t - v1) / (v2 - v1)
        return (p1[0] + (p2[0] - p1[0]) * k - 1, p1[1] + (p2[1] - p1[1]) * k - 1)

    nxt = {}
    pts = {}
    for y in range(H - 1):
        for x in range(W - 1):
            tl, tr, br, bl = v(x, y), v(x + 1, y), v(x + 1, y + 1), v(x, y + 1)
            idx = (tl > t) * 8 | (tr > t) * 4 | (br > t) * 2 | (bl > t)
            if idx in (0, 15):
                continue
            # Edge ids: top, right, bottom, left (shared between neighbours).
            E = {
                'T': ('h', x, y), 'R': ('v', x + 1, y), 'B': ('h', x, y + 1), 'L': ('v', x, y),
            }
            P = {
                'T': lambda: interp((x, y), (x + 1, y), tl, tr),
                'R': lambda: interp((x + 1, y), (x + 1, y + 1), tr, br),
                'B': lambda: interp((x, y + 1), (x + 1, y + 1), bl, br),
                'L': lambda: interp((x, y), (x, y + 1), tl, bl),
            }
            centre = (tl + tr + br + bl) / 4
            # Segments oriented with the inside on the right (consistent winding).
            table = {
                1: [('L', 'B')], 2: [('B', 'R')], 3: [('L', 'R')], 4: [('R', 'T')],
                5: [('L', 'T'), ('R', 'B')] if centre > t else [('L', 'B'), ('R', 'T')],
                6: [('B', 'T')], 7: [('L', 'T')], 8: [('T', 'L')], 9: [('T', 'B')],
                10: [('T', 'R'), ('B', 'L')] if centre > t else [('T', 'L'), ('B', 'R')],
                11: [('T', 'R')], 12: [('R', 'L')], 13: [('R', 'B')], 14: [('B', 'L')],
            }
            for a, b in table[idx]:
                ea, eb = E[a], E[b]
                pts.setdefault(ea, P[a]())
                pts.setdefault(eb, P[b]())
                nxt[ea] = eb
    loops = []
    seen = set()
    for start in list(nxt):
        if start in seen:
            continue
        loop = []
        e = start
        while e not in seen and e in nxt:
            seen.add(e)
            loop.append(pts[e])
            e = nxt[e]
        if len(loop) > 2:
            loops.append(loop)
    return loops


def rdp(points, eps):
    if len(points) < 3:
        return points
    (x1, y1), (x2, y2) = points[0], points[-1]
    dx, dy = x2 - x1, y2 - y1
    norm = (dx * dx + dy * dy) ** 0.5 or 1e-9
    best, idx = 0.0, 0
    for i in range(1, len(points) - 1):
        px, py = points[i]
        d = abs(dy * px - dx * py + x2 * y1 - y2 * x1) / norm
        if d > best:
            best, idx = d, i
    if best > eps:
        return rdp(points[: idx + 1], eps)[:-1] + rdp(points[idx:], eps)
    return [points[0], points[-1]]


def simplify(loop, eps):
    # Split the closed loop at its farthest point pair so RDP keeps corners.
    far = max(range(len(loop)), key=lambda i: (loop[i][0] - loop[0][0]) ** 2 + (loop[i][1] - loop[0][1]) ** 2)
    a = rdp(loop[: far + 1], eps)
    b = rdp(loop[far:] + [loop[0]], eps)
    return a[:-1] + b[:-1]


def area(loop):
    return 0.5 * sum(loop[i][0] * loop[i - 1][1] - loop[i - 1][0] * loop[i][1] for i in range(len(loop)))


def to_path(loops, min_area):
    parts = []
    for loop in loops:
        if abs(area(loop)) < min_area:
            continue
        pts = simplify(loop, 0.22)
        if len(pts) < 3:
            continue
        parts.append('M' + 'L'.join(f'{x:.2f} {y:.2f}' for x, y in pts) + 'Z')
    return ''.join(parts)


def main():
    w, h, px = load(sys.argv[1])
    letters, accents = fields(w, h, px)
    letters, accents = blur(letters, w, h), blur(accents, w, h)
    out = {
        'width': w,
        'height': h,
        'letters': to_path(contours(letters, w, h), 6),
        'accents': to_path(contours(accents, w, h, 0.45), 6),
    }
    with open(sys.argv[2], 'w') as fh:
        fh.write(
            '// Generated by scripts/trace-wordmark.py from src/assets/morphora-wordmark.png\n'
            "// (Mahi's MORPHORA wordmark). Do not edit by hand; re-run the tracer instead.\n"
            f"export const WORDMARK_WIDTH = {w};\n"
            f"export const WORDMARK_HEIGHT = {h};\n"
            f"export const WORDMARK_LETTERS =\n  '{out['letters']}';\n"
            f"export const WORDMARK_ACCENTS =\n  '{out['accents']}';\n"
        )
    print('letters', len(out['letters']), 'chars; accents', len(out['accents']), 'chars')


if __name__ == '__main__':
    main()
