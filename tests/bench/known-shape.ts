// Benchmark A: original characters whose true shape is known. Each one is drawn as reference
// outlines, then rebuilt from the drawings alone, so the error can be given in millimetres.
// Reading faces, hair and colors from pixels is not part of it. See docs/studio-next/results.
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { AssetLoader } from '@character-studio/asset-loader';
import { AssetRegistry } from '@character-studio/asset-registry';
import { ModularCharacterAssembler } from '@character-studio/character-assembler';
import { bodyMorphDefinitions, createDefaultCharacterConfig, type CharacterConfig } from '@character-studio/shared-types';
import { PosedFigure, type Stance } from '../../apps/creator/src/photo/align/figure';
import { project, straight, type Lens } from '../../apps/creator/src/photo/align/lens';
import { readDrawing, type Drawing, type Figure } from '../../apps/creator/src/photo/align/outline';
import { isHair } from '../../apps/creator/src/photo/stage';
import { withAlexPreview } from '../../apps/creator/src/runtime/runtimeBridge';
import manifest from '../../assets/registry.json';

/** Repeatable numbers from 0 to 1. */
export function random(seed: number) {
  let a = seed * 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const loader = new AssetLoader({
  fetchImpl: async (input) => new Response(new Uint8Array(readFileSync(String(input)
    .replace('/assets/alex-preview/', 'review/alex-v2/creator-dev/').replace('creator-dev/upper-r1/', 'upper-r1/models/').replace(/^\//, '')))),
});

export const COUNT = 24;
const PROPORTIONS = ['torsoProportion', 'legProportion', 'armProportion', 'neckProportion', 'handSize'] as const;

export interface Known { id: string; body: 'male' | 'female'; dressed: boolean; start: CharacterConfig; truth: CharacterConfig }
/** Adult characters only. Shapes stay within reach of the sliders the fit may use. */
export function known(i: number): Known {
  const next = random(i + 1), between = (a: number, b: number) => a + (b - a) * next();
  const body = i % 2 ? 'female' : 'male', dressed = i % 4 > 1;
  const start = createDefaultCharacterConfig(body, body === 'male' ? 'male_lean' : 'female_slim');
  Object.assign(start.body, body === 'male' ? { assetId: 'body_male_alex_v2', assetVersion: '2.0.0' } : { assetId: 'body_female_anya_v2', assetVersion: '2.0.0' });
  for (const slot of ['face', 'hair', 'eyes', 'upperClothing', 'lowerClothing', 'footwear'] as const) start.slots[slot] = null;
  if (dressed) start.appearance.outfitDesign = {
    version: 1,
    top: { kind: 'shirt', color: '#405070', accentColor: '#203040', collar: 'crew', collarHeight: 0.3, sleeve: 0.4, length: 0.2, fit: between(0.1, 0.5), closure: 'hidden' },
    bottom: { kind: 'trousers', color: '#303038', length: 1, fit: between(0.1, 0.5), flare: 0.1 },
  } as CharacterConfig['appearance']['outfitDesign'];
  const truth = structuredClone(start);
  for (const { key, min, max, defaultValue } of bodyMorphDefinitions(start.body.assetId)) {
    const value = start.body.morphs[key] ?? defaultValue;
    truth.body.morphs[key] = Math.round(100 * Math.min(max, Math.max(min, value + between(-0.3, 0.3)))) / 100;
  }
  for (const key of PROPORTIONS) truth.body.proportions[key] = Math.round(1000 * between(0.92, 1.08)) / 1000;
  return { id: `${body}-${String(i + 1).padStart(2, '0')}${dressed ? '-dressed' : ''}`, body, dressed, start, truth };
}

/** The same body without generated clothes. */
export function bare(config: CharacterConfig): CharacterConfig {
  const out = structuredClone(config);
  delete out.appearance.outfitDesign;
  return out;
}

export async function load(config: CharacterConfig) {
  const assembler = new ModularCharacterAssembler(withAlexPreview(new AssetRegistry(manifest)), loader);
  const instance = await assembler.loadCharacter(structuredClone(config));
  // Where the face reader finds them on both bodies, in the space of the head bone.
  const eyes = new THREE.Vector3(0, 0.085, 0.09), chin = new THREE.Vector3(0, 0.005, 0.09);
  return { assembler, instance, figure: new PosedFigure(instance, isHair, eyes, chin) };
}
export type Loaded = Awaited<ReturnType<typeof load>>;

/** Fills the outline of a figure into a picture, soles near the lower edge. */
export function paint({ points: p, triangles: t }: Pick<Figure, 'points' | 'triangles'>, size = 900) {
  const w = size, h = Math.round(size * 1.12), unit = size * 0.86, floor = h - 24, mask = new Uint8Array(w * h);
  const X = (i: number) => w / 2 + p[2 * i]! * unit, Y = (i: number) => floor - p[2 * i + 1]! * unit;
  for (let k = 0; k < t.length; k += 3) {
    const own = [t[k]!, t[k + 1]!, t[k + 2]!].map((i) => [X(i), Y(i)] as const), ys = own.map((q) => q[1]);
    for (let y = Math.max(0, Math.ceil(Math.min(...ys) - 0.5)); y < Math.min(h, Math.max(...ys) - 0.5); y++) {
      let from = Infinity, to = -Infinity;
      for (let e = 0; e < 3; e++) {
        const [ax, ay] = own[e]!, [bx, by] = own[(e + 1) % 3]!;
        if (ay <= y + 0.5 === by <= y + 0.5) continue;
        const x = ax + ((y + 0.5 - ay) * (bx - ax)) / (by - ay);
        from = Math.min(from, x);
        to = Math.max(to, x);
      }
      for (let x = Math.max(0, Math.ceil(from - 0.5)); x < Math.min(w, to - 0.5); x++) mask[y * w + x] = 1;
    }
  }
  return { mask, w, h, unit, floor };
}

/** The outline as the reader would return it, with the eye line up to 0.4% and the size of the head up to 3% off. */
export function drawn(figure: ReturnType<PosedFigure['view']>, noise: () => number): Drawing {
  const { mask, w, h, unit, floor } = paint(figure);
  const face = { method: 'face landmarks' as const, x: w / 2 + figure.eye * unit, y: floor - unit * (1 + (noise() - 0.5) * 0.008), unit: figure.head * unit * (1 + (noise() - 0.5) * 0.06), roll: 0, turn: 0, eyes: [], width: 1.4 * figure.head * unit, confidence: 1 };
  const drawing = readDrawing(mask, null, w, h, face);
  if (!drawing) throw new Error('The drawing could not be read.');
  return drawing;
}

export function sheets(source: Loaded, height: number, next: () => number) {
  const wobble = (by: number) => (next() - 0.5) * 2 * by, { figure } = source;
  const stance = (arm: number): Stance => ({ arm: [arm + wobble(4), arm + wobble(4)], elbow: [wobble(4), wobble(4)], leg: [4 + wobble(2), 4 + wobble(2)], knee: [wobble(2), wobble(2)], lean: wobble(1) });
  const take = (s: Stance, lens: Lens, back: boolean) => {
    figure.pose(s);
    return drawn(figure.view(project(lens, height / 2, back)), next);
  };
  const front = take(stance(38), straight, false), back = take(stance(38), straight, true);
  figure.poseSide({ arm: wobble(8), elbow: 6 + wobble(6), leg: wobble(1.5), lean: wobble(1.5) });
  const from = (yaw: number) => drawn(figure.view(project({ inverse: 0, pitch: 0, yaw }, height / 2)), next);
  return { front, back, side: from(90), slanted: from(50) };
}

/** Distances between the same points of two bodies in the same stance, in millimetres. Clothes are left out. */
export function surfaceError(a: Loaded, b: Loaded) {
  const pose: Stance = { arm: [40, 40], elbow: [0, 0], leg: [4, 4], knee: [0, 0], lean: 0 };
  const read = ({ figure, instance }: Loaded) => {
    figure.pose(pose);
    const p = figure.positions().slice(), hips = new THREE.Vector3().setFromMatrixPosition(instance.boneMap.Hips!.matrixWorld);
    const { parts } = figure as unknown as { parts: { mesh: THREE.Mesh; offset: number; count: number }[] };
    const body = parts.find(({ mesh }) => /Body$/.test(mesh.name));
    if (!body) throw new Error(`No body among ${parts.map(({ mesh }) => mesh.name).join(', ')}`);
    return { p, hips, body };
  };
  const m = read(a), n = read(b), all: { across: number; deep: number; full: number; y: number }[] = [];
  for (let i = 0; i < m.body.count; i++) {
    const k = 3 * (m.body.offset + i), l = 3 * (n.body.offset + i);
    const d = [m.p[k]! - m.hips.x - n.p[l]! + n.hips.x, m.p[k + 1]! - n.p[l + 1]!, m.p[k + 2]! - m.hips.z - n.p[l + 2]! + n.hips.z].map((v) => v * 1000);
    all.push({ across: Math.abs(d[0]!), deep: Math.abs(d[2]!), full: Math.hypot(...d), y: m.p[k + 1]! });
  }
  return all;
}
export const quantile = (v: number[], q: number) => [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(q * v.length))]!;

/** Depth of the bare torso from front to back near its middle, in millimetres, at six heights from hips to chest. */
export function torsoDepth({ figure, instance }: Loaded, height: number) {
  figure.pose({ arm: [80, 80], elbow: [0, 0], leg: [4, 4], knee: [0, 0], lean: 0 });
  const p = figure.positions(), { parts } = figure as unknown as { parts: { mesh: THREE.Mesh; offset: number; count: number }[] };
  const { mesh, offset } = parts.find((part) => /Body$/.test(part.mesh.name))!, x0 = instance.boneMap.Hips!.matrixWorld.elements[12]!;
  const index = mesh.geometry.index!, at = (k: number) => 3 * (offset + index.getX(k));
  return [0.54, 0.58, 0.62, 0.66, 0.7, 0.74].map((f) => {
    let low = Infinity, high = -Infinity;
    for (let k = 0; k < index.count; k++) {
      const a = at(k), b = at(k % 3 === 2 ? k - 2 : k + 1), ya = p[a + 1]! - f * height, yb = p[b + 1]! - f * height;
      if (ya <= 0 === yb <= 0) continue;
      const t = ya / (ya - yb), x = p[a]! + t * (p[b]! - p[a]!), z = p[a + 2]! + t * (p[b + 2]! - p[a + 2]!);
      if (Math.abs(x - x0) > 0.08) continue;
      low = Math.min(low, z);
      high = Math.max(high, z);
    }
    return (high - low) * 1000;
  });
}
