import * as T from 'three';
import type { Anchor, BodyForm, Surface } from './body.js';

const V = T.Vector3;
const { clamp, smoothstep } = T.MathUtils;

/** Where a point sits on the pattern: `s` around the limb, `t` along it, in metres. */
export interface Chart {
  part: string;
  s: number;
  t: number;
}

/** One layer of cloth. Panels share vertices at their seams, so nothing can split in motion. */
export class Sheet {
  readonly position: T.Vector3[] = [];
  readonly anchor: Anchor[] = [];
  readonly chart: Chart[] = [];
  readonly uv: [number, number][] = [];
  readonly outward: T.Vector3[] = [];
  /** Extra height modeled on top of the drape, in metres. */
  readonly relief: number[] = [];
  /** Vertices the smoothing pass must leave alone. */
  readonly pinned = new Set<number>();
  /** Where seam vertices lie on the pattern of the part sewn to them, so marks run up to the seam. */
  readonly seams = new Map<number, Chart[]>();
  readonly quads: number[] = [];
  /** Palette entry per quad. */
  readonly region: number[] = [];
  /** Outer triangles after `refine`, and their palette entries. The lining keeps the quads. */
  fine: number[] | null = null;
  fineRegion: number[] = [];

  add(position: T.Vector3, anchor: Anchor, outward: T.Vector3, chart: Chart, uv: [number, number]): number {
    this.position.push(position);
    this.anchor.push(anchor);
    this.outward.push(outward.clone().normalize());
    this.chart.push(chart);
    this.uv.push(uv);
    this.relief.push(0);
    return this.position.length - 1;
  }

  /** Joins neighbouring rows of vertices, wound so the panel faces away from the body. */
  weave(rows: readonly (readonly number[])[], closed: boolean, region: number | ((row: number, column: number) => number) = 0) {
    const made: [number, number, number, number][] = [];
    let facing = 0;
    const u = new V(), v = new V(), o = new V();
    for (let r = 0; r + 1 < rows.length; r++) {
      const a = rows[r]!, b = rows[r + 1]!;
      for (let c = 0; c < a.length - (closed ? 0 : 1); c++) {
        const d = (c + 1) % a.length;
        const q: [number, number, number, number] = [a[c]!, a[d]!, b[d]!, b[c]!];
        made.push(q);
        this.region.push(typeof region === 'number' ? region : region(r, c));
        u.subVectors(this.position[q[2]]!, this.position[q[0]]!);
        v.subVectors(this.position[q[3]]!, this.position[q[1]]!);
        o.copy(this.outward[q[0]]!).add(this.outward[q[2]]!);
        facing += u.cross(v).dot(o);
      }
    }
    for (const [a, b, c, d] of made) this.quads.push(...(facing >= 0 ? [a, b, c, d] : [d, c, b, a]));
  }

  /** Triangles of the plain cloth, without slivers where a quad repeats a vertex. */
  triangles(regions?: number[]): number[] {
    const out: number[] = [], p = this.position, q = this.quads;
    for (let i = 0; i < q.length; i += 4) {
      const a = q[i]!, b = q[i + 1]!, c = q[i + 2]!, d = q[i + 3]!;
      const add = (x: number, y: number, z: number) => {
        if (x === y || y === z || z === x) return;
        out.push(x, y, z);
        regions?.push(this.region[i / 4]!);
      };
      if (p[a]!.distanceToSquared(p[c]!) <= p[b]!.distanceToSquared(p[d]!)) { add(a, b, c); add(a, c, d); }
      else { add(a, b, d); add(b, c, d); }
    }
    return out;
  }

  private outer(): number[] {
    if (this.fine) return this.fine;
    return this.triangles();
  }

