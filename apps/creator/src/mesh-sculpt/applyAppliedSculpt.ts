import { AttachmentAdaptation, releaseAttachments } from './AttachmentAdaptation';
import {refine, fingerprint} from './QuadRevision';
import { recordBindLayers } from '@character-studio/cloth-engine';
import { sculptReference } from './SculptPersistence';
import { GarmentFitBridge } from './GarmentFitBridge';
import { GeometryRevisionManager } from './GeometryRevisionManager';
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

  const canonical = instance.bodyReference?.sources.get(bodyMesh);
  if (!canonical) return false;
  let source = canonical;
  // A changed body invalidates a previously applied sculpt. An invalid
  // replacement for the same body must leave the applied revision intact.
  if (snapshot && (
    snapshot.sourceAssetId !== instance.config.body.assetId ||
    snapshot.sourceAssetVersion !== instance.config.body.assetVersion ||
    snapshot.reference !== sculptReference(instance) ||
    snapshot.validationStatus === 'red'
  )) snapshot = null;
  if (snapshot?.refinement) {
    try {
      source = refine(canonical, snapshot.sourceAssetId, snapshot.refinement).g;
    } catch {
      return false;
    }
    if (fingerprint(source) !== snapshot.topologyFingerprint) {
      source.dispose();
      return false;
    }
  }
  RigAdaptation.release(instance);
  if (!snapshot) {
    releaseAttachments(instance.object3D);
    // If mesh had isolated geometry from a prior sculpt, restore source template geometry
    const srcGeo = bodyMesh.userData.__sculptSourceGeometry as import('three').BufferGeometry | undefined;
    if (srcGeo && bodyMesh.geometry === bodyMesh.userData.__sculptIsolatedGeometry && bodyMesh.geometry !== srcGeo) {
      const iso = bodyMesh.userData.__sculptIsolatedGeometry as import('three').BufferGeometry | undefined;
      bodyMesh.geometry = srcGeo;
      instance.object3D.traverse(node => {
        const mesh = node as import('three').Mesh;
        const source = mesh.userData.__sculptGarmentSourceGeometry;
        if (source && mesh.geometry === mesh.userData.__sculptGarmentEditableGeometry) {
          mesh.geometry.dispose();
          mesh.geometry = source;
          delete mesh.userData.__sculptGarmentEditableGeometry;
        }
      });
      if (iso && iso !== srcGeo) iso.dispose();
      delete bodyMesh.userData.__sculptIsolatedGeometry;
    }
    return false;
  }

  const geo = SculptGeometry.isolateFromMesh(
    bodyMesh,
    instance.object3D,
    source,
  );
  if (geo.topologyFingerprint !== snapshot.topologyFingerprint) {
    return applySculptSnapshotToInstance(instance, null);
  }

  const stack = new SculptLayerStack(geo.vertexCount);
  stack.deserializeSparse(snapshot.layers);
  geo.applyLayers(stack.getLayers());

  if (Object.keys(snapshot.rigCorrections).length > 0) {
    const rig = new RigAdaptation(instance, geo);
    if (!rig.applySavedCorrections(snapshot.rigCorrections).valid) return applySculptSnapshotToInstance(instance, null);
  }
  {
    const sym = new SculptSymmetry(geo, 6.0);
    const weights = new SkinWeightAdaptation(geo, sym);
    weights.restoreOriginalWeights();
    weights.applySerializedWeights(snapshot.skinWeightCorrections);
  }

  new AttachmentAdaptation(instance, geo).synchronize(snapshot.anatomicalParams);
  recordBindLayers(geo.editableGeometry, snapshot.layers);
  new GarmentFitBridge(instance, geo, new GeometryRevisionManager()).updatePositions();
  return true;
}
