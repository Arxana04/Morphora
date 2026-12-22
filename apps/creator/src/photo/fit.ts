// Refines the first guess by looking: render the character, measure it like the
// picture, change a setting and keep it only if the difference got smaller.
import * as THREE from 'three';
import { hairControls, type CharacterConfig, type HairControl } from '@character-studio/shared-types';
import type { CharacterAssembler } from '@character-studio/character-assembler';
import { getCreatorAssembler } from '../runtime/runtimeBridge';
import { useMotion } from '../runtime/alexMotion';
import { useCreatorStore, type BodyShape } from '../store/useCreatorStore';
import { fitBody, TRUSTED } from './align/body';
import { bodyKnobs } from './align/knobs';
import { PosedFigure, type Stance } from './align/figure';
import { project, type Lens } from './align/lens';
import { estimateView, fitFace, readPortrait, type Portrait } from './align/portrait';
import { readDrawing, type Drawing } from './align/outline';
import type { PhotoAnalysis, PhotoRegions } from './analyze';
import type { OutfitDesign } from './outfit';
import { distance, hexToLab, labToHex, toLab, type Lab, type Pixels } from './color';
import { canApply, type FaceDesign, type PhotoPatch } from './character';
import { hairError, hairGrid, overlap, type HairGrid } from './compare';
import { measureHair, measureHairColors, type HairShape } from './measure';
import type { PhotoModels } from './models';
import { frameFromLandmarks, fromHead, skinColor, type FaceFrame, type Point } from './regions';
import { descend } from './search';
import { CharacterStage, isHair, type Shot } from './stage';

export interface FitGoal {
  frontal: boolean;
  /** The hair outline again after moving and scaling the head frame. Needed when the head is turned. */
  moved: (u: number, v: number, scale: number) => HairGrid;
  grid: HairGrid;
  shape: HairShape;
  hasHair: boolean;
  hair: Lab;
  skin: Lab;
  /** The face as landmarks, jaw line and brows. Null for photographs of people. */
  portrait: Portrait | null;
  /** The whole figure as an outline. */
  drawing: Drawing | null;
  /** Face landmarks of the picture, for its viewing angle. */
  landmarks: Point[];
  /** Why some parts are left at the first guess. */
  skipped: string[];
}

export function fitGoal(analysis: PhotoAnalysis, head: PhotoRegions, figure: PhotoRegions | null, near: { pixels: Pixels; face: Point[] }): FitGoal {
  const skipped: string[] = [];
  const frontal = analysis.face.turned <= 0.3;
  const drawn = analysis.look.value === 'anime', visible = analysis.face.turned <= 0.75;
  if (!visible) skipped.push('The face is turned too far, so its shape was not fitted. Use a front view for that.');
  // Real proportions on a drawn head would turn into a caricature. The first guess compares with typical faces instead.
  else if (!drawn) skipped.push('The face in a photograph is only translated to the drawn style, not fitted point by point.');
  const portrait = visible && drawn && near.face.length > 400 ? readPortrait(near.pixels, near.face) : null;
  const drawing = figure && readDrawing(figure.foreground.mask, figure.hair.mask, figure.width, figure.height, figure.face);
  const { mask } = head.hair, f = head.face;
  return {
    frontal: frontal && Math.abs(f.roll) < 0.25,
    moved: (u, v, scale) => hairGrid(mask, head.width, head.height, { ...f, ...fromHead(f, u, v), unit: f.unit * scale }),
    grid: hairGrid(head.hair.mask, head.width, head.height, head.face), shape: analysis.hair.shape.value,
    hasHair: analysis.hair.found, hair: hexToLab(analysis.hair.base.value), skin: hexToLab(analysis.skin.value), portrait, landmarks: near.face, drawing, skipped,
  };
}

