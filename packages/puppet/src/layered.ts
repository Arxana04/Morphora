import { z } from 'zod';
import type { LayerInput, PuppetInput, ShapeId } from './format.js';

// Interchange only. No external resolution, evaluation of scripts, or project writes.
const unit = z.number().min(0).max(1);
const coordinate = z.number().min(-1).max(2);
const point = z.object({ x: coordinate, y: coordinate });
const size = z.number().int().positive().max(8192);
const name = z.string().trim().min(1).max(512);
const texture = name.refine((path) => path.endsWith('.png') && !/[\\:%?#\u0000-\u001f]/.test(path)
  && path.split('/').every((s) => !!s && s !== '.' && s !== '..'), 'Expected a local PNG path');
const mesh = z.object({
  points: z.array(point).min(3).max(100_000),
  uvs: z.array(z.object({ x: unit, y: unit })).max(100_000),
  triangles: z.array(z.number().int().nonnegative()).min(3).max(600_000),
  influences: z.object({ head: z.array(unit), body: z.array(unit), physics: z.array(unit),
    physicsRelease: z.array(unit), pin: z.array(unit) }).partial().optional(),
});
const part = z.object({
  id: name, sourceName: name, role: name, order: z.number().int(), texture,
  side: z.enum(['center', 'left', 'right']).default('center'),
  visible: z.boolean().default(true), opacity: unit, blendMode: name, clipLayerId: name.optional(),
  mouthVariant: name.optional(), blinkMode: name.optional(),
  bounds: point.extend({ width: z.number().positive().max(3), height: z.number().positive().max(3) }),
  weights: z.object({ head: unit, body: unit, gaze: unit, physics: unit }), mesh,
});
const project = z.object({
  version: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  name, canvas: z.object({ width: size, height: size }),
  anchors: z.object({ eyeLeft: point, eyeRight: point, headTop: point, chin: point, neck: point, bodyCenter: point }).partial(),
  layers: z.array(part).min(1).max(300),
  runtime: z.object({
    features: z.object({ headTurn: z.boolean(), gaze: z.boolean(), blink: z.boolean(), mouthMotion: z.boolean(), hairPhysics: z.boolean() }).partial(),
    envelope: z.object({ globalScale: unit }).partial().optional(),
  }).optional(),
});
export type ArtProject = z.infer<typeof project>;
export type ArtLayer = ArtProject['layers'][number];
type Point = z.infer<typeof point>;
type XYZ = [number, number, number];

export function readLayerProject(source: unknown): ArtProject {
  const parsed = project.safeParse(source);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    throw Error('Invalid PuppetLoom project at ' + issue.path.join('.') + ' · ' + issue.message);
  }
  const p = parsed.data, ids = new Map(p.layers.map((l) => [l.id, l]));
  if (ids.size !== p.layers.length) throw Error('Layer IDs must be unique.');
  let vertices = 0, indices = 0;
  for (const l of p.layers) {
    const { points, uvs, triangles, influences } = l.mesh;
    if (points.length !== uvs.length || triangles.length % 3 || triangles.some((i) => i >= points.length)
      || Object.values(influences ?? {}).some((values) => values?.length !== points.length)) {
      throw Error('Invalid mesh or weights for ' + l.sourceName);
    }
    vertices += points.length; indices += triangles.length;
    if (vertices > 400_000 || indices > 2_400_000) throw Error('This puppet mesh is too large.');
    if (l.clipLayerId && (!ids.has(l.clipLayerId) || ids.get(l.clipLayerId)?.clipLayerId)) throw Error('Invalid clipping layer for ' + l.sourceName);
  }
  p.layers.sort((a, b) => a.order - b.order);
  return p;
}

const roles: Record<string, LayerInput['role']> = {
  backHair: 'hair', frontHair: 'hair', sideHair: 'hair', face: 'face',
  eyeWhite: 'eyes', iris: 'eyes', eyelash: 'lashes', eyeClosed: 'lashes',
  mouth: 'mouth', topWear: 'clothing', bottomWear: 'clothing', neck: 'body',
  arm: 'body', leg: 'body', hand: 'body', foot: 'body', body: 'body',
};
const middle = (b: ArtLayer['bounds']) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
const clamp = (v: number) => Math.max(0, Math.min(1, v));