  neighbours(): number[][] {
    const sets = this.position.map(() => new Set<number>());
    const link = (a: number, b: number) => { if (a !== b) { sets[a]!.add(b); sets[b]!.add(a); } };
    if (this.fine) for (let i = 0; i < this.fine.length; i += 3) for (let k = 0; k < 3; k++) link(this.fine[i + k]!, this.fine[i + ((k + 1) % 3)]!);
    else for (let i = 0; i < this.quads.length; i += 4) for (let k = 0; k < 4; k++) link(this.quads[i + k]!, this.quads[i + ((k + 1) % 4)]!);
    return sets.map((s) => [...s]);
  }

  /** Directed edges used by one face only: hems, cuffs, collar and front openings. */
  border(): [number, number][] {
    const edges = new Map<number, [number, number]>(), n = this.position.length;
    for (let i = 0; i < this.quads.length; i += 4) for (let k = 0; k < 4; k++) {
      const a = this.quads[i + k]!, b = this.quads[i + ((k + 1) % 4)]!;
      if (a === b) continue;
      if (!edges.delete(b * n + a)) edges.set(a * n + b, [a, b]);
    }
    return [...edges.values()];
  }

  normals(): T.Vector3[] {
    const out = this.position.map(() => new V());
    const u = new V(), v = new V(), list = this.outer();
    for (let i = 0; i < list.length; i += 3) {
      const a = list[i]!, b = list[i + 1]!, c = list[i + 2]!;
      u.subVectors(this.position[b]!, this.position[a]!);
      v.subVectors(this.position[c]!, this.position[a]!);
      u.cross(v);
      out[a]!.add(u);
      out[b]!.add(u);
      out[c]!.add(u);
    }
    return out.map((n, i) => (n.lengthSq() > 1e-18 ? n.normalize() : n.copy(this.outward[i]!)));
  }

  /** Relaxes the drape. Borders only slide toward their border neighbours. */
  smooth(passes: number, amount = 0.5) {
    const all = this.neighbours();
    const edge = new Map<number, number[]>();
    for (const [a, b] of this.border()) {
      edge.set(a, [...(edge.get(a) ?? []), b]);
      edge.set(b, [...(edge.get(b) ?? []), a]);
    }
    const mean = new V();
    for (let pass = 0; pass < passes; pass++) {
      const next = this.position.map((p, i) => {
        const near = edge.get(i) ?? all[i]!;
        if (!near.length || this.pinned.has(i)) return p;
        mean.set(0, 0, 0);
        for (const k of near) mean.add(this.position[k]!);
        return p.clone().lerp(mean.divideScalar(near.length), amount);
      });
      next.forEach((p, i) => { this.position[i] = p; });
    }
  }

  /** Moves cloth out of the body and out of the layer below it. */
  clear(surface: Surface, gap: number, skip?: (i: number) => boolean) {
    const d = new V();
    for (let i = 0; i < this.position.length; i++) {
      if (skip?.(i)) continue;
      const p = this.position[i]!;
      const hit = surface.nearest(p);
      if (hit.distance > 0.06) continue;
      d.subVectors(p, hit.point);
      const inside = d.dot(hit.normal) < 0;
      if (!inside && hit.distance >= gap) continue;
      if (inside || hit.distance < 1e-5) d.copy(hit.normal);
      else d.divideScalar(hit.distance);
      this.position[i] = hit.point.addScaledVector(d, gap);
    }
  }

