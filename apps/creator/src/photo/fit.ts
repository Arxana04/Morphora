// Refines the first guess by looking: render the character, measure it like the
// picture, change a setting and keep it only if the difference got smaller.
import type * as THREE from 'three';
import { hairControls, type CharacterConfig, type HairControl } from '@character-studio/shared-types';
import type { CharacterAssembler } from '@character-studio/character-assembler';
import { getCreatorAssembler } from '../runtime/runtimeBridge';
import { useMotion } from '../runtime/alexMotion';
import { useCreatorStore } from '../store/useCreatorStore';
import type { PhotoAnalysis, PhotoRegions } from './analyze';
import { distance, hexToLab, labToHex, toLab, type Lab } from './color';
import { canApply, type FaceDesign, type PhotoPatch } from './character';
import { faceDifference, faceError, hairError, hairGrid, measureBody, overlap, type BodyMeasures, type FaceMeasures, type HairGrid } from './compare';
import { measureDetails } from './details';
import { measureFace, measureHair, measureHairColors, type HairShape } from './measure';
import type { PhotoModels } from './models';
import { frameFromLandmarks, fromHead, skinColor, type FaceFrame } from './regions';
import { descend } from './search';
import { CharacterStage } from './stage';

export interface FitGoal {
  frontal: boolean;
  /** The hair outline again after moving and scaling the head frame. Needed when the head is turned. */
  moved: (u: number, v: number, scale: number) => HairGrid;
  grid: HairGrid;
  shape: HairShape;
  hasHair: boolean;
  hair: Lab;
  skin: Lab;
  face: FaceMeasures | null;
  body: BodyMeasures | null;
  /** Why some parts are left at the first guess. */
  skipped: string[];
}

export function fitGoal(analysis: PhotoAnalysis, head: PhotoRegions, figure: PhotoRegions | null): FitGoal {
  const skipped: string[] = [];
  const frontal = analysis.face.turned <= 0.3;
  if (!frontal) skipped.push('The face is turned, so its shape was not fitted. Use a front view for that.');
  const drawn = analysis.look.value === 'anime';
  // Real proportions on a drawn head would turn into a caricature. The first guess compares with typical faces instead.
  if (frontal && !drawn) skipped.push('The face in a photograph is only translated to the drawn style, not fitted point by point.');
  const face = frontal && drawn && analysis.ratios.value ? { ...analysis.ratios.value, ...analysis.strokes.value } : null;
  let body: BodyMeasures | null = null;
  if (figure) {
    // The figure must stand straight. Its own head says so.
    if (figure.face.turn <= 0.3 && Math.abs(figure.face.roll) < 0.15) body = measureBody(figure.foreground.mask, figure.width, figure.height, figure.face);
    else skipped.push('The figure is posed or turned, so body proportions were not fitted.');
  }
  const { mask } = head.hair, f = head.face;
  return {
    frontal: frontal && Math.abs(f.roll) < 0.25,
    moved: (u, v, scale) => hairGrid(mask, head.width, head.height, { ...f, ...fromHead(f, u, v), unit: f.unit * scale }),
    grid: hairGrid(head.hair.mask, head.width, head.height, head.face), shape: analysis.hair.shape.value,
    hasHair: analysis.hair.found, hair: hexToLab(analysis.hair.base.value), skin: hexToLab(analysis.skin.value), face, body, skipped,
  };
}

export interface FitReport {
  /** Each pair is before and after. Null where nothing could be compared. */
  hairOverlap: [number, number] | null;
  hairColor: [number, number] | null;
  skinColor: [number, number] | null;
  /** Average difference in slider units. */
  face: [number, number] | null;
  /** Average relative difference of head, leg and arm size. */
  body: [number, number] | null;
  seconds: number;
  renders: number;
  notes: string[];
}

const pause = () => new Promise<void>((resolve) => {
  const timer = setTimeout(resolve, 60);
  requestAnimationFrame(() => { clearTimeout(timer); resolve(); });
});
const two = (v: number) => Math.round(v * 1000) / 1000;

