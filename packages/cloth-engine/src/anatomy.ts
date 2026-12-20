import { Vector3 as V } from 'three';
import type { Surface } from './geometry.js';
import type { Point } from './state.js';
const sides = ['Left', 'Right'] as const;
export function mapBody(surface: Surface) {
  const { joints: j, descriptor } = surface.state;
  const groups = new Map<number, string[]>();
  for (const [region, indices] of Object.entries(descriptor.groups ?? {}))
    for (const i of indices) {
      if (!surface.adjacency[i]) throw Error('Invalid authored group ' + region);
      groups.set(i, [...(groups.get(i) ?? []), region]);
    }
  const segments: { a: V; d: V; region: string }[] = [];
  function bone(a: string, b: string, region: string) {
    if (!j[a] || !j[b]) return;
    const p = new V(...j[a]),
      d = new V(...j[b]).sub(p);
    if (d.lengthSq()) segments.push({ a: p, d, region });
  }
  bone('Hips', 'Spine', 'pelvis');
  bone('Spine', 'Chest', 'waist');
  bone('Chest', 'UpperChest', 'chest');
  bone('UpperChest', 'Neck', 'chest');
  bone('Neck', 'Head', 'neck');
  for (const side of sides) {
    for (const [a, b, id] of [
      ['Shoulder', 'UpperArm', 'Shoulder'],
      ['UpperArm', 'LowerArm', 'UpperArm'],
      ['LowerArm', 'Hand', 'Forearm'],
      ['UpperLeg', 'LowerLeg', 'Thigh'],

      ['LowerLeg', 'Foot', 'Calf'],
      ['Foot', 'Toes', 'Foot'],
    ] as const)
      if (id === 'Calf' && j[side + 'Hock'] && j[side + 'Metatarsal']) {
        bone(side + 'LowerLeg', side + 'Hock', side + 'Calf');
        bone(side + 'Hock', side + 'Metatarsal', side + 'Hock');
        bone(side + 'Metatarsal', side + 'Foot', side + 'Metatarsal');
      } else bone(side + a, side + b, side + id);
  }
  const size = surface.bounds.getSize(new V()),
    blend = size.y * 0.02;
  const regions: Record<string, number[]> = {};
  const weights = surface.adjacency.map((_, i) => {
    const p = surface.point(i),
      authored = groups.get(i);
    const choices: { id: string; distance: number }[] = [];
    if (authored) for (const id of authored) choices.push({ id, distance: 0 });
    else if (j.Head && p.y > j.Head[1]) choices.push({ id: 'head', distance: 0 });
    else {
      const q = new V();
      for (const { a, d, region } of segments) {
        const t = Math.max(0, Math.min(1, q.copy(p).sub(a).dot(d) / d.lengthSq()));
        choices.push({ id: region, distance: q.copy(a).addScaledVector(d, t).distanceTo(p) });
      }
      choices.sort((a, b) => a.distance - b.distance);
    }
    const best = choices[0] ?? { id: 'unknown', distance: 0 };
    (regions[best.id] ??= []).push(i);
    const second = choices.find((c) => c.id !== best.id);
    const w = second && blend ? Math.max(0, (1 - (second.distance - best.distance) / blend) / 2) : 0;
    return { primary: best.id, secondary: second?.id, secondaryWeight: w };
  });
  return { regions, weights, size };
}
type Result = {
  id: string;
  unit: 'm' | 'ratio' | 'degrees';
  method: string;
  value: number | null;
  confidence: number;
  sourceRevision: string;
  sourceRegions: string[];
  status: 'estimated' | 'measured' | 'ambiguous' | 'unavailable';
  path?: Point[];
};
export function measure(surface: Surface, revision: string, mapping: ReturnType<typeof mapBody>) {
  const { joints: j, descriptor } = surface.state,
    { regions, size } = mapping;
  type Landmark = {
    position: Point;
    source: string;
    confidence: number;
    region: string;
    bodyRevision: string;
    vertex?: number;
  };
  const measurements: Result[] = [];
  // Landmark ids can come from an imported body descriptor, so they live in a Map
  // (no prototype keys) and become a plain object only in the result.
  const landmarks = new Map<string, Landmark>();
  const crossSections: Record<string, ReturnType<Surface['getCrossSection']>> = {};
  const anchors: Record<string, { front: Point; back: Point; left: Point; right: Point }> = {};
  function mark(
    id: string,
    p: Point,
    region: string,
    source = 'estimate',
    confidence = 0.6,
    vertex?: number,
  ) {
    if (landmarks.get(id)?.source !== 'authored')
      landmarks.set(id, { position: p, region, source, confidence, bodyRevision: revision, vertex });
  }
  for (const [id, p] of Object.entries(descriptor.landmarks ?? {})) mark(id, p, id, 'authored', 1);
  for (const [id, p] of Object.entries(j)) mark(id, p, id, 'joint', 1);
  function add(
    id: string,
    value: number | undefined,
    region: string,
    method: string,
    confidence = 0.7,
    path?: Point[],
    unit: Result['unit'] = 'm',
  ) {
    measurements.push({
      id,
      value: value ?? null,
      unit,
      method,
      sourceRegions: [region],
      sourceRevision: revision,
      confidence: value == null ? 0 : confidence,
      status: value == null ? 'unavailable' : confidence === 1 ? 'measured' : 'estimated',
      path,
    });
  }
  function extreme(id: string, region: string, score: (p: V) => number, vertices = regions[region]) {
    let best = -Infinity,
      index = -1;
    for (const i of vertices ?? []) {
      const x = score(surface.point(i));
      if (x > best) {
        best = x;
        index = i;
      }
    }
    if (index >= 0) mark(id, surface.point(index).toArray(), region, 'surface', 0.75, index);
  }
  function line(id: string, a: string, b: string, region: string) {
    const p = landmarks.get(a)?.position,
      q = landmarks.get(b)?.position;
    add(
      id,
      p && q ? new V(...p).distanceTo(new V(...q)) : undefined,
      region,
      'landmark chord',
      0.85,
      p && q ? [p, q] : undefined,
    );
  }
  function path(
    id: string,
    a: string,
    b: string,
    region: string,
    allow: (p: V, reg: string) => boolean,
  ) {
    const start = landmarks.get(a)?.vertex,
      end = landmarks.get(b)?.vertex;
    const result =
      start != null && end != null
        ? surface.path(start, end, (i) => allow(surface.point(i), mapping.weights[i]!.primary))
        : null;
    add(
      id,
      result?.length,
      region,
      'constrained indexed edge A*',
      0.55,
      result?.vertices.map((i) => surface.point(i).toArray()),
    );
  }
  const mix = (a: string, b: string, t: number) =>
    j[a] && j[b] ? new V(...j[a]).lerp(new V(...j[b]), t) : undefined;
  function cut(id: string, region: string, origin?: V, axis = new V(0, 1, 0), exclude: Point[] = []) {
    const center = descriptor.landmarks?.[id] ?? origin?.toArray();
    const c = center && axis.lengthSq() ? surface.getCrossSection(center, axis.toArray()) : undefined;
    if (c) crossSections[id] = c;
    // Reject a merged arm, leg or torso loop if it surrounds another axis.
    if (
      c?.selected &&
      exclude.some((p) => {
        const u = axis.clone().normalize(),
          v = new V()
            .crossVectors(u, Math.abs(u.z) < 0.95 ? new V(0, 0, 1) : new V(0, 1, 0))
            .normalize(),
          w = v.clone().cross(u);
        const xy = c.selected!.points.map((q) => {
          const d = new V(...q).sub(new V(...p));
          return [d.dot(v), d.dot(w)] as const;
        });
        let inside = false;
        xy.forEach(([x, y], i) => {
          const [a, b] = xy[(i + 1) % xy.length]!;
          if (y > 0 !== b > 0 && x + ((a - x) * -y) / (b - y) > 0) inside = !inside;
        });
        return inside;
      })
    ) {
      c.selected = null;
      c.status = 'ambiguous';
    }
    const loop = c?.selected;
    add(id, loop?.perimeter, region, 'triangle contour at anatomical plane', 0.75, loop?.points);
    if (c?.status === 'ambiguous') measurements.at(-1)!.status = 'ambiguous';
    if (loop) {
      const max = (axis: 0 | 2, s: number) =>
        loop.points.reduce((a, b) => (s * a[axis] > s * b[axis] ? a : b));
      anchors[id] = { front: max(2, 1), back: max(2, -1), left: max(0, 1), right: max(0, -1) };
      for (const [k, p] of Object.entries(anchors[id]!)) mark(id + '.' + k, p, region, 'contour', 0.75);
      mark(id, center!, region);
    }
    return loop;
  }
  extreme('crown', 'head', (p) => p.y);
  extreme('chin', 'head', (p) => (p.z > 0 ? -p.y : -Infinity));
  add('height', size.y, 'general', 'skin Y extent', 1);
  add('armSpan', j.LeftHand && j.RightHand ? size.x : undefined, 'general', 'posed X extent', 0.7);
  const head =
    landmarks.get('crown') && landmarks.get('chin')
      ? landmarks.get('crown')!.position[1] - landmarks.get('chin')!.position[1]
      : undefined;
  add('headHeight', head, 'head', 'crown to chin Y');
  add(
    'headRatio',
    head && size.y ? head / size.y : undefined,
    'head',
    'head height / height',
    0.6,
    undefined,
    'ratio',
  );
  line('skeletalShoulderWidth', 'LeftUpperArm', 'RightUpperArm', 'shoulder');
  line('torsoLength', 'Neck', 'Hips', 'chest');
  line('upperTorsoLength', 'Neck', 'Spine', 'chest');
  line('lowerTorsoLength', 'Spine', 'Hips', 'waist');
  for (const [id, region, a, b, t] of [
    ['neck', 'neck', 'UpperChest', 'Neck', 0.96],
    ['neckBase', 'neck', 'UpperChest', 'Neck', 0.82],
    ['upperChest', 'chest', 'Chest', 'UpperChest', 0.86],
    ['chest', 'chest', 'Chest', 'UpperChest', 0.5],
    ['underChest', 'chest', 'Spine', 'Chest', 0.86],
    ['ribcage', 'chest', 'Spine', 'Chest', 0.7],
    ['cropped', 'waist', 'Spine', 'Chest', 0.62],
    ['upperAbdomen', 'waist', 'Spine', 'Chest', 0.55],
    ['aboveWaist', 'waist', 'Spine', 'Chest', 0.43],
    ['waist', 'waist', 'Spine', 'Chest', 0.3],
    ['belowWaist', 'waist', 'Hips', 'Spine', 0.95],
    ['lowerAbdomen', 'waist', 'Hips', 'Spine', 0.8],
    ['highHip', 'pelvis', 'Hips', 'Spine', 0.55],
    ['midHip', 'pelvis', 'Hips', 'Spine', 0.25],
    ['fullHip', 'pelvis', 'Hips', 'Spine', 0],
    ['seat', 'pelvis', 'Hips', 'Spine', -0.22],
  ] as const) {
    const o = mix(a, b, t);
    const exclude: Point[] = [];
    if (o)
      for (const side of sides) {
        const arm = j[side + 'UpperArm'],
          elbow = j[side + 'LowerArm'];
        if (arm && elbow && arm[1] > o.y && elbow[1] < o.y)
          exclude.push(
            mix(side + 'UpperArm', side + 'LowerArm', (arm[1] - o.y) / (arm[1] - elbow[1]))!.toArray(),
          );
      }
    const loop = cut(id, region, o, undefined, exclude);
    if (['waist', 'fullHip', 'chest'].includes(id)) {
      add(id + 'Width', loop?.width, region, 'contour X extent');
      add(id + 'Depth', loop?.depth, region, 'contour Z extent');
      add(id + 'Height', loop ? landmarks.get(id)?.position[1] : undefined, region, 'plane above floor');
    }
  }
  line('waistToHip', 'waist', 'fullHip', 'pelvis');
  for (const side of sides) {
    const sign = side === 'Left' ? 1 : -1,
      arm = side + 'UpperArm',
      elbow = side + 'LowerArm',
      wrist = side + 'Hand',
      leg = side + 'UpperLeg',
      knee = side + 'LowerLeg',
      foot = side + 'Foot';
    const shoulder = j[arm];
    if (shoulder)
      extreme(
        side + 'OuterShoulder',
        side + 'Shoulder',
        (p) => sign * p.x - Math.abs(p.y - shoulder[1]) * 2,
        [...(regions[side + 'Shoulder'] ?? []), ...(regions[arm] ?? [])],
      );
    extreme(side + 'Heel', foot, (p) => -p.z);
    extreme(side + 'Toe', foot, (p) => p.z);
    extreme(side + 'Tip', side + 'Forearm', (p) =>
      j[wrist] && j[elbow]
        ? p.sub(new V(...j[wrist])).dot(new V(...j[wrist]).sub(new V(...j[elbow])))
        : -Infinity,
    );
    line(side + 'UpperArmLength', arm, elbow, arm);
    line(side + 'ForearmLength', elbow, wrist, side + 'Forearm');
    line(side + 'HandLength', wrist, side + 'Tip', side + 'Forearm');
    line(side + 'FootLength', side + 'Heel', side + 'Toe', foot);
    line(side + 'LegLength', leg, foot, side + 'Thigh');
    line(side + 'NeckToShoulder', 'Neck', side + 'OuterShoulder', side + 'Shoulder');
    for (const anchor of ['waist', 'highHip', 'fullHip'])
      line(
        side + 'ShoulderTo' + anchor[0]!.toUpperCase() + anchor.slice(1),
        side + 'OuterShoulder',
        anchor + '.' + side.toLowerCase(),
        side + 'Shoulder',
      );
    for (const [id, a, b, t, region] of [
      ['UpperArm', arm, elbow, 0.35, arm],
      ['Biceps', arm, elbow, 0.5, arm],
      ['Elbow', arm, elbow, 1, arm],
      ['Forearm', elbow, wrist, 0.35, side + 'Forearm'],
      ['Wrist', elbow, wrist, 1, side + 'Forearm'],
      ['UpperThigh', leg, knee, 0.3, side + 'Thigh'],
      ['MidThigh', leg, knee, 0.5, side + 'Thigh'],
      ['AboveKnee', leg, knee, 0.85, side + 'Thigh'],
      ['Knee', leg, knee, 1, side + 'Calf'],
      ['BelowKnee', knee, foot, 0.12, side + 'Calf'],
      ['Calf', knee, foot, 0.35, side + 'Calf'],
      ['MidCalf', knee, foot, 0.5, side + 'Calf'],
      ['Ankle', knee, foot, 0.95, side + 'Calf'],
    ] as const) {
      const o = mix(a, b, t);
      cut(
        side + id + 'Girth',
        region,
        o,
        o ? new V(...j[b]!).sub(new V(...j[a]!)) : undefined,
        o ? [[0, o.y, o.z]] : [],
      );
    }
    const tip = landmarks.get(side + 'Tip')?.position;
    const hand = j[wrist];
    const distal = tip && hand ? new V(...tip).sub(new V(...hand)) : undefined;
    cut(
      side + 'PalmGirth',
      side + 'Forearm',
      hand && distal ? new V(...hand).addScaledVector(distal, 0.38) : undefined,
      distal,
    );
    const armCenter = mix(arm, elbow, 0.2);
    cut(
      side + 'ArmholeReference',
      arm,
      armCenter,
      armCenter ? new V(...j[elbow]!).sub(new V(...shoulder!)) : undefined,
      armCenter ? [[0, armCenter.y, armCenter.z]] : [],
    );
    const armhole = measurements.at(-1)!;
    armhole.method = 'proximal arm contour at 20% of humerus, excludes tailoring ease';
    armhole.confidence = armhole.value === null ? 0 : 0.5;
    // Bracket the axillary junction between the merged trunk and a distinct arm.
    const chest = j.Chest;
    if (shoulder && chest && j[elbow] && chest[1] < shoulder[1] && j[elbow][1] < shoulder[1]) {
      let lo = Math.max(chest[1], j[elbow][1]),
        hi = shoulder[1];
      const lateral = (y: number) => {
        const axis = mix(arm, elbow, (shoulder[1] - y) / (shoulder[1] - j[elbow]![1]))!;
        const loop = surface.getCrossSection(axis.toArray()).selected;
        return loop?.points.every((p) => sign * p[0] > 0) ? loop : undefined;
      };
      let last = lateral(lo);
      if (last && !lateral(hi)) {
        for (let k = 0; k < 7; k++) {
          const mid = (lo + hi) / 2,
            loop = lateral(mid);
          if (loop) {
            lo = mid;
            last = loop;
          } else hi = mid;
        }
        const inner = last.points.reduce((a, b) => (sign * a[0] < sign * b[0] ? a : b));
        mark(side + 'Armpit', inner, arm, 'section transition', 0.45);
        add(side + 'ArmpitDepth', shoulder[1] - lo, arm, 'joint to lateral loop transition', 0.45, [
          shoulder,
          inner,
        ]);
      }
    }
    if (!landmarks.get(side + 'Armpit'))
      add(side + 'ArmpitDepth', undefined, arm, 'no isolated upper limb transition');
    const heel = landmarks.get(side + 'Heel')?.position,
      toe = landmarks.get(side + 'Toe')?.position;
    for (const [label, t] of [
      ['ForefootWidth', 0.73],
      ['HeelWidth', 0.17],
      ['Instep', 0.48],
    ] as const) {
      const center = heel && toe ? new V(...heel).lerp(new V(...toe), t) : undefined;
      if (center && j[foot]) center.y = j[foot][1] * 0.2;
      if (!center || !j[foot]) {
        add(side + label, undefined, foot, 'missing foot reference');
        continue;
      }
      if (label === 'Instep') {
        const section = surface.getCrossSection(center.toArray(), [0, 0, 1]);
        const local = section.loops.filter((l) =>
          l.points.every((p) => p[0] * sign > 0 && p[1] < j[foot]![1] * 1.5),
        );
        const loop = local.length === 1 ? local[0] : undefined;
        add(
          side + label,
          loop ? Math.max(...loop.points.map((p) => p[1])) : undefined,
          foot,
          'instep above floor',
          0.55,
          loop?.points,
        );
        continue;
      }
      // Measure a chord of the foot-only horizontal contour at the specified Z.
      const loop = surface.getCrossSection(center.toArray()).selected;
      const points: Point[] = [];
      if (loop && loop.points.every((p) => p[0] * sign > 0))
        loop.points.forEach((p, i) => {
          const q = loop.points[(i + 1) % loop.points.length]!;
          if (p[2] < center.z !== q[2] < center.z)
            points.push(new V(...p).lerp(new V(...q), (center.z - p[2]) / (q[2] - p[2])).toArray());
        });
      add(
        side + label,
        points.length === 2 ? Math.abs(points[0]![0] - points[1]![0]) : undefined,
        foot,
        'horizontal foot chord',
        0.55,
        points,
      );
    }
    const outer = landmarks.get(side + 'OuterShoulder')?.position;
    const base = anchors.neckBase?.[side === 'Left' ? 'left' : 'right'];
    add(
      side + 'ShoulderSlope',
      outer && base
        ? (Math.atan2(base[1] - outer[1], Math.abs(base[0] - outer[0])) * 180) / Math.PI
        : undefined,
      side + 'Shoulder',
      'frontal slope',
      0.55,
      outer && base ? [base, outer] : undefined,
      'degrees',
    );
    const at = (id: string, region: string, target?: Point) => {
      if (target) extreme(side + id, region, (p) => -p.distanceToSquared(new V(...target)));
    };
    at('NeckSurface', 'chest', base);
    path(
      side + 'ShoulderSeam',
      side + 'NeckSurface',
      side + 'OuterShoulder',
      side + 'Shoulder',
      (p, r) => sign * p.x > 0 && ['chest', 'neck', side + 'Shoulder', arm].includes(r),
    );
    at('WristSurface', side + 'Forearm', j[wrist]);
    at('HipSurface', 'pelvis', anchors.fullHip?.[side === 'Left' ? 'left' : 'right']);
    at('OuterAnkle', side + 'Calf', anchors[side + 'AnkleGirth']?.[side === 'Left' ? 'left' : 'right']);
    path(side + 'Sleeve', side + 'OuterShoulder', side + 'WristSurface', arm, (_, r) =>
      [arm, side + 'Shoulder', side + 'Forearm'].includes(r),
    );
    const lower = j[elbow];
    const flexion =
      shoulder && lower && hand
        ? new V(...lower).sub(new V(...shoulder)).angleTo(new V(...hand).sub(new V(...lower)))
        : 0;
    if (surface.state.pose === 'live' && flexion > Math.PI / 6 && lower && shoulder && hand) {
      const apex = new V(...lower)
        .multiplyScalar(2)
        .sub(new V(...shoulder))
        .sub(new V(...hand))
        .normalize();
      extreme(
        side + 'ElbowSurface',
        arm,
        (p) => {
          const d = p.clone().sub(new V(...lower));
          return d.dot(apex) - d.lengthSq() * 20;
        },
        [...(regions[arm] ?? []), ...(regions[side + 'Forearm'] ?? [])],
      );
      const allow = (_: V, r: string) => [arm, side + 'Shoulder', side + 'Forearm'].includes(r);
      path(side + 'UpperSleeve', side + 'OuterShoulder', side + 'ElbowSurface', arm, allow);
      path(side + 'LowerSleeve', side + 'ElbowSurface', side + 'WristSurface', side + 'Forearm', allow);
      const [upper, fore] = measurements.slice(-2);
      const valid = upper?.path && fore?.path;
      add(
        side + 'BentSleeve',
        valid ? upper!.value! + fore!.value! : undefined,
        arm,
        'live surface path over flexed elbow',
        0.5,
        valid ? [...upper!.path!, ...fore!.path!.slice(1)] : undefined,
      );
    } else add(side + 'BentSleeve', undefined, arm, 'requires live elbow flexion above 30 degrees');
    path(
      side + 'Outseam',
      side + 'HipSurface',
      side + 'OuterAnkle',
      side + 'Thigh',
      (p, r) => p.x * sign > 0 && ['pelvis', side + 'Thigh', side + 'Calf'].includes(r),
    );
  }
  line('shoulderWidth', 'LeftOuterShoulder', 'RightOuterShoulder', 'shoulder');
  for (const dir of ['front', 'back'] as const) {
    for (const [id, region] of [
      ['chest', 'chest'],
      ['waist', 'waist'],
    ] as const) {
      const p = anchors[id]?.[dir];
      if (p) extreme(dir + id, region, (q) => -q.distanceToSquared(new V(...p)));
    }
    path(
      dir + 'Torso',
      dir + 'chest',
      dir + 'waist',
      'chest',
      (p, r) => ['chest', 'waist', 'pelvis'].includes(r) && p.z * (dir === 'front' ? 1 : -1) > 0,
    );
  }
  // Find the two waist intersections on the same sagittal chain below the waist.
  const waist = anchors.waist;
  if (waist && j.Hips) {
    const mid = j.Hips[0],
      level = waist.front[1];
    const sagittal = surface.getCrossSection([mid, level, 0], [1, 0, 0]);
    const candidates = [
      ...sagittal.loops.map((l) => ({ ...l, closed: true })),
      ...sagittal.chains.map((points) => ({ points, closed: false })),
    ];
    const chains: Point[][] = [];
    for (const { points, closed } of candidates) {
      const start = points.findIndex((p) => p[1] > level);
      if (start < 0) continue;
      let chain: Point[] = [];
      for (let k = 0; k < (closed ? points.length : points.length - start - 1); k++) {
        const a = points[(start + k) % points.length]!,
          b = points[(start + k + 1) % points.length]!;
        if (a[1] < level !== b[1] < level) {
          const hit = new V(...a).lerp(new V(...b), (level - a[1]) / (b[1] - a[1])).toArray();
          chain.push(hit);
          if (b[1] >= level) {
            if (chain[0]![2] * hit[2] < 0) chains.push(chain);
            chain = [];
          }
        }
        if (b[1] < level) chain.push(b);
      }
    }
    if (chains.length === 1) {
      const points = chains[0]!;
      if (points[0]![2] < 0) points.reverse();
      const bottom = points.reduce((a, b) => (a[1] < b[1] ? a : b));
      const k = points.indexOf(bottom);
      mark('crotch', bottom, 'pelvis', 'sagittal contour', 0.6);
      for (const [id, line] of [
        ['frontRise', points.slice(0, k + 1)],
        ['backRise', points.slice(k)],
        ['crotchPath', points],
      ] as const) {
        add(
          id,
          line.reduce((d, p, i) => (i ? d + new V(...p).distanceTo(new V(...line[i - 1]!)) : 0), 0),
          'pelvis',
          'sagittal contour',
          0.6,
          line,
        );
      }
      for (const side of sides) {
        const inner = anchors[side + 'AnkleGirth']?.[side === 'Left' ? 'right' : 'left'];
        if (!inner) continue;
        extreme(side + 'InnerAnkle', side + 'Calf', (p) => -p.distanceToSquared(new V(...inner)));
        extreme(side + 'Junction', side + 'Thigh', (p) => -p.distanceToSquared(new V(...bottom)));
        path(side + 'Inseam', side + 'Junction', side + 'InnerAnkle', side + 'Thigh', (_, r) =>
          [side + 'Thigh', side + 'Calf'].includes(r),
        );
      }
    }
  }
  for (const id of ['frontRise', 'backRise', 'crotchPath', 'LeftInseam', 'RightInseam'].filter(
    (id) => !measurements.some((m) => m.id === id),
  ))
    add(id, undefined, 'unresolved', 'requires verified surface references');
  return { measurements, landmarks: Object.fromEntries(landmarks), crossSections, anchors };
}