  /** Splits the outer cloth where folds need detail. Hems keep their edges, so the lining still fits. */
  refine(wanted: (i: number) => boolean) {
    this.fineRegion = [];
    const coarse = this.triangles(this.fineRegion);
    const near = this.position.map((_, i) => wanted(i)), n = this.position.length;
    const fixed = new Set(this.border().map(([a, b]) => Math.min(a, b) * n + Math.max(a, b)));
    const made = new Map<number, number>();
    const half = (a: number, b: number): number | undefined => {
      if (!near[a] || !near[b]) return undefined;
      const key = Math.min(a, b) * n + Math.max(a, b);
      if (fixed.has(key)) return undefined;
      const known = made.get(key);
      if (known !== undefined) return known;
      const p = this.chart[a]!, q = this.chart[b]!, A = this.anchor[a]!, B = this.anchor[b]!;
      const index = this.add(
        this.position[a]!.clone().lerp(this.position[b]!, 0.5),
        { v: [...A.v, ...B.v], w: [...A.w, ...B.w].map((w) => w / 2) },
        this.outward[a]!.clone().add(this.outward[b]!),
        // A chart cannot be averaged across a seam or where it wraps around.
        p.part === q.part && Math.abs(p.s - q.s) < 0.05 ? { part: p.part, s: (p.s + q.s) / 2, t: (p.t + q.t) / 2 } : { ...p },
        [(this.uv[a]![0] + this.uv[b]![0]) / 2, (this.uv[a]![1] + this.uv[b]![1]) / 2],
      );
      made.set(key, index);
      return index;
    };
    const out: number[] = [], regions: number[] = [];
    for (let i = 0; i < coarse.length; i += 3) {
      const t = [coarse[i]!, coarse[i + 1]!, coarse[i + 2]!] as const, region = this.fineRegion[i / 3]!;
      const m = [half(t[0], t[1]), half(t[1], t[2]), half(t[2], t[0])] as const;
      const put = (a: number, b: number, c: number) => { out.push(a, b, c); regions.push(region); };
      const split = m.filter((x) => x !== undefined).length;
      if (split === 0) put(...t);
      else if (split === 3) { put(t[0], m[0]!, m[2]!); put(m[0]!, t[1], m[1]!); put(m[2]!, m[1]!, t[2]); put(m[0]!, m[1]!, m[2]!); }
      else {
        // Turn the triangle so the split edges come first.
        const k = split === 1 ? m.findIndex((x) => x !== undefined) : (m.findIndex((x) => x === undefined) + 1) % 3;
        const [a, b, c] = [t[k]!, t[(k + 1) % 3]!, t[(k + 2) % 3]!], ab = m[k]!, bc = m[(k + 1) % 3];
        if (bc === undefined) { put(a, ab, c); put(ab, b, c); }
        else { put(ab, b, bc); put(a, ab, bc); put(a, bc, c); }
      }
    }
    this.fine = out;
    this.fineRegion = regions;
  }

  /** Applies the modeled relief along the drape's own normals. */
  emboss() {
    const n = this.normals();
    this.position.forEach((p, i) => p.addScaledVector(n[i]!, this.relief[i]!));
  }
}

/** Cloth color with its lit and shaded fold marks. */
export interface Dye {
  base: T.Color;
  light: T.Color;
  dark: T.Color;
}

export interface Tailoring {
  dyes: readonly Dye[];
  folds: readonly Fold[];
  thickness: number;
  /** Smoothing passes on the skin weights. Skirts need more than sleeves. */
  soften: number;
  /** Edits the weight row of one vertex before softening. */
  weigh?: (i: number, row: Float32Array, bone: (name: string) => number) => void;
  /** Same, after softening. */
  finish?: (i: number, row: Float32Array, bone: (name: string) => number) => void;
}

/** Collects finished parts into one skinned geometry. */
export class Garment {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly color: number[] = [];
  private readonly uv: number[] = [];
  private readonly joint: number[] = [];
  private readonly weight: number[] = [];
  private readonly index: number[] = [];
  private readonly deltas: number[][];

  constructor(private readonly body: BodyForm) {
    this.deltas = body.morphs.map(() => []);
  }

  get triangles() {
    return this.index.length / 3;
  }

  vertex(p: T.Vector3, n: T.Vector3, c: T.Color, uv: readonly [number, number], skin: Skin): number {
    this.position.push(p.x, p.y, p.z);
    this.normal.push(n.x, n.y, n.z);
    this.color.push(c.r, c.g, c.b);
    this.uv.push(uv[0], uv[1]);
    this.joint.push(...skin.joints);
    this.weight.push(...skin.weights);
    this.deltas.forEach((list, m) => list.push(skin.deltas[m * 3]!, skin.deltas[m * 3 + 1]!, skin.deltas[m * 3 + 2]!));
    return this.position.length / 3 - 1;
  }

