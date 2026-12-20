import {
  Mesh,
  SkinnedMesh,
  type Object3D,
  type Matrix4,
  type BufferGeometry,
} from 'three';
import { readThree } from './adapter.js';
import { revision } from './state.js';
import { bindGarment, type GarmentRest } from './fitting.js';

// Capture once on the acquired, unposed GLB. Keep editable morphs instance-local.
export function beastBinding(root: Object3D, assetHash: string) {
  if (!/^[a-f0-9]{64}$/.test(assetHash))
    throw Error('Missing Beast Hybrid digest');
  root.updateMatrixWorld(true);
  const locals = new Map<Object3D, Matrix4>(),
    bindWorld = new Map<Object3D, Matrix4>();
  const bones: Record<string, Object3D> = {};
  const sources = new Map<Mesh, BufferGeometry>();
  const morphNames: string[] = [];
  root.traverse((node) => {
    locals.set(node, node.matrix.clone());
    if (node instanceof SkinnedMesh && node.name === 'BeastHybridSkin') {
      sources.set(node, node.geometry);
      morphNames.push(...Object.keys(node.morphTargetDictionary ?? {}));
      for (const bone of node.skeleton.bones) {
        bones[bone.name] = bone;
        bindWorld.set(bone, bone.matrixWorld.clone());
      }
    }
  });
  if (sources.size !== 1 || !bones.LeftHock || !bones.RightHock)
    throw Error('Missing digitigrade_v1 rig');
  function read(pose: 'live' | 'rest' = 'rest') {
    return readThree({
      root,
      sources,
      locals,
      bindWorld,
      bones,
      morphNames,
      pose,
      descriptor: {
        bodyId: 'beast_hybrid_v1',
        bodyRevision: '1.0.0',
        assetHash,
        skeletonId: 'humanoid_v1',
        preset: 'non_human_humanoid',
        fittingPose: 'digitigrade_v1',
      },
    });
  }
  return {
    read,
    bind(garment: Omit<GarmentRest, 'bodyShape'>) {
      const body = read();
      return bindGarment(body, { ...garment, bodyShape: revision(body).shape });
    },
  };
}