/** Source coordinates are normalized, Y down. The rig is in metres with depth towards the viewer.
 * Keep the authored mesh and UVs. Depth and motion are estimates, never a claim of calibration parity. */
export function rigLayers(p: ArtProject, atlas: { size: number; places: (Point & { width: number; height: number })[] }) {
  const notes: string[] = [], a = p.anchors, features = p.runtime?.features ?? {};
  const face = p.layers.find((l) => l.role === 'face')?.bounds;
  const center = face ? middle(face) : { x: 0.5, y: 0.28 };
  const aspect = p.canvas.width / p.canvas.height;
  const height = Math.min(2.4, 3 / aspect, Math.max(0.32, 0.24 / (face?.height ?? 0.18)));
  const width = height * aspect;
  const X = (x: number) => width * (x - center.x), Y = (y: number) => height * (1 - y);
  const at = (v: Point): XYZ => [X(v.x), Y(v.y), 0];
  const radius = Math.max(0.035, (face?.width ?? 0.25) * width * 0.5);
  const neck = a.neck ?? a.chin ?? { x: center.x, y: center.y + (face?.height ?? 0.26) * 0.52 };
  const head = { ...center, y: center.y + (face?.height ?? 0.26) * 0.15 };
  const depth = (x: number, y: number) => radius * 0.62 / (1 + 0.55 * ((x / radius) ** 2 + ((y - Y(center.y)) / radius) ** 2));
  // Morphora uses screen sides. PuppetLoom's left is the subject's own left.
  const screen = (l: ArtLayer) => l.side === 'center' ? Number(middle(l.bounds).x >= center.x) : Number(l.side === 'left');
  const find = (role: string, i: number) => p.layers.find((l) => l.role === role && screen(l) === i);
  const eye = (i: number): XYZ => {
    const layer = find('iris', i) ?? find('eyeWhite', i);
    const anchor = (i ? a.eyeLeft : a.eyeRight) ?? (layer ? middle(layer.bounds) : center);
    const [x, y] = at(anchor);
    return [x, y, depth(x, y) - Math.min(radius * 0.3, (layer?.bounds.width ?? 0.05) * width * 0.65)];
  };
  const ids = new Map<string, string>(), used = new Set<string>();
  for (const l of p.layers) {
    const base = l.sourceName.slice(0, 58);
    let id = base;
    for (let n = 2; used.has(id); n++) id = base + ' ' + n;
    used.add(id); ids.set(l.id, id);
  }
  const variants = p.layers.filter((l) => l.role === 'mouth' && l.mouthVariant);
  const hasOpen = variants.some((l) => l.mouthVariant === 'open');
  const layers = p.layers.map((l, k): LayerInput => {
    const { points: src, uvs: tex, triangles, influences } = l.mesh, n = src.length, r = l.bounds;
    const place = atlas.places[k]!, side = screen(l), iris = l.role === 'iris';
    const role = Object.hasOwn(roles, l.role) ? roles[l.role]! : 'prop';
    const points = new Float32Array(n * 3), normals = new Int8Array(n * 3), weights = new Uint8Array(n * 3);
    const uvs = new Float32Array(n * 2), sway = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const v = src[i]!, uv = tex[i]!, x = X(v.x), y = Y(v.y);
      const t = clamp((v.y - r.y) / r.height);
      const lock = 1 - (influences?.pin?.[i] ?? 0);
      const h = l.weights.head * (influences?.head?.[i] ?? 1);
      const b = l.weights.body * (influences?.body?.[i] ?? 1);
      const neckShare = l.role === 'neck' ? 1 - t : 0;
      const share = l.role === 'neck' ? 0 : h;
      const body = l.role === 'neck' ? t : Math.min(1 - share, b);
      const headByte = Math.round(255 * lock * share), neckByte = Math.round(255 * lock * neckShare);
      weights.set([Math.min(255 - headByte - neckByte, Math.round(255 * lock * body)), neckByte, headByte], i * 3);
      points.set([x, y, share * depth(x, y)], 3 * i);
      normals[3 * i + 2] = 127;
      uvs[2 * i] = (place.x + place.width * uv.x) / atlas.size;
      uvs[2 * i + 1] = (place.y + place.height * uv.y) / atlas.size;
      const release = influences?.physicsRelease?.[i] ?? t * t;
      sway[i] = Math.round(255 * lock * release * l.weights.physics * (influences?.physics?.[i] ?? 1));
    }
    const shapes: LayerInput['shapes'] = [];
    const shape = (id: ShapeId, delta: (x: number, y: number) => [number, number]) => {
      const offsets = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) offsets.set(delta(points[i * 3]!, points[i * 3 + 1]!), i * 3);
      shapes.push({ id, points: Uint32Array.from(src, (_, i) => i), offsets });
    };
    const cx = X(middle(r).x), cy = Y(middle(r).y);
    if (l.role === 'eyebrow') {
      shape('brow.up', () => [0, radius * 0.075]);
      shape('brow.down', () => [0, -radius * 0.04]);
    }
    if (role === 'body' || role === 'clothing') shape('body.breath', (x, y) => [x * 0.009, 0.003 * clamp(1 - Math.abs(y - Y(neck.y)) / 0.3)]);
    if (role === 'mouth' && features.mouthMotion !== false) {
      if (!hasOpen) shape('mouth.open', (_, y) => [0, (y - cy) * 1.1]);
      shape('mouth.smile', (x) => [0, Math.abs(x - cx) * 0.26]);
      shape('mouth.frown', (x) => [0, -Math.abs(x - cx) * 0.24]);
      shape('mouth.o', (x, y) => [(cx - x) * 0.35, (y - cy) * 0.32]);
    }
    const white = find('eyeWhite', side);
    const clip = l.clipLayerId ?? (iris ? white?.id : undefined);
    let fade: LayerInput['fade'], visible = l.visible;
    if (role === 'eyes' || role === 'lashes') {
      const shut = find('eyeClosed', side), channel = side ? 'eye.right' : 'eye.left';
      if (features.blink === false) {
        if (l.role === 'eyeClosed') visible = false;
      } else if (shut) {
        fade = { channel, reverse: l.role !== 'eyeClosed' };
      } else if (!iris || !clip) {
        const lid = white?.bounds ?? r;
        const line = Y(lid.y + lid.height * 0.65);
        shape(channel, (_, y) => [0, (line - y) * (role === 'lashes' ? 0.8 : 1)]);
      }
    }
    if (role === 'mouth' && l.mouthVariant) {
      if (!['open', 'closed'].includes(l.mouthVariant)) visible = false;
      else if (hasOpen && features.mouthMotion !== false) fade = { channel: 'mouth.open', reverse: l.mouthVariant === 'closed' };
      else if (l.mouthVariant === 'open') visible = false;
    }
    return {
      id: ids.get(l.id)!, role, visible, texture: 0, points, normals, uvs, weights, shapes, fade,
      triangles: Uint32Array.from(triangles), clip: clip ? ids.get(clip) : undefined,
      eye: iris && l.weights.gaze && features.gaze !== false ? (side ? 1 : 0) : undefined,
      sway: features.hairPhysics !== false && sway.some(Boolean) ? sway : undefined,
    };
  });
  if (!face) notes.push('No face layer was identified. Head depth and framing are estimates.');
  if (features.blink === false) notes.push('Blink was disabled in the source project.');
  if (features.mouthMotion === false) notes.push('Mouth motion was disabled in the source project.');
  if (p.layers.some((l) => !['normal', 'pass through'].includes(l.blendMode))) notes.push('Non-normal blend modes use normal blending. Check translucent details.');
  if (p.layers.some((l) => l.role === 'unknown')) notes.push('Unrecognized layers keep their artwork without specialized motion.');
  if (variants.some((l) => !['open', 'closed'].includes(l.mouthVariant!))) notes.push('Additional mouth variants start hidden. Only the open and closed pair is driven.');
  const scale = features.headTurn === false ? 0 : p.runtime?.envelope?.globalScale ?? 1;
  const input: Omit<PuppetInput, 'pictures'> = {
    name: p.name.slice(0, 64), drawing: 'painted', layers, resolution: p.canvas,
    canvas: { left: X(0), right: X(1), bottom: 0, top: height },
    joints: [at(a.bodyCenter ?? { x: 0.5, y: 0.8 }), at(neck), at(head)], eyes: [eye(0), eye(1)],
    limits: { yaw: 20 * scale, pitch: 14 * scale },
  };
  return { input, notes };
}
