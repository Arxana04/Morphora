import { describe, expect, it } from 'vitest';
import { controlsToParams, moves, sampleSide, scriptEngine, SIDE_VALUES, tissuePresets } from '@character-studio/mo-engine';
import { advanceFrame } from '../../apps/creator/src/runtime/softTissue';

const make = () => scriptEngine.createTissueSolver([sampleSide(-1), sampleSide(1)], controlsToParams(tissuePresets.natural.controls));
const front = (s: ReturnType<typeof make>) => Math.hypot(...s.output.subarray(SIDE_VALUES + 6, SIDE_VALUES + 9)) * 1000;
const at = (t: number) => { const { position, rotation } = moves.run(t); return [...position, ...rotation]; };
/** Largest movement in mm over three seconds of running. */
function run(fps: number) {
  const solver = make(); let last: number[] | null = null, most = 0;
  for (let i = 0; i <= 3 * fps; i++) { last = advanceFrame(solver, last, at(i / fps), i ? 1 / fps : 0); most = Math.max(most, front(solver)); }
  return { solver, last: last!, most };
}

describe('soft tissue on a slow computer', () => {
  it.each([3, 5, 9])('keeps moving at %d frames a second, and no further than at 60', (fps) => {
    const slow = run(fps).most;
    expect(slow).toBeGreaterThan(0.5);
    expect(slow).toBeLessThan(1.1 * run(60).most);
  });
  it('still starts from rest after a pause, a jump to another place or a sudden turn', () => {
    const cases: [string, (p: number[]) => number[], number][] = [
      ['pause', (p) => p, 0.6], ['place', (p) => [p[0]! + 2, ...p.slice(1)], 0.2], ['turn', (p) => [...p.slice(0, 3), 0, 1, 0, 0], 0.2],
    ];
    for (const [label, change, seconds] of cases) {
      const { solver, last } = run(60);
      expect(front(solver), label).toBeGreaterThan(0.1);
      advanceFrame(solver, last, change(last), seconds);
      expect(front(solver), label).toBe(0);
    }
  });
});