  face(a: number, b: number, c: number) {
    this.index.push(a, b, c);
  }

  /** Turns a sheet into closed cloth: outside, lining and a flat edge along every border. */
  shell(sheet: Sheet, tailoring: Tailoring): Skin[] {
    const { dyes, folds, thickness } = tailoring;
    const n = sheet.normals(), { rows, shifts } = this.bind(sheet, tailoring);
    const skins = rows.map((row, i) => skinFrom(row, shifts[i]!, this.active));
    const regions = sheet.fine ? sheet.fineRegion : [];
    const outer = sheet.fine ?? sheet.triangles(regions);
    const cuts = this.paint(sheet, outer, regions, n, skins, rows, shifts, dyes, folds);

    // Lining: the plain cloth, one thickness further in.
    const liningRegions: number[] = [];
    const lining = sheet.triangles(liningRegions), made = new Map<number, number>();
    const inner = new Map<number, T.Vector3>();
    const inside = (i: number) => {
      let p = inner.get(i);
      if (!p) inner.set(i, (p = sheet.position[i]!.clone().addScaledVector(n[i]!, -thickness)));
      return p;
    };
    const c = new T.Color();
    const back = (i: number, region: number) => {
      const key = i * dyes.length + region;
      let v = made.get(key);
      if (v === undefined) made.set(key, (v = this.vertex(inside(i), n[i]!.clone().negate(), c.copy(dyes[region]!.base).multiplyScalar(0.62), sheet.uv[i]!, skins[i]!)));
      return v;
    };
    for (let i = 0; i < lining.length; i += 3) {
      const g = liningRegions[i / 3]!;
      this.face(back(lining[i]!, g), back(lining[i + 2]!, g), back(lining[i + 1]!, g));
    }
    // Edge faces take the color of the panel they finish.
    const owner = new Map<number, number>(), count = sheet.position.length;
    for (let i = 0; i < sheet.quads.length; i += 4) for (let k = 0; k < 4; k++) owner.set(sheet.quads[i + k]! * count + sheet.quads[i + ((k + 1) % 4)]!, sheet.region[i / 4]!);
    const along = new V(), rim = new Map<number, T.Vector3>(), border = sheet.border();
    for (const [a, b] of border) {
      along.subVectors(sheet.position[b]!, sheet.position[a]!).normalize();
      const out = new V().crossVectors(along, n[a]!);
      for (const k of [a, b]) rim.set(k, (rim.get(k) ?? new V()).add(out));
    }
    for (const v of rim.values()) v.normalize();
    const lips = new Map<number, [number, number]>();
    const lip = (i: number, region: number) => {
      const key = i * dyes.length + region;
      let pair = lips.get(key);
      if (!pair) {
        const color = dyes[region]!.base, normal = rim.get(i)!;
        pair = [this.vertex(sheet.position[i]!, normal, color, sheet.uv[i]!, skins[i]!), this.vertex(inside(i), normal, color, sheet.uv[i]!, skins[i]!)];
        lips.set(key, pair);
      }
      return pair;
    };
    for (const [a, b] of border) {
      const g = owner.get(a * count + b) ?? 0, p = lip(a, g), q = lip(b, g);
      // Fold marks may cut the hem, so the strip follows every point of the outside.
      let last = p[0];
      for (const { skin, at } of [...(cuts.get(a < b ? a * count + b : b * count + a) ?? [])].sort((x, y) => (a < b ? x.at - y.at : y.at - x.at))) {
        const k = a < b ? at : 1 - at;
        const next = this.vertex(sheet.position[a]!.clone().lerp(sheet.position[b]!, k), rim.get(a)!, dyes[g]!.base,
          [T.MathUtils.lerp(sheet.uv[a]![0], sheet.uv[b]![0], k), T.MathUtils.lerp(sheet.uv[a]![1], sheet.uv[b]![1], k)], skin);
        this.face(last, p[1], next);
        last = next;
      }
      this.face(last, p[1], q[0]);
      this.face(q[0], p[1], q[1]);
    }
    return skins;
  }

