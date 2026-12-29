// The physics tests of docs/studio-next/PHYSICS.md for the game level. The comparison with the hero level waits for P1.5.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  controlsToParams, fieldAt, JUMP, moves, sampleSide, scriptEngine, SIDE_VALUES, tissuePresets, wasmEngine, type MoveId, type TissuePresetId, type TissueSolver,
} from '@character-studio/mo-engine';
import { movedSkin, skinVolume, smallestStretch } from '../fixtures/tissue-checks';

const sides = [sampleSide(-1), sampleSide(1)] as const;
const presetIds = Object.keys(tissuePresets) as TissuePresetId[], moveIds = Object.keys(moves) as MoveId[];
const front = (s: TissueSolver, side = 1) => [...s.output.subarray(side * SIDE_VALUES + 6, side * SIDE_VALUES + 9)];
const size = (v: number[]) => Math.hypot(...v);
// Rest geometry is immutable throughout these simulations.
const restVolumes = sides.map(({ skin }) => skinVolume(skin!.positions, skin!.triangles));

const engines = [scriptEngine, await wasmEngine(Uint8Array.from(readFileSync('packages/mo-engine/wasm/mo-engine.wasm')))];

function play(s: TissueSolver, move: MoveId, fps: number, seconds: number, each?: (t: number) => void) {
  for (let i = 0; i <= seconds * fps; i++) { const { position, rotation } = moves[move](i / fps); s.advance(position, rotation, i ? 1 / fps : 0); each?.(i / fps); }
}

