import { describe, expect, it } from 'vitest';
import { BoxGeometry, Bone, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, Skeleton, SkinnedMesh, SphereGeometry, Uint16BufferAttribute } from 'three';
import type { CharacterInstance } from '@character-studio/character-assembler';
import { OutlineCanvas, type OutlineCamera, type OutlineShape } from '@character-studio/mo-engine';
import { SoftwareStage } from '../../apps/creator/src/outline/softwareStage';

const size = 200, half = 0.5;
const camera: OutlineCamera = { x: 0, y: 0, z: 0, half, distance: half / Math.tan((4 * Math.PI) / 180), yaw: 0, pitch: 0 };
const sphere = (radius: number, x = 0, y = 0, z = 0): OutlineShape => { const g = new SphereGeometry(radius, 96, 64).translate(x, y, z); return { positions: g.getAttribute('position').array, triangles: g.index!.array }; };
const count = (mask: Uint8Array) => mask.reduce((s, v) => s + v, 0);
const middle = (mask: Uint8Array) => { let x = 0, y = 0, n = 0; mask.forEach((v, i) => { if (v) { x += (i % size) + 0.5; y += Math.floor(i / size) + 0.5; n++; } }); return [x / n - size / 2, y / n - size / 2]; };
const draw = (solid: OutlineShape[], front: OutlineShape[] = [], c = camera) => { const canvas = new OutlineCanvas(size); for (const s of solid) canvas.drawSolid(s, c); for (const s of front) canvas.drawFront(s, c); return { all: canvas.read('all'), front: canvas.read('front') }; };

describe('software outline', () => {
  it('draws a ball as a disc of the right size', () => {
    const { all } = draw([sphere(0.2)]), radius = 0.2 * (size / 2 / half) / Math.sqrt(1 - (0.2 / camera.distance) ** 2);
    // Half-covered pixels count as covered, so the disc is a little larger, by about an eighth of a pixel all round.
    expect(count(all)).toBeGreaterThan(Math.PI * radius ** 2);
    expect(count(all)).toBeLessThan(Math.PI * (radius + 0.2) ** 2);
    for (const v of middle(all)) expect(Math.abs(v)).toBeLessThan(0.05);
  });

  it('puts things where the camera sees them', () => {
    const ball = sphere(0.05, 0.2, 0.1, 0.15);
    const at = (c: Partial<OutlineCamera>) => middle(draw([ball], [], { ...camera, ...c }).all);
    const [x, y] = at({});
    expect(x).toBeGreaterThan(35); expect(y).toBeLessThan(-15);
    // From behind and mirrored, left stays left.
    const behind = new OutlineCanvas(size); behind.drawSolid(ball, { ...camera, yaw: Math.PI });
    expect(middle(behind.read('all', true))[0]).toBeGreaterThan(35);
    expect(at({ yaw: Math.PI })[0]).toBeLessThan(-35);
    // A camera that moves to the viewer's left sees near things move right. One that rises sees them move down.
    expect(at({ yaw: 0.3 })[0]).toBeGreaterThan(x!);
    expect(at({ pitch: 0.3 })[1]).toBeGreaterThan(y!);
  });

  it('shows the second part only where it is in front', () => {
    const head = sphere(0.2);
    const ahead = draw([head], [sphere(0.05, 0, 0, 0.3)]), behind = draw([head], [sphere(0.05, 0, 0, -0.3)]), beside = draw([head], [sphere(0.05, 0.35, 0, -0.3)]);
    expect(count(ahead.front)).toBeGreaterThan(250);
    expect(count(behind.front)).toBe(0);
    expect(count(beside.front)).toBeGreaterThan(250);
    expect(count(ahead.all)).toBe(count(behind.all));
    expect(count(beside.all)).toBe(count(behind.all) + count(beside.front));
    // Halfway through the surface, only the outer half shows.
    const cut = draw([head], [sphere(0.05, 0.19, 0, 0)]);
    expect(count(cut.front)).toBeGreaterThan(60); expect(count(cut.front)).toBeLessThan(count(ahead.front));
  });

  it('leaves out shapes behind the camera and outside the picture', () => {
    expect(count(draw([sphere(0.2, 0, 0, camera.distance + 1), sphere(0.1, 3, 0, 0), sphere(0.1, 0, -3, 0)]).all)).toBe(0);
    expect(count(draw([sphere(30, 0, 0, -60)]).all)).toBe(size * size);
  });
});

describe('software stage', () => {
  /** A bar with one bone at each end, a morph that widens it, and a ball of hair on top. */
  function figure() {
    const bar = new BoxGeometry(0.2, 0.8, 0.2, 1, 8, 1), n = bar.getAttribute('position').count, up = Array.from({ length: n }, (_, i) => bar.getAttribute('position').getY(i) > 0.01);
    bar.setAttribute('skinIndex', new Uint16BufferAttribute(up.flatMap((u) => [u ? 1 : 0, 0, 0, 0]), 4));
    bar.setAttribute('skinWeight', new Float32BufferAttribute(up.flatMap(() => [1, 0, 0, 0]), 4));
    bar.morphTargetsRelative = true;
    bar.morphAttributes.position = [new Float32BufferAttribute(up.flatMap((_, i) => [bar.getAttribute('position').getX(i), 0, 0]), 3)];
    const root = new Group(), body = new SkinnedMesh(bar, new MeshBasicMaterial()), low = new Bone(), high = new Bone(), hair = new Mesh(new SphereGeometry(0.12, 32, 24), new MeshBasicMaterial());
    low.add(high); root.add(low, body, hair); hair.name = 'Test_Hair'; hair.position.set(0, 0.4, 0.2);
    root.updateMatrixWorld(true); body.bind(new Skeleton([low, high])); body.updateMorphTargets();
    return { root, body, high, hair, stage: new SoftwareStage({ object3D: root } as unknown as CharacterInstance) };
  }
  const window = { x: 0, y: 0, z: 0, half: 0.6 };

  it('follows morphs, bones, hair and hidden parts', () => {
    const { body, high, hair, stage } = figure(), masks = () => stage.masks(window, { size }), first = masks();
    expect(count(first.hair)).toBeGreaterThan(900);
    body.morphTargetInfluences![0] = 1;
    const wide = masks();
    expect(count(wide.figure)).toBeGreaterThan(count(first.figure) * 1.4);
    body.morphTargetInfluences![0] = 0;
    expect(masks()).toEqual(first);
    high.position.x = 0.2;
    expect(count(masks().figure)).not.toBe(count(first.figure));
    high.position.x = 0;
    expect(masks()).toEqual(first);
    hair.geometry.scale(1.5, 1.5, 1.5);
    expect(count(masks().hair)).toBeGreaterThan(count(first.hair) * 1.8);
    hair.visible = false;
    expect(count(masks().hair)).toBe(0);
    body.visible = false;
    expect(count(masks().figure)).toBe(0);
  });

  it('gives a mask the same as both at once', () => {
    const { stage } = figure(), both = stage.masks(window, { size, behind: true });
    expect(stage.mask(window, 'hair', { size, behind: true })).toEqual(both.hair);
    expect(stage.mask(window, 'figure', { size, behind: true })).toEqual(both.figure);
    // From behind, the bar hides part of the hair in front of it.
    expect(count(both.hair)).toBeLessThan(count(stage.mask(window, 'hair', { size })));
  });
});