  /**
   * Emits the outside, cutting faces along fold marks so their edges stay sharp at any distance.
   * Returns the cut points along each edge, from its lower vertex.
   */
  private paint(sheet: Sheet, outer: number[], regions: number[], n: T.Vector3[], skins: Skin[], rows: Float32Array[], shifts: Float32Array[], dyes: readonly Dye[], folds: readonly Fold[]) {
    const marks = folds.flatMap((fold) => foldMarks(fold));
    const byPart = new Map<string, number[]>();
    marks.forEach((mark, k) => byPart.set(mark.fold.part, [...(byPart.get(mark.fold.part) ?? []), k]));
    // Where each vertex lies across each mark. Shared vertices give both faces the same cut.
    const across = sheet.position.map((_, i) => {
      const found = new Map<number, number>();
      const traced = new Map<Fold, Trace>();
      for (const chart of [sheet.chart[i]!, ...(sheet.seams.get(i) ?? [])]) for (const k of byPart.get(chart.part) ?? []) {
        const { fold, offset, half } = marks[k]!;
        let at = traced.get(fold);
        if (!at) traced.set(fold, (at = trace(fold, chart.s, chart.t)));
        const size = Math.max(fold.width * half * taper(fold, at.along), 1e-5);
        if (at.best > fold.width * 4 + 0.03 || at.beyond) continue;
        found.set(k, clamp((at.best * at.side - offset * fold.width) / size, -40, 40));
      }
      return found;
    });
    interface Corner { a: number; b: number; c: number }
    const cache = new Map<string, number>(), cuts = new Map<number, { at: number; skin: Skin }[]>(), total = sheet.position.length;
    const seen = new Set<string>();
    const color = new T.Color();
    const emit = (t: readonly [number, number, number], w: Corner, region: number, tone: number): number => {
      const parts = ([[t[0], w.a], [t[1], w.b], [t[2], w.c]] as [number, number][]).filter(([, k]) => k > 1e-6).sort((x, y) => x[0] - y[0]);
      const key = parts.map(([v, k]) => v + ':' + Math.round(k * 1e5)).join() + '/' + region + '/' + tone;
      const known = cache.get(key);
      if (known !== undefined) return known;
      const dye = dyes[region]!;
      color.copy(tone === 1 ? dye.light : tone === 2 ? dye.dark : dye.base);
      let index: number;
      if (parts.length === 1) index = this.vertex(sheet.position[parts[0]![0]]!, n[parts[0]![0]]!, color, sheet.uv[parts[0]![0]]!, skins[parts[0]![0]]!);
      else {
        const p = new V(), normal = new V(), row = new Float32Array(rows[0]!.length), shift = new Float32Array(shifts[0]!.length);
        let u = 0, v = 0;
        for (const [i, k] of parts) {
          p.addScaledVector(sheet.position[i]!, k);
          normal.addScaledVector(n[i]!, k);
          u += sheet.uv[i]![0] * k;
          v += sheet.uv[i]![1] * k;
          rows[i]!.forEach((x, b) => { row[b]! += x * k; });
          shifts[i]!.forEach((x, b) => { shift[b]! += x * k; });
        }
        const skin = skinFrom(row, shift, this.active);
        index = this.vertex(p, normal.normalize(), color, [u, v], skin);
        if (parts.length === 2) {
          const [[a], [b, at]] = parts as [[number, number], [number, number]], point = a + ':' + b + ':' + Math.round(at * 1e5);
          if (!seen.has(point)) {
            seen.add(point);
            cuts.set(a * total + b, [...(cuts.get(a * total + b) ?? []), { at, skin }]);
          }
        }
      }
      cache.set(key, index);
      return index;
    };
    const whole: Corner[] = [{ a: 1, b: 0, c: 0 }, { a: 0, b: 1, c: 0 }, { a: 0, b: 0, c: 1 }];
    for (let i = 0; i < outer.length; i += 3) {
      const t = [outer[i]!, outer[i + 1]!, outer[i + 2]!] as const, region = regions[i / 3]!;
      let pieces: { corners: Corner[]; tone: number }[] = [{ corners: whole, tone: 0 }];
      const near = [across[t[0]]!, across[t[1]]!, across[t[2]]!] as const;
      const nearby = [...new Set(near.flatMap((m) => [...m.keys()]))].sort((x, y) => x - y);
      for (const k of nearby) {
        const at = near.map((m) => m.get(k));
        const known = at.filter((v): v is number => v !== undefined);
        if (known.length < 2 || Math.min(...known) >= 1 || Math.max(...known) <= -1) continue;
        // Where a mark ends inside a face, the cuts run to the far corner so neighbours still match.
        const [x, y, z] = at.map((v) => v ?? 0) as [number, number, number];
        const own = at.map((v) => Number(v !== undefined)) as [number, number, number], ends = known.length === 2;
        const value = (w: Corner) => w.a * x + w.b * y + w.c * z;
        const mass = (w: Corner) => w.a * own[0] + w.b * own[1] + w.c * own[2];
        const next: typeof pieces = [];
        for (const piece of pieces) {
          const [low, rest] = divide(piece.corners, (w) => value(w) + mass(w));
          const [mid, high] = divide(rest, (w) => value(w) - mass(w));
          next.push({ corners: low, tone: piece.tone }, { corners: mid, tone: piece.tone || (ends ? 0 : marks[k]!.tone) }, { corners: high, tone: piece.tone });
        }
        pieces = next;
      }
      for (const { corners, tone } of pieces) {
        if (corners.length < 3) continue;
        const ids = corners.map((w) => emit(t, w, region, tone));
        for (let k = 1; k + 1 < ids.length; k++) if (ids[0] !== ids[k] && ids[k] !== ids[k + 1] && ids[0] !== ids[k + 1]) this.face(ids[0]!, ids[k]!, ids[k + 1]!);
      }
    }
    return cuts;
  }

