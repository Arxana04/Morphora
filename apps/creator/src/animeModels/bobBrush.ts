import * as T from 'three';
import type { ThreeEvent } from '@react-three/fiber';
import { useCreatorStore } from '../store/useCreatorStore';
import { layeredBob, sections } from './sakuraBob';

export const brush = { tool: 'Off', section: 'Front', mirror: true, radius: 24 };

// Resolve the hit on the live skin, then edit the corresponding bind vertices.
// Offsets stay independent of physics and head fitting.
export function sculptBob(e: ThreeEvent<PointerEvent>) {
  const mesh = e.object;
  if (brush.tool === 'Off' || !(mesh instanceof T.SkinnedMesh) || !mesh.userData.bob || !e.face || e.button !== 0)
    return;
  const state = useCreatorStore.getState(),
    hair = state.config.slots.hair;
  if (!hair || state.config.body.assetId !== 'cast_female_sakura_body') return;
  const idx = e.face.a,
    group = mesh.geometry.getAttribute('_section');
  if (!group || sections[group.getX(idx)] !== brush.section) return;
  e.stopPropagation();
  const start = new T.Vector2(e.clientX, e.clientY);
  const { section, radius, tool, mirror } = brush;
  const camera = e.camera.quaternion.clone();
  const bone = mesh.skeleton.getBoneByName('Head');
  const rotation = bone ? bone.getWorldQuaternion(new T.Quaternion()).invert() : new T.Quaternion();
  if (bone)
    rotation.premultiply(
      new T.Quaternion().setFromRotationMatrix(
        mesh.skeleton.boneInverses[mesh.skeleton.bones.indexOf(bone)]!.clone().invert(),
      ),
    );
  window.addEventListener(
    'pointerup',
    (event) => {
      if (useCreatorStore.getState().config !== state.config) return;
      const data = { ...hair.bob };
      const g = layeredBob(data, mesh.userData.bob.band);
      const p = g.getAttribute('position'),
        n = g.getAttribute('normal'),
        ids = g.index!;
      const point = (i: number) => new T.Vector3().fromBufferAttribute(p, i);
      const origin = point(idx),
        other = origin.clone();
      other.x *= -1;
      const drag = new T.Vector3(event.clientX - start.x, start.y - event.clientY, 0)
        .applyQuaternion(camera)
        .applyQuaternion(rotation)
        .multiplyScalar(0.00025)
        .clampLength(0, 0.015);
      for (let i = 0; i < p.count; i++) {
        if (sections[group.getX(i)] !== section) continue;
        const v = point(i),
          flip = mirror && v.distanceToSquared(other) < v.distanceToSquared(origin);
        const weight = 1 - T.MathUtils.smoothstep(v.distanceTo(flip ? other : origin), 0, radius * 0.001);
        if (!weight) continue;
        const delta = new T.Vector3().fromBufferAttribute(n, i).multiplyScalar(tool === 'Push' ? -0.003 : 0.003);
        if (tool === 'Grab') {
          delta.copy(drag);
          if (flip) delta.x *= -1;
        }
        if (tool === 'Smooth') {
          let count = 0;
          delta.setScalar(0);
          for (let j = 0; j < ids.count; j++)
            if (ids.getX(j) === i) {
              delta.add(point(ids.getX(j - (j % 3) + ((j + 1) % 3))));
              count++;
            }
          delta.divideScalar(Math.max(count, 1)).sub(v).multiplyScalar(0.36);
        }
        delta.toArray().forEach((d, k) => {
          const key = section + ' ' + i + ' ' + k;
          data[key] = T.MathUtils.clamp(Number(data[key] ?? 0) + (weight * d) / 0.025, -1, 1);
        });
      }
      g.dispose();
      state.setBob(data);
    },
    { once: true },
  );
}
