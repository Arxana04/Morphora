import * as T from 'three';
import { describe, expect, it } from 'vitest';
import { mouthLine, type DrawnFace } from '../../apps/creator/src/photo/align/drawn';
import { hairInk, tintHairInk } from '../../apps/creator/src/runtime/hairInk';

const COLUMNS = 84, ROWS = 76, CELL = 0.0125;
/** `bend` moves the middle of the line down, in cells. */
function face(half: number, bend: number): DrawnFace {
  const cells = new Float32Array(COLUMNS * ROWS * 3), known = new Uint8Array(COLUMNS * ROWS).fill(1);
  const dot = (x: number, y: number, ink: number) => { cells[3 * (Math.round((y + 0.34) / CELL - 0.5) * COLUMNS + 42 + x)] = ink; };
  for (let x = -half; x <= half; x++) dot(x, 0.45 + bend * CELL * (1 - (x / half) ** 2), 0.4);
  // Nostrils above and the darker, shorter shadow of the lower lip.
  for (const x of [-6, -5, 5, 6]) dot(x, 0.3, 0.9);
  for (let x = -5; x <= 5; x++) dot(x, 0.52, 0.45);
  return { cells, known };
}

describe('the drawn mouth', () => {
  it('measures the line between the lips, not nostrils or the lip shadow', () => {
    const line = mouthLine(face(12, 0))!;
    expect(line.width).toBeCloseTo(25 * CELL, 2);
    expect(line.bend).toBeCloseTo(0, 2);
  });
  it('tells a frown from a smile', () => {
    expect(mouthLine(face(12, -3))!.bend).toBeLessThan(-0.012);
    expect(mouthLine(face(12, 3))!.bend).toBeGreaterThan(0.012);
  });
  it('reports nothing without a line', () => {
    expect(mouthLine({ cells: new Float32Array(COLUMNS * ROWS * 3), known: new Uint8Array(COLUMNS * ROWS).fill(1) })).toBeNull();
  });
});

describe('the ink on designed hair', () => {
  it('takes the shadow color of pale hair and leaves dark hair alone', () => {
    const ink = hairInk({ baseColor: '#FDFCFF', tipColor: '#B4A6D3' })!, hsl = ink.getHSL({ h: 0, s: 0, l: 0 });
    expect(hsl.l).toBeGreaterThan(0.35);
    expect(hsl.h).toBeCloseTo(new T.Color('#B4A6D3').getHSL({ h: 0, s: 0, l: 0 }).h, 2);
    expect(hairInk({ baseColor: '#2A2030', tipColor: '#B4A6D3' })).toBeNull();
  });
  it('changes only the outline of the hair, and restores it', () => {
    const shell = (name: string) => {
      const mesh = new T.Mesh(new T.BufferGeometry(), new T.ShaderMaterial({ uniforms: { ink: { value: new T.Color('#101010') } } }));
      mesh.name = name;
      return mesh;
    };
    const root = new T.Group(), hair = shell('DesignedHair'), body = shell('AlexBody'), ink = (m: typeof hair) => (m.material.uniforms.ink!.value as T.Color).getHexString();
    root.add(hair, body);
    tintHairInk(root, { baseColor: '#FDFCFF', tipColor: '#B4A6D3' });
    expect(ink(hair)).not.toBe('101010');
    expect(ink(body)).toBe('101010');
    tintHairInk(root, { baseColor: '#2A2030', tipColor: '#2A2030' });
    expect(ink(hair)).toBe('101010');
  });
});