  /** Joints any body vertex uses, so weight rows stay short. */
  private readonly active: number[] = [];

  private bind(sheet: Sheet, { soften, weigh, finish }: Tailoring) {
    const { bones, weights, morphs } = this.body, width = bones.length;
    if (!this.active.length) bones.forEach((name, b) => {
      if (/^(Hips|Spine|Chest|UpperChest|Neck|Head|Jaw)$|^(Left|Right)|^[LR](Thumb|Index|Middle|Ring|Little)\d$/.test(name)) this.active.push(b);
    });
    const active = this.active;
    const ids = new Map(active.map((b, i) => [bones[b]!, i]));
    const bone = (name: string) => ids.get(name) ?? -1;
    const rows = sheet.anchor.map(({ v, w }) => {
      const row = new Float32Array(active.length);
      for (let k = 0; k < v.length; k++) for (let b = 0; b < active.length; b++) row[b]! += w[k]! * weights[v[k]! * width + active[b]!]!;
      return row;
    });
    if (weigh) rows.forEach((row, i) => weigh(i, row, bone));
    const shifts = sheet.anchor.map(({ v, w }) => {
      const row = new Float32Array(morphs.length * 3);
      for (let m = 0; m < morphs.length; m++) {
        const { delta } = morphs[m]!;
        for (let k = 0; k < v.length; k++) for (let a = 0; a < 3; a++) row[m * 3 + a]! += w[k]! * delta[v[k]! * 3 + a]!;
      }
      return row;
    });
    const near = sheet.neighbours();
    const relax = (from: Float32Array[], passes: number) => {
      let now: Float32Array[] = from, next: Float32Array[] = from.map((row) => new Float32Array(row.length));
      for (let pass = 0; pass < passes; pass++) {
        for (let i = 0; i < now.length; i++) {
          const list = near[i]!, own = now[i]!, to = next[i]!, share = list.length ? 0.6 / list.length : 0;
          for (let b = 0; b < own.length; b++) to[b] = own[b]! * (list.length ? 0.4 : 1);
          for (const k of list) { const other = now[k]!; for (let b = 0; b < own.length; b++) to[b]! += other[b]! * share; }
        }
        [now, next] = [next, now];
      }
      return now;
    };
    const soft = relax(rows, soften);
    if (finish) soft.forEach((row, i) => finish(i, row, bone));
    return { rows: soft, shifts: relax(shifts, 5) };
  }

