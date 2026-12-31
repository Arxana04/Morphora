import { it, expect } from 'vitest';
import {
  AttackCycle,
  drawTime,
  createAttack,
} from '../../apps/creator/src/aniguard/attack';
import { Group, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { readFileSync } from 'node:fs';

it('counts every buffered tap and restarts the ten second guard', () => {
  const c = new AttackCycle();
  c.tap();
  c.advance(0.31);
  c.tap();
  c.advance(2);
  expect(c.hits).toBe(2);
  expect(c.phase).toBe('Guard');
  c.advance(7.9);
  c.tap();
  c.advance(0.31);
  expect(c.hits).toBe(3);
  c.advance(9.68);
  expect(c.phase).toBe('Guard');
  c.advance(0.02);
  expect(c.phase).toBe('Sheathing');
  c.advance(drawTime);
  expect(c.phase).toBe('Ready');
});

it('can draw again midway through sheathing without dropping a strike', () => {
  const c = new AttackCycle();
  c.tap();
  c.advance(10.35);
  expect(c.phase).toBe('Sheathing');
  c.tap();
  c.advance(1.5);
  expect(c.hits).toBe(2);
  expect(c.phase).toBe('Guard');
  c.advance(11);
  expect(c.phase).toBe('Ready');
});

it('binds the kunai to Alex, reaches the opponent and restores the rig', async () => {
  const data = readFileSync('review/alex-v2/creator-dev/Alex-motion.glb');
  const loader = new GLTFLoader();
  loader.register((parser) => ({
    name: 'PoseOnly',
    beforeRoot() {
      parser.json.materials = parser.json.materials.map(() => ({}));
      return Promise.resolve();
    },
  }));
  const { scene } = await loader.parseAsync(Uint8Array.from(data).buffer, '');
  const parent = new Group();
  parent.add(scene);
  const at = (name: string) =>
    parent.getObjectByName(name)!.getWorldPosition(new Vector3());
  const start = at('LeftHand');
  const attack = createAttack(scene);
  const socket = at('Kunai');
  expect(socket.distanceTo(at('LeftUpperLeg'))).toBeLessThan(0.24);
  attack.cycle.tap();
  for (const dt of [0.18, 0.08, 0.23, drawTime - 0.49, 0.15, 0.13]) {
    attack.update(dt);
    if (attack.cycle.phase === 'Drawing' && attack.cycle.time === 0.26)
      expect(at('Kunai').distanceTo(socket)).toBeLessThan(0.025);
  }
  const blade = parent.getObjectByName('Kunai')!;
  const tip = blade.localToWorld(new Vector3(0, -0.235, 0));
  const mark = parent.getObjectByName('Strike pad')!;
  // Compare against the striking surface, not the centre of the pad.
  const face = mark.localToWorld(new Vector3(0, -0.011, 0));
  expect(tip.distanceTo(face)).toBeLessThan(0.001);
  const feet = ['LeftFoot', 'RightFoot'].map(at);
  attack.update(0.6);
  expect(attack.cycle.phase).toBe('Guard');
  const point = blade.localToWorld(new Vector3(0, -0.235, 0));
  expect(point.y).toBeLessThan(at('Kunai').y - 0.15);
  expect(point.z).toBeGreaterThan(at('Kunai').z + 0.08);
  expect(at('Kunai').distanceTo(at('RightHand'))).toBeLessThan(0.1);
  expect(at('Kunai').y).toBeGreaterThan(at('Chest').y);
  expect(at('LeftHand').y).toBeLessThan(at('RightHand').y - 0.1);
  expect(at('RightFoot').z - at('LeftFoot').z).toBeGreaterThan(0.25);
  expect(at('LeftFoot').x - at('RightFoot').x).toBeGreaterThan(0.5);
  expect(at('RightFoot').distanceTo(feet[1]!)).toBeLessThan(0.001);
  expect(at('LeftFoot').distanceTo(feet[0]!)).toBeLessThan(0.001);
  attack.update(11);
  expect(at('Kunai').distanceTo(socket)).toBeLessThan(0.0001);
  attack.dispose();
  expect(parent.children).toHaveLength(1);
  expect(at('LeftHand').distanceTo(start)).toBeLessThan(0.0001);
});

it('keeps the grip fixed in palm space and fingers intact throughout extension', async () => {
  const { SkinnedMesh } = await import('three');
  const { fitAlexArms } =
    await import('../../packages/character-assembler/src/alexArms');
  const loader = new GLTFLoader();
  loader.register((parser) => ({
    name: 'SkinOnly',
    beforeRoot() {
      parser.json.materials = parser.json.materials.map(() => ({}));
      return Promise.resolve();
    },
  }));
  const data = readFileSync('review/alex-v2/creator-dev/male_base_v2.glb');
  const { scene } = await loader.parseAsync(Uint8Array.from(data).buffer, '');
  const parent = new Group();
  parent.add(scene);
  fitAlexArms(scene);
  const mesh = scene.getObjectByName('AlexBody');
  if (!(mesh instanceof SkinnedMesh)) throw Error('Missing Alex skin');
  scene.updateMatrixWorld(true);
  const { bindPoseCorrectives, applyPoseCorrectives } =
    await import('../../packages/character-assembler/src/upperFit');
  bindPoseCorrectives(scene);
  const { skinIndex, skinWeight } = mesh.geometry.attributes;
  // Track the opposite skin points at each elbow pivot, independently
  // of the silhouette seen by the current camera.
  const elbows = ['Left', 'Right'].map(side => {
    const elbow = scene.getObjectByName(side + 'LowerArm')!;
    const ring: { id:number; depth:number }[] = [];
    const position = (id:number) => mesh.getVertexPosition(id,new Vector3()).applyMatrix4(mesh.matrixWorld);
    for (let id=0; id<skinIndex!.count; id++) {
      const p=elbow.worldToLocal(position(id));
      if (Math.abs(p.y)<0.005 && p.length()<0.055) ring.push({id, depth:p.z});
    }
    expect(ring.length).toBeGreaterThanOrEqual(8);
    ring.sort((a,b)=>a.depth-b.depth);
    const measure=()=>position(ring[0]!.id).distanceTo(position(ring[ring.length-1]!.id));
    return {measure,neutral:measure()};
  });
  const indices = mesh.geometry.index!;
  const points = new Map<number, Vector3>();
  for (let i = 0; i < skinIndex!.count; i++) {
    for (let j = 0; j < 4; j++) {
      const bone = mesh.skeleton.bones[skinIndex!.getComponent(i, j)]!;
      if (
        skinWeight!.getComponent(i, j) > 0 &&
        /^(LeftHand|RightHand|[LR](Thumb|Index|Middle|Ring|Little))/.test(
          bone.name,
        )
      ) {
        points.set(i, mesh.getVertexPosition(i, new Vector3()));
        break;
      }
    }
  }
  const edges: [number, number, number][] = [];
  for (let i = 0; i < indices.count; i++) {
    const a = indices.getX(i),
      b = indices.getX(i % 3 === 2 ? i - 2 : i + 1);
    if (!points.has(a) || !points.has(b)) continue;
    const length = points.get(a)!.distanceTo(points.get(b)!);
    if (length > 1e-6) edges.push([a, b, length]);
  }
  expect(edges.length).toBeGreaterThan(500);
  const attack = createAttack(scene);
  const wrist = scene.getObjectByName('RightHand')!;
  const knife = parent.getObjectByName('Kunai')!;
  attack.cycle.tap();
  let low = 1,
    high = 1;
  for (let i = 0; i <= 90; i++) {
    attack.update(i === 0 ? 0 : 1 / 60);
    parent.updateMatrixWorld(true);
    applyPoseCorrectives(mesh);
    for (const {measure,neutral} of elbows) {
      const depth=measure()/neutral;
      expect(depth).toBeGreaterThan(0.8);
      expect(depth).toBeLessThan(1.2);
    }
    for (const [id, point] of points) mesh.getVertexPosition(id, point);
    for (const [a, b, length] of edges) {
      const strain = points.get(a)!.distanceTo(points.get(b)!) / length;
      low = Math.min(low, strain);
      high = Math.max(high, strain);
    }
    if (i >= 40) {
      const centre = wrist.worldToLocal(knife.getWorldPosition(new Vector3()));
      const tip = wrist.worldToLocal(
        knife.localToWorld(new Vector3(0, -0.235, 0)),
      );
      expect(centre.distanceTo(new Vector3(0.032, -0.07, 0))).toBeLessThan(
        0.001,
      );
      expect(
        tip
          .sub(centre)
          .normalize()
          .dot(new Vector3(0, 0, -1)),
      ).toBeGreaterThan(0.999);
    }
  }
  expect(low).toBeGreaterThan(0.35);
  expect(high).toBeLessThan(1.75);
  attack.dispose();
});
