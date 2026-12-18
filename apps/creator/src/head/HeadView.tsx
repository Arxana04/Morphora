import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { create } from 'zustand';
import * as T from 'three';
import {
  headFrame,
  headContract,
  headField,
  headSafety,
  evaluateHead,
  type CharacterInstance,
} from '@character-studio/character-assembler';
import { emptyHead } from '@character-studio/shared-types';
import { useCreatorStore } from '../store/useCreatorStore';
export const defaults = {
  batch: false,
  guides: false,
  safety: 1,
  clay: false,
  hideHair: false,
  compare: false,
  side: false,
  brush: false,
  mirror: true,
  radius: 0.14,
  power: 0.7,
};
export const useHeadView = create(() => ({ ...defaults }));
export function HeadView({ instance }: { instance: CharacterInstance | null }) {
  const { camera, scene, gl } = useThree();
  const { guides, safety, clay, hideHair, compare, brush, mirror, radius, power } = useHeadView();
  const config = useCreatorStore((s) => s.config);
  useEffect(() => {
    if (!instance) return;
    const id = requestAnimationFrame(() =>
      useHeadView.setState({ safety: headSafety.get(instance.object3D) ?? 1 }),
    );
    return () => cancelAnimationFrame(id);
  }, [config, instance]);
  useEffect(() => {
    if (!instance || !clay) return;
    const old = scene.overrideMaterial;
    const mat = new T.MeshStandardMaterial({ color: '#c5b9d2', roughness: 0.86, side: T.DoubleSide });
    scene.overrideMaterial = mat;
    return () => {
      scene.overrideMaterial = old;
      mat.dispose();
    };
  }, [scene, instance, clay]);
  useEffect(() => {
    if (!instance || !hideHair) return;
    const masks = new Map<T.Object3D, number>();
    instance.object3D.parent?.traverse((m) => {
      if (
        m instanceof T.Mesh &&
        /hair|twin/i.test(m.name + ' ' + m.material?.name + ' ' + m.userData.nativeId)
      ) {
        masks.set(m, m.layers.mask);
        m.layers.disableAll();
      }
    });
    return () =>
      masks.forEach((mask, m) => {
        m.layers.mask = mask;
      });
  }, [instance, hideHair]);
  useEffect(() => {
    if (!instance || !compare) return;
    evaluateHead(instance.object3D, { ...config, head: undefined });
    return () => evaluateHead(instance.object3D, config);
  }, [compare, instance, config]);
  useEffect(() => {
    if (!instance || !brush || compare) return;
    const canvas = gl.domElement,
      ray = new T.Raycaster();
    const previous = canvas.style.cursor;
    canvas.style.cursor = 'crosshair';
    let start: { x: number; y: number; point: [number, number, number] } | undefined;
    const frame = headFrame(config.body.assetId);
    function down(e: PointerEvent) {
      if (e.button !== 0) return;
      const rect = canvas.getBoundingClientRect();
      ray.setFromCamera(
        new T.Vector2(
          ((e.clientX - rect.left) * 2) / rect.width - 1,
          1 - ((e.clientY - rect.top) * 2) / rect.height,
        ),
        camera,
      );
      const hit = ray
        .intersectObject(instance!.object3D, true)
        .find(
          (h) =>
            h.object instanceof T.Mesh &&
            (frame.cast ? h.object.name.endsWith('_face') : h.object.material?.name === 'mat_body_skin'),
        );
      if (!hit) return;
      const p = instance!.object3D.worldToLocal(hit.point.clone());
      p.y -= frame.base;
      p.divideScalar(frame.span);
      if (p.y < -0.04 || p.y > 1 || Math.abs(p.x) > 0.66 || Math.abs(p.z) > 0.8) return;
      e.stopImmediatePropagation();
      canvas.setPointerCapture(e.pointerId);
      start = { x: e.clientX, y: e.clientY, point: p.toArray() };
    }
    function up(e: PointerEvent) {
      if (!start) return;
      const { x, y, point } = start;
      start = undefined;
      const delta = new T.Vector3(e.clientX - x, y - e.clientY, 0)
        .multiplyScalar(power / 24)
        .clampLength(0, 1)
        .applyQuaternion(camera.quaternion);
      if (delta.length() < 0.01) return;
      const h = config.head ?? emptyHead();
      if (h.strokes.length < 64)
        useCreatorStore
          .getState()
          .setHead(
            { ...h, strokes: [...h.strokes, { point, delta: delta.toArray(), mirror, radius }] },
            'stroke' + h.strokes.length,
          );
    }
    canvas.addEventListener('pointerdown', down, true);
    canvas.addEventListener('pointerup', up, true);
    return () => {
      canvas.style.cursor = previous;
      canvas.removeEventListener('pointerdown', down, true);
      canvas.removeEventListener('pointerup', up, true);
    };
  }, [brush, instance, config, mirror, radius, power, gl, camera, compare]);
  useEffect(() => {
    if (!guides || !instance) return;
    const frame = headFrame(config.body.assetId);
    const update = headField(config.body.assetId, compare ? emptyHead() : (config.head ?? emptyHead()));
    const points: T.Vector3[] = [];
    for (const [x, y, z] of Object.values(headContract.landmarks)) {
      for (const sign of x ? [1, -1] : [1]) {
        const v = new T.Vector3(x * sign, y, z).multiplyScalar(frame.span);
        v.y += frame.base;
        points.push(v.lerp(update(v.clone()), safety).applyMatrix4(instance.object3D.matrixWorld));
      }
    }
    const g = new T.BufferGeometry().setFromPoints(points);
    const m = new T.PointsMaterial({
      size: 6,
      sizeAttenuation: false,
      color: '#ca9aff',
      depthTest: false,
      transparent: true,
    });
    const overlay = new T.Points(g, m);
    overlay.renderOrder = 999;
    scene.add(overlay);
    return () => {
      overlay.removeFromParent();
      m.dispose();
      g.dispose();
    };
  }, [guides, instance, config, compare, safety, scene]);
  return null;
}
