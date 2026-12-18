import { Group, Mesh } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { exportCharacterGlb, validateExportedGlb } from '@character-studio/character-exporter';
import { getActiveCharacterInstance } from '../runtime/runtimeBridge';
import type { CharacterInstance } from '@character-studio/character-assembler';

export async function exportPart(instance: CharacterInstance, id: string) {
  const root = clone(instance.object3D);
  if (!(root instanceof Group)) throw Error('Invalid character root');
  const remove: Mesh[] = [];
  let found = false;
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    if (node.userData.nativeId === id) found = true;
    else remove.push(node);
  });
  if (!found) throw Error('The selected item has not finished loading.');
  remove.forEach((mesh) => mesh.removeFromParent());
  const { buffer } = await exportCharacterGlb({ ...instance, object3D: root });
  const check = await validateExportedGlb(buffer);
  if (!check.valid) throw Error(check.errors.join(', '));
  return buffer;
}

export async function downloadPart(id: string, reference = false) {
  const instance = getActiveCharacterInstance();
  if (!instance) throw Error('No active character');
  let buffer: ArrayBuffer;
  if (reference) {
    const { prepareReference } = await import('./referenceExport');
    const exportReference = await prepareReference(instance);
    buffer = await exportReference(id || undefined);
  } else {
    buffer = await exportPart(instance, id);
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([buffer], { type: 'model/gltf-binary' }));
  link.download = (id || instance.config.name) + (reference ? '-reference' : '') + '.glb';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
