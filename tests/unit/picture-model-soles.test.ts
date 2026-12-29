import { readFileSync } from 'node:fs';
import * as T from 'three';
import { expect, it, vi } from 'vitest';
import { buildPictureModel } from '../../apps/creator/src/pictureModel/build';
import { assemble } from '../../apps/creator/src/pictureModel/toGlb';
import { parseMotionClips } from '../../apps/creator/src/runtime/alexMotion';

vi.mock('../../apps/creator/src/photo/models', () => ({}));

// Original block figures. Only the profile shows the contrasting sole and long toe.
function figure(sole: number[]) {
  const width = 180, height = 320;
  function draw(side: boolean) {
    const data = new Uint8ClampedArray(width * height * 4);
    function box(x: number, y: number, w: number, h: number, color = [80, 90, 120]) {
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++)
        data.set([...color, 255], 4 * (j * width + i));
    }
    box(68, 10, 44, 52, [210, 160, 125]);
    box(82, 62, 16, 15, [210, 160, 125]);
    box(60, 75, 60, 105);
    for (const x of side ? [80] : [65, 95]) {
      box(x, 180, 20, 130);
      box(x - 2, 293, side ? 50 : 24, 17, [120, 70, 40]);
      if (side) box(x - 2, 306, 50, 4, sole);
    }
    return { width, height, data };
  }
  const cutout = draw(false);
  const eye = (x: number) => ({ x0: x - 4, x1: x + 4, upper: [30, 30], lower: [34, 34], iris: { x, y: 32, rx: 2, ry: 2 } });
  return buildPictureModel({
    width, height, cutout, bottom: 309, chin: 62, half: 22, hairHalf: 22,
    frame: { method: 'skin area', x: 90, y: 32, unit: 30, roll: 0, turn: 0, width: 44, confidence: 1, eyes: [{ x: 81, y: 32 }, { x: 99, y: 32 }] },
    neck: { x: 90, y: 68, half: 8 }, eyes: [eye(81), eye(99)], arms: [null, null],
    mouth: { x0: 85, x1: 95, line: [48, 48], dark: [50, 20, 20] },
    layers: [{ kind: 'body', x: 0, y: 0, ...cutout }], notes: [],
  }, { left: draw(true) });
}

for (const color of [[245, 230, 210], [18, 22, 30]]) {
  it(`closes both shoes with the drawn sole ${color} during Walk, Run and Jump`, async () => {
    const model = figure(color);
    const soles = model.pieces.filter(p => p.name.endsWith(' sole'));
    expect(soles).toHaveLength(2);
    const bytes = readFileSync('review/alex-v2/creator-dev/Alex-motion.glb');
    const clips = await parseMotionClips(Uint8Array.from(bytes).buffer);
    const made = assemble(model, clips.filter(c => c.name === 'Jump'), () => new T.Texture());
    for (const piece of soles) {
      const texture = model.textures[piece.texture]!;
      expect(Array.from(texture.data.slice(0, 4))).toEqual([...color, 255]);
      const mesh = made.root.getObjectByName(piece.name.replace(' ', '_')) as T.SkinnedMesh;
      const side = piece.name.startsWith('Left') ? 'Left' : 'Right';
      const edges = model.pieces.filter(p => p.name.startsWith(side + ' leg ')).map(p => {
        const wall = made.root.getObjectByName(p.name.replaceAll(' ', '_')) as T.SkinnedMesh;
        const bottom = Array.from({ length: p.positions.length / 3 }, (_, i) => i)
          .filter(i => p.positions[3 * i + 1] === 0);
        return { wall, bottom };
      });
      const rim = piece.positions.length / 3 - 1;
      expect(rim).toBe(edges.reduce((n, e) => n + e.bottom.length - 1, 0));
      expect(piece.indices.length).toBe(3 * rim);
      const mixer = new T.AnimationMixer(made.root);
      for (const name of ['Walk', 'Run', 'Jump']) {
        const clip = made.clips.find(c => c.name === name)!;
        mixer.clipAction(clip).play();
        for (const phase of [0.2, 0.5, 0.8]) {
          mixer.setTime(phase * clip.duration);
          made.root.updateMatrixWorld(true);
          const points = Array.from({ length: piece.positions.length / 3 }, (_, i) => mesh.getVertexPosition(i, new T.Vector3()));
          for (const { wall, bottom } of edges) {
            for (const i of bottom) {
              const vertex = wall.getVertexPosition(i, new T.Vector3());
              expect(points.some(p => p.distanceToSquared(vertex) < 1e-12)).toBe(true);
            }
          }
          const plane = new T.Plane().setFromCoplanarPoints(points[0]!, points[1]!, points[2]!);
          expect(points.every(p => Math.abs(plane.distanceToPoint(p)) < 1e-6)).toBe(true);
        }
        mixer.stopAllAction();
      }
    }
  }, 20000);
}