export interface FitReport {
  /** Each pair is before and after. Null where nothing could be compared. */
  hairOverlap: [number, number] | null;
  hairColor: [number, number] | null;
  skinColor: [number, number] | null;
  /** Average distance of landmarks, jaw line and brows from the picture, in millimetres on the character. */
  face: [number, number] | null;
  /** Viewing angle of the head in the picture, in degrees. */
  view: { yaw: number; pitch: number };
  body: {
    /** Outline overlap below the chin: as the character stands, posed like the picture, after fitting. */
    overlap: [number, number, number];
    /** Distance between the outlines in thousandths of the eye height, posed and after fitting. */
    gap: [number, number];
    stance: Stance;
    lens: Lens;
    changed: boolean;
  } | null;
  seconds: number;
  renders: number;
  notes: string[];
}

const pause = () => new Promise<void>((resolve) => {
  const timer = setTimeout(resolve, 60);
  requestAnimationFrame(() => { clearTimeout(timer); resolve(); });
});
/** Lets the page draw, but not after every measurement. */
const breathe = () => {
  let last = performance.now();
  return async () => {
    if (performance.now() - last < 120) return;
    await pause();
    last = performance.now();
  };
};
const two = (v: number) => Math.round(v * 1000) / 1000;

export async function fitCharacter(goal: FitGoal, first: PhotoPatch, models: PhotoModels, { seconds = 20, progress }: { seconds?: number; progress?: (text: string) => void } = {}): Promise<{ patch: PhotoPatch; shape: BodyShape | null; report: FitReport }> {
  const assembler = await getCreatorAssembler() as CharacterAssembler & { setFaceDesign?: (design?: FaceDesign) => void; setOutfitDesign?: (design: OutfitDesign) => void };
  const instance = assembler.getInstance();
  if (!instance) throw new Error('Load a character first.');
  const report: FitReport = { hairOverlap: null, hairColor: null, skinColor: null, face: null, view: { yaw: 0, pitch: 0 }, body: null, seconds: 0, renders: 0, notes: [...goal.skipped] };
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
    let near = null as unknown as Shot;
    const findFace = () => {
      instance.hair.reset();
      report.renders++;
      near = stage.look(stage.face);
      return models.face.detect(near.canvas).faceLandmarks[0]?.map((p) => ({ x: p.x * size, y: p.y * size, z: p.z * size })) ?? null;
    };
    const look = () => {
      const points = findFace();
      if (!points) return null;
      report.renders += 2;
      const close = frameFromLandmarks(points), nearLab = toLab(near.pixels);
      const skin = skinColor(nearLab, size, size, close, points).color;
      // The same face in the window that shows all the hair.
      const zoom = stage.face.half / stage.head.half;
      const own: FaceFrame = { ...close, unit: close.unit * zoom, x: size / 2 + (close.x - size / 2) * zoom, y: size / 2 + (close.y - size / 2) * zoom + ((stage.head.y - stage.face.y) * Math.cos(THREE.MathUtils.degToRad(stage.turn.pitch)) * size) / (2 * stage.head.half) };
      return { lab: toLab(stage.look(stage.head).pixels), frame: own, mask: hairMask(), skin, points, near: near.pixels };
    };

    const start = look();
    if (!start) {
      report.notes.push('The face of the character could not be measured, so the first guess was kept.');
      return { patch, shape: null, report };
    }
    frame = start.frame;

    // In the head's own space, so they stay valid when proportions change.
    const at = (v: number) => stage.head.y + stage.head.half * (1 - (2 * v) / size);
    const eyes = new THREE.Vector3(stage.head.x, at(frame.y), stage.head.z + 0.08), chin = eyes.clone().setY(at(frame.y + frame.unit));
    for (const p of [eyes, chin]) instance.boneMap.Head!.worldToLocal(p);

    if (goal.landmarks.length > 400) {
      // Look at the character from where the picture was drawn, with its face held fixed.
      const wait = breathe();
      const view = await estimateView(goal.landmarks, async (yaw, pitch) => {
        await wait();
        stage.turn = { yaw, pitch };
        return findFace();
      });
      stage.turn = { yaw: 0, pitch: 0 };
      // A few degrees are drawing style.
      if (Math.hypot(view.yaw, view.pitch) > 6 && view.after < 0.9 * view.before) {
        stage.turn = { yaw: view.yaw, pitch: view.pitch };
        const seen = look();
        if (seen) {
          frame = seen.frame;
          report.view = stage.turn;
        } else stage.turn = { yaw: 0, pitch: 0 };
      }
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

    if (goal.portrait && canApply('faceDesign') && assembler.setFaceDesign) {
      progress?.('Fitting the face');
      const guess = patch.faceDesign as FaceDesign & Record<string, unknown>, wait = breathe();
      const knobs = Object.entries(guess).flatMap(([key, start]) => (typeof start === 'number' && key !== 'version' ? [{ key, start }] : []));
      const fit = await fitFace(goal.portrait, knobs, async (values) => {
        assembler.setFaceDesign!({ ...guess, ...values });
        await wait();
        const seen = look();
        return seen && { portrait: readPortrait(seen.near, seen.points), scale: (2000 * stage.face.half) / size };
      }, until(0.8).stop);
      if (changed()) throw new Changed();
      if (fit) {
        patch.faceDesign = { ...guess, ...fit.values };
        report.face = [two(fit.before), two(fit.after)];
      }
      assembler.setFaceDesign(patch.faceDesign);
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

    let shape: BodyShape | null = null;
    if (goal.drawing && !until(1).stop()) {
      progress?.('Fitting body proportions');
      let posed = new PosedFigure(instance, isHair, eyes, chin);
      try {
        const worn = (config.appearance as { outfitDesign?: OutfitDesign }).outfitDesign ?? null;
        const { knobs, apply, shapeOf, outfitOf } = bodyKnobs(assembler, config, instance.capabilities.supportedMorphs, worn);
        const pivot = config.body.height / 2;
        const fit = await fitBody(goal.drawing, {
          knobs, rest: posed.stance(),
          build(values, stance, lens) {
            report.renders++;
            posed.pose(null);
            if (apply(values)) posed = new PosedFigure(instance, isHair, eyes, chin);
            posed.pose(stance);
            return posed.view(lens.inverse || lens.pitch || lens.yaw ? project(lens, pivot) : undefined);
          },
        }, { stop: until(1.3).stop, pause: breathe() });
        if (changed()) throw new Changed();
        posed.pose(null);
        const { registered, after } = fit.outline;
        report.body = {
          overlap: [two(fit.outline.start.full), two(registered.full), two(after.full)], gap: [two(fit.gap.registered), two(fit.gap.after)],
          stance: fit.stance, lens: fit.lens, changed: fit.accepted,
        };
        if (fit.accepted) {
          apply(fit.values);
          shape = shapeOf(fit.values);
          const outfit = outfitOf(fit.values);
          if (outfit) patch.outfitDesign = outfit;
        } else {
          apply(Object.fromEntries(knobs.map((k) => [k.key, k.start])));
          if (registered.full < TRUSTED) report.notes.push('The pose of the figure could not be matched closely enough, so body proportions were left alone.');
        }
      } finally {
        posed.dispose();
      }
    }
    return { patch, shape, report };
  } catch (error) {
    // Trials live only in the viewport. Put back what the character really is.
    const now = useCreatorStore.getState().config;
    if (assembler.getInstance() === instance) {
      if (now.appearance.hairDesign) assembler.setHairDesign(now.appearance.hairDesign);
      if (canApply('faceDesign')) assembler.setFaceDesign?.((now.appearance as { faceDesign?: FaceDesign }).faceDesign);
      assembler.setSkinTone(now.appearance.skinTone);
      for (const [name, value] of Object.entries(now.body.morphs)) assembler.setMorph(name, value);
      assembler.setProportions(now.body.proportions);
      assembler.setHeight(now.body.height);
      const { outfitDesign } = now.appearance as { outfitDesign?: OutfitDesign };
      if (outfitDesign) assembler.setOutfitDesign?.(outfitDesign);
    }
    if (!(error instanceof Changed)) throw error;
    report.notes.push('Fitting stopped because the character was changed.');
    return { patch: first, shape: null, report };
  } finally {
    instance.face.suppressed = calm;
    if (useMotion.getState().clip === '') useMotion.setState({ clip: motion.clip, playing: motion.playing });
    report.seconds = Math.round((performance.now() - started) / 100) / 10;
  }
}
class Changed extends Error {}