  build(): T.BufferGeometry {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.position, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(this.color, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('skinIndex', new T.Uint16BufferAttribute(this.joint, 4));
    g.setAttribute('skinWeight', new T.Float32BufferAttribute(this.weight, 4));
    g.setIndex(this.index);
    g.morphTargetsRelative = true;
    g.morphAttributes.position = this.deltas.map((list, m) => {
      const a = new T.Float32BufferAttribute(list, 3);
      a.name = this.body.morphs[m]!.name;
      return a;
    });
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

/** Splits a convex face where `value` crosses zero: [below, above]. */
function divide<C extends { a: number; b: number; c: number }>(face: C[], value: (w: C) => number): [C[], C[]] {
  const below: C[] = [], above: C[] = [];
  face.forEach((w, i) => {
    const next = face[(i + 1) % face.length]!, x = value(w), y = value(next);
    if (x <= 1e-9) below.push(w);
    if (x >= -1e-9) above.push(w);
    if ((x < -1e-9 && y > 1e-9) || (x > 1e-9 && y < -1e-9)) {
      const f = x / (x - y);
      const cut = { a: w.a + (next.a - w.a) * f, b: w.b + (next.b - w.b) * f, c: w.c + (next.c - w.c) * f } as C;
      below.push(cut);
      above.push(cut);
    }
  });
  return [below, above];
}

export interface Skin {
  joints: [number, number, number, number];
  weights: [number, number, number, number];
  deltas: Float32Array;
}

/** Keeps the four strongest joints. `ids` translates row slots to skeleton joints. */
export function skinFrom(row: Float32Array, deltas: Float32Array, ids?: readonly number[]): Skin {
  const joints: Skin['joints'] = [0, 0, 0, 0], weights: Skin['weights'] = [0, 0, 0, 0];
  for (let b = 0; b < row.length; b++) {
    const w = row[b]!;
    if (w <= 1e-4 || w <= weights[3]) continue;
    let k = 3;
    for (; k > 0 && w > weights[k - 1]!; k--) { weights[k] = weights[k - 1]!; joints[k] = joints[k - 1]!; }
    weights[k] = w;
    joints[k] = ids ? ids[b]! : b;
  }
  const total = weights[0] + weights[1] + weights[2] + weights[3];
  if (!total) weights[0] = 1;
  else for (let k = 0; k < 4; k++) weights[k]! /= total;
  return { joints, weights, deltas };
}

/** A sewn-in or gathered crease drawn on the pattern of one part. */
export interface Fold {
  part: string;
  /** Points as [s, t] in metres on the pattern. */
  path: [number, number][];
  width: number;
  /** Height of the ridge. For an edge, the step on its left side. */
  height: number;
  /** `edge` is an overlapping panel border. A crease has a lit ridge and a dark valley. `rim` and `shade` are painted only. */
  kind?: 'crease' | 'edge' | 'rim' | 'shade';
  /** Draws an edge in the shaded color. */
  dark?: boolean;
  /** Keeps its full width to both ends, for planes and seams that run into a hem. */
  full?: boolean;
}

interface Trace { best: number; side: number; along: number; beyond: boolean }

function trace({ path }: Fold, x: number, y: number): Trace {
  let total = 0;
  for (let k = 1; k < path.length; k++) total += Math.hypot(path[k]![0] - path[k - 1]![0], path[k]![1] - path[k - 1]![1]);
  let best = Infinity, side = 1, along = 0, run = 0, beyond = false;
  for (let k = 1; k < path.length; k++) {
    const [ax, ay] = path[k - 1]!, [bx, by] = path[k]!;
    const dx = bx - ax, dy = by - ay, length = Math.hypot(dx, dy);
    const raw = ((x - ax) * dx + (y - ay) * dy) / (length * length), f = clamp(raw, 0, 1);
    const d = Math.hypot(x - ax - f * dx, y - ay - f * dy);
    if (d < best) {
      best = d;
      side = Math.sign((x - ax) * dy - (y - ay) * dx) || 1;
      along = (run + f * length) / total;
      beyond = (k === 1 && raw < 0) || (k === path.length - 1 && raw > 1);
    }
    run += length;
  }
  return { best, side, along, beyond };
}

/** Thick where the cloth is caught, thin where the pull fades out. */
function taper({ kind, full }: Fold, along: number): number {
  if (kind === 'edge' || full) return 1;
  if (kind === 'rim') return Math.pow(Math.sin(Math.PI * clamp(along, 0, 1)), 0.6);
  return along < 0.24 ? smoothstep(along, -0.02, 0.24) : Math.pow((1 - along) / 0.76, 0.85);
}

function foldMarks(fold: Fold): { fold: Fold; offset: number; half: number; tone: 1 | 2 }[] {
  if (fold.kind === 'edge') return [{ fold, offset: 0, half: 1, tone: fold.dark ? 2 : 1 }];
  if (fold.kind === 'rim') return [{ fold, offset: 0, half: 1, tone: 1 }];
  if (fold.kind === 'shade') return [{ fold, offset: 0, half: 1, tone: 2 }];
  return [{ fold, offset: -0.3, half: 0.75, tone: 1 }, { fold, offset: 0.95, half: 0.42, tone: 2 }];
}

/** Raises tapered ridges with a valley beside them, and steps along panel edges. */
export function pressFolds(sheet: Sheet, folds: readonly Fold[], drape?: (chart: Chart) => number) {
  const byPart = new Map<string, Fold[]>();
  for (const fold of folds) if (fold.kind !== 'rim' && fold.kind !== 'shade') byPart.set(fold.part, [...(byPart.get(fold.part) ?? []), fold]);
  sheet.refine((i) => {
    const { part, s, t } = sheet.chart[i]!;
    if (drape && Math.abs(drape(sheet.chart[i]!)) > 0.0012) return true;
    return (byPart.get(part) ?? []).some((fold) => trace(fold, s, t).best < (fold.kind === 'edge' ? 0.012 : fold.width * 2.4));
  });
  sheet.chart.forEach((chart, i) => {
    const { part, s, t } = chart;
    if (drape) sheet.relief[i]! += drape(chart);
    for (const fold of byPart.get(part) ?? []) {
      const { best, side, along, beyond } = trace(fold, s, t);
      if (fold.kind === 'edge') {
        // The overlapping panel lies on top and settles onto the one below.
        const d = best * side;
        if (!beyond && d > -0.03 && d < 0.004) sheet.relief[i]! += fold.height * smoothstep(d, -0.03, -0.012) * (1 - smoothstep(d, 0, 0.004));
        continue;
      }
      if (best > fold.width * 3.2) continue;
      const q = (best * side) / fold.width;
      sheet.relief[i]! += fold.height * taper(fold, along) * (Math.exp(-q * q) - 0.55 * Math.exp(-((q - 1.7) ** 2)));
    }
  });
}

/** A smooth line through a few points on the pattern. */
export function sweep(points: readonly [number, number][]): [number, number][] {
  return new T.SplineCurve(points.map(([x, y]) => new T.Vector2(x, y))).getPoints(points.length * 4).map((p) => [p.x, p.y]);
}
