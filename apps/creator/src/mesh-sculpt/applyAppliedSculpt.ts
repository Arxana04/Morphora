import { GarmentFitBridge } from './GarmentFitBridge';
import { GeometryRevisionManager } from './GeometryRevisionManager';
import {refitCast} from '../animeModels/refit';
import type { CharacterInstance } from '@character-studio/character-assembler';
import { findPrimaryBodyMesh } from '../anatomy/deformedMesh';
import { RigAdaptation } from './RigAdaptation';
import { SculptGeometry } from './SculptGeometry';
import { SculptLayerStack } from './SculptLayers';
import type { SculptAppliedSnapshot } from './SculptSession';
import { SculptSymmetry } from './SculptSymmetry';
import { SkinWeightAdaptation } from './SkinWeightAdaptation';

/**
 * Applies a previously validated & applied SculptAppliedSnapshot onto a live CharacterInstance
 * outside of the Mesh Sculpt editor (e.g., regular Creator preview, Anatomy View, GLB export).
 * Never mutates the shared GLTF template cache.
 */
export function applySculptSnapshotToInstance(
  instance: CharacterInstance,
  snapshot: SculptAppliedSnapshot | null | undefined,
): boolean {
  const bodyMesh = findPrimaryBodyMesh(instance.object3D);
  if (!bodyMesh) return false;

  if (!snapshot) {
    // If mesh had isolated geometry from a prior sculpt, restore source template geometry
    const srcGeo = bodyMesh.userData.__sculptSourceGeometry as import('three').BufferGeometry | undefined;
    if (srcGeo && bodyMesh.geometry !== srcGeo) {
      const iso = bodyMesh.userData.__sculptIsolatedGeometry as import('three').BufferGeometry | undefined;
      bodyMesh.geometry = srcGeo;
      const rest=srcGeo.getAttribute('position').array as Float32Array;
      instance.object3D.traverse(node => {
        const mesh = node as import('three').Mesh;
        const source = mesh.userData.__sculptGarmentSourceGeometry;
        if (source && mesh.geometry === mesh.userData.__sculptGarmentEditableGeometry) {
          mesh.geometry.dispose();
          mesh.geometry = source;
          delete mesh.userData.__sculptGarmentEditableGeometry;
        }
      });
      refitCast(instance,rest,rest,{});
      if (iso && iso !== srcGeo) iso.dispose();
      delete bodyMesh.userData.__sculptIsolatedGeometry;
    }
    return false;
  }

  if (snapshot.sourceAssetId !== instance.config.body.assetId || snapshot.sourceAssetVersion !== instance.config.body.assetVersion) {
    return false;
  }

  const geo = SculptGeometry.isolateFromMesh(bodyMesh, instance.object3D);
  if (geo.topologyFingerprint !== snapshot.topologyFingerprint) {
    return false;
  }

  const stack = new SculptLayerStack(geo.vertexCount);
  stack.deserializeSparse(snapshot.layers);
  geo.applyLayers(stack.getLayers());

  if (Object.keys(snapshot.rigCorrections).length > 0) {
    const rig = new RigAdaptation(instance, geo);
    rig.applySavedCorrections(snapshot.rigCorrections);
  }
  if (snapshot.skinWeightCorrections.length > 0) {
    const sym = new SculptSymmetry(geo, 6.0);
    const weights = new SkinWeightAdaptation(geo, sym);
    weights.applySerializedWeights(snapshot.skinWeightCorrections);
  }

  new GarmentFitBridge(instance, geo, new GeometryRevisionManager()).updatePositions();
  refitCast(instance,geo.originalBindPositions,geo.resolvedBindPositions,snapshot.anatomicalParams);
  return true;
}
