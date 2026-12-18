import { surfaceDelta, type Attachment } from '@character-studio/cloth-engine';
import * as T from 'three';
import { restHairGeometry, type CharacterInstance } from '@character-studio/character-assembler';

// Source positions stay out of GLB extras and are released with the instance geometry.
const bindings = new WeakMap<
  T.BufferGeometry,
  { rest: Float32Array; normals: Float32Array; signature?: string; attachment?: Attachment }
>();
export function bindCastSurface(g: T.BufferGeometry, attachment?: Attachment) {
  bindings.set(g, {
    rest: new Float32Array(g.getAttribute('position').array),
    normals: new Float32Array(g.getAttribute('normal').array),
    attachment,
  });
}

export function refitCast(
  instance: CharacterInstance,
  original: Float32Array,
  edited: Float32Array,
  params: Record<string, number>,
) {

  const scale = instance.object3D.scale.y || 1;
  const mm = (k: string) => (params[k] ?? 0) / (1000 * scale);
  const jaw = instance.config.gender === 'female' ? 1.247 : 1.325;
  const falloff = (x: number, y: number, z: number, r: number) =>
    Math.exp(-(x * x + y * y + z * z) / (2 * r * r));
  const signature = JSON.stringify([scale, params]);
  instance.object3D.traverse((node) => {
    if (!(node instanceof T.SkinnedMesh) || !node.userData.nativeId) return;
    const g = restHairGeometry(node.geometry) ?? node.geometry;
    const binding = bindings.get(node.userData.__sculptGarmentSourceGeometry ?? g);
    if (!binding) return;
    const { rest, attachment } = binding;
    if (!attachment) {
      if (binding.signature === signature) return;
      binding.signature = signature;
    }
    const pos = g.getAttribute('position');
    const delta = new T.Vector3();
    let changed = false;
    for (let i = 0; i < pos.count; i++) {
      let x = rest[i * 3]!,
        y = rest[i * 3 + 1]!,
        z = rest[i * 3 + 2]!;
      if (attachment) {
        surfaceDelta(attachment, i, original, edited, delta);
        x += delta.x;
        y += delta.y;
        z += delta.z;
      } else {
        // Apply the same continuous field across portrait, hair, mask and headband.
        const h = y - jaw,
          side = Math.sign(x),
          u = Math.abs(x);
        const lower = falloff(0, h - 0.035, z - 0.055, 0.055);
        const chin = falloff(x, h - 0.01, z - 0.08, 0.04);
        const cheek = falloff(u - 0.055, h - 0.07, z - 0.075, 0.037);
        const ear = falloff(u - 0.105, h - 0.09, z, 0.031);
        const angle = T.MathUtils.degToRad(params.earRotation ?? 0) * side;
        const rx = x - side * 0.105;
        const size = mm('earSize') / 0.03;
        const dx =
          (mm('headWidth') * x) / 0.21 +
          side * lower * mm('jawWidth') * 0.5 * Math.min(1, u / 0.06) +
          (chin * mm('chinWidth') * x) / 0.07 +
          side * cheek * mm('cheekVolume') +
          ear * (rx * (Math.cos(angle) - 1 + size) - z * Math.sin(angle));
        const dy =
          mm('neckLength') +
          mm('jawCurvature') * lower * Math.min(1, u / 0.08) +
          ear * (mm('earPosition') + size * (h - 0.09));
        const dz =
          (mm('headDepth') * z) / 0.21 +
          chin * mm('chinProjection') +
          cheek * mm('cheekVolume') +
          mm('foreheadCurvature') * falloff(x, h - 0.15, z - 0.08, 0.06) +
          ear * (rx * Math.sin(angle) + z * (Math.cos(angle) - 1 + size));
        x += dx;
        y += dy;
        z += dz;
      }
      if (
        pos.getX(i) !== Math.fround(x) ||
        pos.getY(i) !== Math.fround(y) ||
        pos.getZ(i) !== Math.fround(z)
      ) {
        pos.setXYZ(i, x, y, z);
        changed = true;
      }
    }
    if (!changed) return;
    pos.needsUpdate = true;
    if (rest.every((value, i) => pos.array[i] === value)) {
      const normal = g.getAttribute('normal');
      normal.array.set(binding.normals);
      normal.needsUpdate = true;
    } else g.computeVertexNormals();
    g.computeBoundingBox();
    g.computeBoundingSphere();
    if (g !== node.geometry) {
      for (const attr of ['position', 'normal']) {
        const a = node.geometry.getAttribute(attr);
        a.array.set(g.getAttribute(attr).array);
        a.needsUpdate = true;
      }
    }
  });
}
