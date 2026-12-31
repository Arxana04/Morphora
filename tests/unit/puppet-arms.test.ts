import { describe, expect, it } from 'vitest';
import { armShares } from '../../apps/creator/src/puppet/picture/rigPicture';
import type { ArmShape } from '../../apps/creator/src/puppet/picture/split';

/** An arm held out to the right and down. Its lower edge starts at the armpit and runs along it. */
const slope = 0.7, arm: ArmShape = { shoulder: { x: 100, y: 100 }, elbow: { x: 160, y: 142 }, wrist: { x: 215, y: 180 }, end: { x: 240, y: 198 }, pit: { x: 95, y: 112 }, width: 22, inner: Array.from({ length: 33 }, (_, k) => 95 + ((k / 32) * (198 - 112)) / slope) };
const share = (x: number, y: number) => { const s = armShares(Float32Array.of(x, y), [null, arm]); return [s[2]!, s[3]!]; };

describe('arms of a 2D puppet', () => {
  it('take the rim just under a slanted arm along', () => {
    for (const t of [0.4, 0.6, 0.8]) { const y = 112 + t * 86, edge = 95 + (t * 86) / slope; expect(share(edge - 6, y)[0]).toBeGreaterThan(200); }
    expect(share(205, 178)[1]).toBeGreaterThan(200);
  });
  it('leave the body where it is', () => { for (const [x, y] of [[80, 120], [92, 150], [95, 190], [100, 240]] as const) expect(share(x, y)).toEqual([0, 0]); });
});