describe.each(engines)('game-level tissue, $kind', ({ createTissueSolver }) => {
  const solver = (preset: TissuePresetId = 'natural') => createTissueSolver([sides[0], sides[1]], controlsToParams(tissuePresets[preset].controls));
  it('stays still on a still character for 60 seconds', () => {
    const s = solver('stylised'); let most = 0;
    play(s, 'still', 60, 60, () => { most = Math.max(most, size(front(s)), size(front(s, 0))); });
    expect(most * 1000).toBeLessThan(0.1);
  });

  it.each(moveIds.filter((id) => id !== 'still'))('moves the same at 30, 60 and 120 frames a second: %s', (move) => {
    const peaks = [30, 60, 120].map((fps) => { const s = solver(); let peak = 0; play(s, move, fps, 3, () => { peak = Math.max(peak, size(front(s))); }); return peak; });
    expect(peaks[2]! * 1000).toBeGreaterThan(1);
    for (const peak of peaks) expect(Math.abs(peak / peaks[2]! - 1)).toBeLessThan(0.05);
  });

  it('does not depend on uneven frames', () => {
    const even = solver(), uneven = solver(), gaps = [0.008, 0.021, 0.013, 0.034]; let most = 0;
    play(even, 'jump', 120, 2);
    for (let t = 0, i = 0, step = 0; ; i++) {
      const { position, rotation } = moves.jump(t);
      uneven.advance(position, rotation, step); most = Math.max(most, size(front(uneven)));
      if (t >= 2) break;
      step = Math.min(gaps[i % 4]!, 2 - t); t = 2 - t <= gaps[i % 4]! ? 2 : t + step;
    }
    expect(size(front(uneven).map((v, a) => v - front(even)[a]!)) * 1000).toBeLessThan(0.3);
    expect(most).toBeGreaterThan(0.005);
  });

  it.each(presetIds)('keeps the volume within 1% in every move: %s', (preset) => {
    for (const move of moveIds) {
      const s = solver(preset); let worst = 0;
      play(s, move, 60, 3, () => { for (const side of [0, 1]) {
        const { shape, skin } = sides[side]!, before = restVolumes[side]!, after = skinVolume(movedSkin(sides[side]!, s.output, side), skin!.triangles);
        worst = Math.max(worst, Math.abs(after - before) / shape.volume);
      } });
      expect(worst, move).toBeLessThan(0.01);
    }
  });

  it('settles a natural jump in two or three visible swings', () => {
    const s = solver(), trace: number[] = []; play(s, 'jump', 120, 4, () => trace.push(front(s)[1]!));
    const peak = Math.max(...trace.map(Math.abs)), start = Math.round(JUMP.landing * 120); let swings = 0, last = 0;
    // A swing is a peak past a twentieth of the largest movement, on the other side from the one before.
    for (let i = start; i < trace.length - 1; i++) if ((trace[i]! - trace[i - 1]!) * (trace[i + 1]! - trace[i]!) < 0 && Math.abs(trace[i]!) > peak / 20 && Math.sign(trace[i]!) !== last) { swings++; last = Math.sign(trace[i]!); }
    expect(peak * 1000).toBeGreaterThan(5);
    // Two peaks, one each way, make a swing.
    expect(swings / 2).toBeGreaterThanOrEqual(1.5);
    expect(swings / 2).toBeLessThanOrEqual(3);
    expect(Math.abs(trace[trace.length - 1]!) * 1000).toBeLessThan(0.5);
  });

  it('survives 10,000 random poses, and no fold is left', () => {
    let seed = 7; const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32) * 2 - 1;
    const s = solver('stylised'); let steps = 0;
    for (let i = 0; i < 10_000; i++) {
      const axis = [random(), random(), random()], n = size(axis) || 1, angle = 0.7 * random();
      steps += s.advance([0.25 * random(), 1.2 + 0.25 * random(), 0.25 * random()], [...axis.map((v) => (v / n) * Math.sin(angle / 2)), Math.cos(angle / 2)], 1 / 60);
      if (!s.output.every(Number.isFinite)) throw new Error(`bad number at pose ${i}`);
    }
    // Most of those jumps must have been simulated, not skipped as a teleport.
    expect(steps).toBeGreaterThan(80_000);
    play(s, 'still', 60, 12);
    for (const side of [0, 1]) expect(smallestStretch(sides[side]!, s.output, side)).toBeGreaterThan(0.9);
    expect(size(front(s)) * 1000).toBeLessThan(0.5);
  }, 30_000);

  it.each(presetIds)('never folds in the test moves: %s', (preset) => {
    for (const move of moveIds) {
      const s = solver(preset); let least = Infinity, frame = 0;
      play(s, move, 60, 2, () => { if (frame++ % 6 === 0) least = Math.min(least, smallestStretch(sides[1], s.output, 1, 9)); });
      expect(least, move).toBeGreaterThan(0.1);
    }
  });

  it('starts clean after a teleport, a pause, a sudden turn or a bad pose', () => {
    const moving = () => { const s = solver(); play(s, 'run', 60, 1); expect(size(front(s)) * 1000).toBeGreaterThan(0.5); return s; };
    const { position, rotation } = moves.run(1);
    const cases: [string, number[], number[], number][] = [
      ['teleport', [position[0] + 5, position[1], position[2]], rotation, 1 / 60], ['pause', position, rotation, 4],
      ['turn', position, [0, 1, 0, 0], 1 / 60], ['bad number', [Number.NaN, 0, 0], rotation, 1 / 60],
    ];
    for (const [label, to, turned, seconds] of cases) {
      const s = moving();
      expect(s.advance(to, turned, seconds), label).toBe(0);
      expect(size(front(s)), label).toBe(0);
      if (label === 'bad number') continue;
      // From here it is the same as a character that was always there: nothing of the old motion is left.
      const fresh = solver(); fresh.advance(to, turned, 0);
      // Leaning, it then sinks to its new rest, never more than a millimeter in one frame.
      for (let i = 0, last = front(s); i < 60; i++) {
        s.advance(to, turned, 1 / 60); fresh.advance(to, turned, 1 / 60);
        expect([...s.output], label).toEqual([...fresh.output]);
        expect(size(front(s).map((v, a) => v - last[a]!)) * 1000, label).toBeLessThan(1); last = front(s);
      }
    }
  });

  it('fades to nothing at the edge of the region, with no crease', () => {
    const s = solver('stylised'); play(s, 'run', 60, 1);
    const { shape } = sides[1], out = new Float64Array(6), length = (d: number) => { fieldAt(shape, s.output, SIDE_VALUES, shape.centre[0], shape.centre[1] + shape.radius[1] * d, shape.centre[2] + 0.01, out); return Math.hypot(out[0]!, out[1]!, out[2]!); };
    expect(length(0)).toBeGreaterThan(0.001);
    expect(length(1)).toBe(0);
    // Two millimetres inside the edge the skin has moved less than a hundredth of a millimetre, so its slope is flat.
    expect(length(1 - 0.002 / shape.radius[1]) * 1000).toBeLessThan(0.05);
  });

  it('moves less when firmer or held by clothing, and not at all at amount 0', () => {
    const peak = (id: TissuePresetId) => { const s = solver(id); let most = 0; play(s, 'walk', 60, 3, () => { most = Math.max(most, size(front(s))); }); return most; };
    expect(peak('supported')).toBeLessThan(peak('athletic'));
    expect(peak('athletic')).toBeLessThan(peak('natural'));
    expect(peak('natural')).toBeLessThan(peak('stylised'));
    const none = createTissueSolver([sides[0], sides[1]], controlsToParams({ ...tissuePresets.natural.controls, amount: 0 }));
    play(none, 'jump', 60, 1); expect(size(front(none))).toBe(0);
  });
});
