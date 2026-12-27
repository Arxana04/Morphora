import { expect, it } from 'vitest';
import { keepWholePixels } from '../../apps/creator/src/runtime/wholePixels';

it('draws on exactly the pixels of the canvas at any size and pixel ratio', () => {
  let ratio = 1, size = [800, 720.6], drawn: number[] = [];
  const gl = {
    domElement: { width: 800, height: 720 },
    getPixelRatio: () => ratio,
    // As three.js r188 does it: the canvas rounds down, the picture to the nearest pixel.
    setSize(width: number, height: number) {
      size = [width, height];
      gl.domElement.width = Math.floor(width * ratio); gl.domElement.height = Math.floor(height * ratio);
      gl.setViewport(0, 0, width, height);
    },
    setViewport(...at: unknown[]) { drawn = (at as number[]).map((v) => Math.round(v * ratio)); },
  };
  const same = () => expect(drawn).toEqual([0, 0, gl.domElement.width, gl.domElement.height]);
  gl.setSize(800, 720.6);
  expect(drawn[3]).toBe(721);
  keepWholePixels(gl as unknown as Parameters<typeof keepWholePixels>[0]);
  same();
  for (const next of [1, 1.25, 1.6, 2, 3]) for (const [w, h] of [[800, 720.6], [735.7, 721.4], [333.333, 599.99]] as const) {
    ratio = next; gl.setSize(w, h); same();
    expect(size).toEqual([w, h]);
  }
});