export async function fitCharacter(goal: FitGoal, first: PhotoPatch, models: PhotoModels, { seconds = 20, progress }: { seconds?: number; progress?: (text: string) => void } = {}): Promise<{ patch: PhotoPatch; proportions: CharacterConfig['body']['proportions'] | null; report: FitReport }> {
  const assembler = await getCreatorAssembler() as CharacterAssembler & { setFaceDesign?: (design?: FaceDesign) => void };
  const instance = assembler.getInstance();
  if (!instance) throw new Error('Load a character first.');
  const report: FitReport = { hairOverlap: null, hairColor: null, skinColor: null, face: null, body: null, seconds: 0, renders: 0, notes: [...goal.skipped] };
  const patch = structuredClone(first);
  const started = performance.now();
  const config = useCreatorStore.getState().config;
  const changed = () => useCreatorStore.getState().config !== config;
  const until = (share: number) => ({ stop: () => performance.now() - started > seconds * 1000 * share || changed() });

  // A moving character cannot be compared.
  const motion = useMotion.getState();
  useMotion.setState({ playing: false, clip: '' });
  await pause();
  await pause();
  const calm = instance.face.suppressed;
  instance.face.suppressed = true;
  instance.face.update(Math.max(0.02, instance.face.duration));

  try {
    const stage = new CharacterStage(instance, Math.max(...goal.shape.drop));
    const size = 384;
    let frame: FaceFrame | null = null;
    const hairMask = () => {
      instance.hair.reset();
      report.renders++;
      return stage.mask(stage.head, 'hair');
    };
    const look = () => {
      instance.hair.reset();
      report.renders += 2;
      const near = stage.look(stage.face);
      const found = models.face.detect(near.canvas).faceLandmarks[0];
      if (!found) return null;
      const points = found.map((p) => ({ x: p.x * size, y: p.y * size, z: p.z * size }));
      const close = frameFromLandmarks(points), nearLab = toLab(near.pixels);
      const skin = skinColor(nearLab, size, size, close, points).color;
      const { strokes } = measureDetails(nearLab, size, size, close, points, skin, stage.mask(stage.face, 'hair'));
      // The same face in the window that shows all the hair.
      const zoom = stage.face.half / stage.head.half;
      const own: FaceFrame = { ...close, unit: close.unit * zoom, x: size / 2 + (close.x - size / 2) * zoom, y: size / 2 + (close.y - size / 2) * zoom + ((stage.head.y - stage.face.y) * size) / (2 * stage.head.half) };
      return { lab: toLab(stage.look(stage.head).pixels), frame: own, mask: hairMask(), skin, measures: { ...measureFace(points), ...strokes } as FaceMeasures };
    };

    const start = look();
    if (!start) {
      report.notes.push('The face of the character could not be measured, so the first guess was kept.');
      return { patch, proportions: null, report };
    }
    frame = start.frame;

    if (goal.face && canApply('faceDesign') && assembler.setFaceDesign) {
      progress?.('Fitting the face');
      const guess = patch.faceDesign as FaceDesign & Record<string, number>;
      let design = { ...guess }, now = start, low = faceError(goal.face, now.measures);
      const before = low, { stop } = until(0.35);
      const active = new Set(Object.keys(faceDifference(goal.face, now.measures)));
      const attempt = (next: typeof design) => {
        assembler.setFaceDesign!(next);
        const seen = look();
        return seen && { seen, error: faceError(goal.face!, seen.measures) };
      };
      for (let round = 0; round < 10 && active.size && !stop(); round++) {
        const gaps = faceDifference(goal.face, now.measures) as Record<string, number>;
        const next = { ...design }, moved: string[] = [];
        for (const key of active) {
          // Small gaps are landmark noise. Stay near the first guess, extremes look worse than they measure.
          const value = two(Math.min(1, guess[key]! + 0.5, Math.max(-1, guess[key]! - 0.5, design[key]! + 0.7 * gaps[key]!)));
          if (Math.abs(gaps[key]!) < 0.15 || value === design[key]) active.delete(key);
          else {
            (next as Record<string, unknown>)[key] = value;
            moved.push(key);
          }
        }
        if (!moved.length) break;
        const tried = attempt(next);
        await pause();
        if (!tried) break;
        // Keep a setting only if its own measurement followed it.
        const left = faceDifference(goal.face, tried.seen.measures) as Record<string, number>;
        const useless = moved.filter((key) => !(Math.abs(gaps[key]!) - Math.abs(left[key] ?? 9) > 0.2 * Math.abs(next[key]! - design[key]!)));
        for (const key of useless) {
          (next as Record<string, unknown>)[key] = design[key];
          active.delete(key);
        }
        if (useless.length === moved.length) continue;
        const kept = useless.length ? attempt(next) : tried;
        if (kept && kept.error < low - 0.002) [design, now, low] = [next, kept.seen, kept.error];
        else break;
      }
      if (changed()) throw new Changed();
      assembler.setFaceDesign(design);
      patch.faceDesign = design;
      frame = now.frame;
      report.face = [two(before), two(low)];
    }

    if (goal.hasHair) {
      progress?.('Fitting the hair');
      const own = frame;
      const see = () => {
        const mask = hairMask();
        return { grid: hairGrid(mask, size, size, own), shape: measureHair(mask, size, size, own, start.lab) };
      };
      const design = patch.hairDesign;
      const same = design.sideLength === design.backLength && design.style !== 'twinTails';
      const keys: HairControl[] = ['frontLength', 'sideLength', 'volume', 'spike', ...(same ? [] : ['backLength' as const]), 'density', 'lockWidth', ...(design.fringe === 'swept' || design.fringe === 'curtain' ? ['part' as const] : [])];
      const steps: Partial<Record<HairControl, [number, number]>> = { frontLength: [2, 0.5], sideLength: [3, 0.5], backLength: [6, 2], volume: [0.2, 0.05], spike: [0.2, 0.05], density: [0.2, 0.1], lockWidth: [0.25, 0.1], part: [0.2, 0.1] };
      // Stay on the slider positions the user can set.
      const shaped = (v: Record<string, number>) => {
        const snapped = Object.fromEntries(Object.entries(v).map(([k, x]) => {
          const { min, max, step } = hairControls[k as HairControl];
          return [k, two(Math.min(max, min + Math.round((x - min) / step) * step))];
        }));
        return { ...design, ...snapped, ...(same ? { backLength: snapped.sideLength! } : {}) };
      };
      const apply = (v: Record<string, number>) => assembler.setHairDesign(shaped(v));
      let count = 0;
      const initial = Object.fromEntries(keys.map((k) => [k, design[k] as number]));
      const target = { ...goal };
      if (!goal.frontal) {
        // Register the outlines first. Otherwise the turn itself would count as a difference in the haircut.
        const base = see().grid;
        const spot = await descend({ u: 0, v: 0, scale: 1 }, [{ key: 'u', min: -0.5, max: 0.5, step: 0.16, finest: 0.02 }, { key: 'v', min: -0.4, max: 0.4, step: 0.16, finest: 0.02 }, { key: 'scale', min: 0.75, max: 1.3, step: 0.1, finest: 0.02 }], ({ u, v, scale }) => 1 - overlap(goal.moved(u, v, scale), base), until(0.5));
        target.grid = goal.moved(spot.values.u, spot.values.v, spot.values.scale);
      }
      const free = goal.frontal ? keys : keys.filter((k) => k !== 'frontLength' && k !== 'part');
      const overlapBefore = overlap(target.grid, see().grid);
      const error = async (v: Record<string, number>) => {
        apply(v);
        if (++count % 3 === 0) await pause();
        // Far from the first guess needs a clear gain.
        const drift = keys.reduce((s, k) => s + Math.abs(v[k]! - initial[k]!) / (hairControls[k].max - hairControls[k].min), 0);
        return hairError(target, see()) + 0.03 * drift;
      };
      const knobs = free.map((key) => ({ key, min: key === 'lockWidth' ? 0.8 : hairControls[key].min, max: hairControls[key].max, step: steps[key]![0], finest: steps[key]![1] }));
      let result = await descend(initial, knobs, error, until(0.55), 0.002);
      // Fine, dense locks are a different valley that single steps do not reach.
      if (goal.shape.jagged > 0.03 && !until(0.55).stop()) for (const start of [{ density: 1.4, lockWidth: 0.8, spike: 0.85 }, { density: 1.2, lockWidth: 0.9, spike: 1, volume: 0.3 }] as Record<string, number>[]) {
        const other = await descend({ ...initial, ...start }, knobs, error, until(0.85), 0.002);
        if (other.after < result.after) result = other;
      }
      if (changed()) throw new Changed();
      apply(result.values);
      patch.hairDesign = shaped(result.values);
      report.hairOverlap = [two(overlapBefore), two(overlap(target.grid, see().grid))];
    }

    progress?.('Matching colors');
    for (const part of ['hair', 'skin'] as const) {
      if (part === 'hair' && !goal.hasHair) continue;
      const put = (hex: string) => part === 'hair' ? assembler.setHairDesign({ ...patch.hairDesign, baseColor: hex }) : assembler.setSkinTone(hex);
      const read = () => {
        const seen = look();
        if (!seen) return null;
        return part === 'skin' ? seen.skin : measureHairColors(seen.lab, seen.mask, size, size, seen.frame, measureHair(seen.mask, size, size, seen.frame, seen.lab))?.base ?? null;
      };
      let hex = part === 'hair' ? patch.hairDesign.baseColor : patch.skinTone;
      let seen = read(), rate = 0.8;
      if (!seen) continue;
      let low = distance(seen, goal[part]);
      const before = low;
      while (rate > 0.15 && low > 1.5 && !until(1).stop()) {
        const from = hexToLab(hex), next = labToHex(from.map((c, k) => c + rate * (goal[part][k]! - seen![k]!)) as unknown as Lab);
        put(next);
        const after = read();
        if (after && distance(after, goal[part]) < low - 0.2) [hex, seen, low] = [next, after, distance(after, goal[part])];
        else rate /= 2;
        await pause();
      }
      if (changed()) throw new Changed();
      put(hex);
      if (part === 'hair') patch.hairDesign.baseColor = hex;
      else patch.skinTone = hex;
      report[part === 'hair' ? 'hairColor' : 'skinColor'] = [two(before), two(low)];
    }

    let proportions: CharacterConfig['body']['proportions'] | null = null;
    if (goal.body && !until(1).stop()) {
      progress?.('Fitting body proportions');
      const window = stage.figure();
      const own = frame, wanted = goal.body;
      const eyeUp = stage.head.y + stage.head.half * (1 - (2 * own.y) / size), unit = (own.unit * 2 * stage.head.half) / size;
      const original = { ...config.body.proportions };
      const headBone = instance.boneMap.Head, scale = size / (2 * window.half);
      const heightAt = (bone: THREE.Object3D | undefined) => { bone?.updateWorldMatrix(true, false); return bone ? bone.matrixWorld.elements[13]! : 0; };
      const restHead = heightAt(headBone);
      const terms = (m: BodyMeasures | null) => (m ? (['head', 'legs', 'span'] as const).flatMap((k) => (m[k] && wanted[k] ? [(m[k]! - wanted[k]!) / wanted[k]!] : [])) : []);
      const measure = (v: Record<string, number>) => {
        assembler.setProportions({ ...original, ...v });
        report.renders++;
        const mask = stage.mask(window, 'figure');
        // Eyes move with the head bone. Everything is read in the figure window.
        const y = (window.y + window.half - (eyeUp + heightAt(headBone) - restHead)) * scale;
        const seen = measureBody(mask, size, size, { ...own, x: (stage.head.x - window.x + window.half) * scale, y, unit: unit * scale });
        if (seen) seen.span = wanted.span ? armSpan(instance.boneMap, heightAt(headBone) + eyeUp - restHead - heightAt(instance.object3D)) : null;
        return seen;
      };
      const knobs = ['legProportion', 'torsoProportion', 'neckProportion', ...(wanted.span ? ['armProportion'] : [])];
      const zero = Object.fromEntries(knobs.map((k) => [k, original[k as keyof typeof original]]));
      const rms = (v: number[]) => (v.length ? Math.sqrt(v.reduce((s, x) => s + x * x, 0) / v.length) : 1);
      const before = rms(terms(measure(zero)));
      const result = await descend(zero, knobs.map((key) => ({ key, min: 0.85, max: 1.15, step: 0.06, finest: 0.02 })), async (v) => {
        await pause();
        return rms(terms(measure(v))) + 0.02 * knobs.reduce((s, k) => s + Math.abs(v[k]! - zero[k]!), 0);
      }, until(1.15), 0.002);
      if (changed()) throw new Changed();
      const after = rms(terms(measure(result.values)));
      if (after < before - 0.003) {
        proportions = { ...original, ...result.values };
        report.body = [two(before), two(after)];
      } else {
        assembler.setProportions(original);
        report.body = [two(before), two(before)];
      }
    }
    return { patch, proportions, report };
  } catch (error) {
    // Trials live only in the viewport. Put back what the character really is.
    const now = useCreatorStore.getState().config;
    if (assembler.getInstance() === instance) {
      if (now.appearance.hairDesign) assembler.setHairDesign(now.appearance.hairDesign);
      if (canApply('faceDesign')) assembler.setFaceDesign?.((now.appearance as { faceDesign?: FaceDesign }).faceDesign);
      assembler.setSkinTone(now.appearance.skinTone);
      assembler.setProportions(now.body.proportions);
    }
    if (!(error instanceof Changed)) throw error;
    report.notes.push('Fitting stopped because the character was changed.');
    return { patch: first, proportions: null, report };
  } finally {
    instance.face.suppressed = calm;
    if (useMotion.getState().clip === '') useMotion.setState({ clip: motion.clip, playing: motion.playing });
    report.seconds = Math.round((performance.now() - started) / 100) / 10;
  }
}
class Changed extends Error {}

/** Arms straight out: twice the length from the middle of the chest to the farthest fingertip, over the eye height. */
function armSpan(bones: Partial<Record<string, THREE.Bone>>, eyes: number): number | null {
  const place = (b: THREE.Object3D) => { b.updateWorldMatrix(true, false); const e = b.matrixWorld.elements; return [e[12]!, e[13]!, e[14]!] as const; };
  const gap = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
  const [upper, lower, hand] = [bones.LeftUpperArm, bones.LeftLowerArm, bones.LeftHand], other = bones.RightUpperArm;
  if (!upper || !lower || !hand || !other) return null;
  let tip = 0;
  const wrist = place(hand);
  hand.traverse((b) => { tip = Math.max(tip, gap(wrist, place(b))); });
  return (gap(place(upper), place(other)) + 2 * (gap(place(upper), place(lower)) + gap(place(lower), wrist) + tip * 1.15)) / eyes;
}
