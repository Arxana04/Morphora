import * as THREE from 'three';
import type { DeformedMeshData } from './deformedMesh';
import { isClothingCategory } from './deformedMesh';
import { sliceMeshByPlane } from './MeasurementEngine';
import type { CrossSectionMetrics, CrossSectionOrientation } from './types';

export function buildCrossSectionPlane(
  orientation: CrossSectionOrientation,
  offset: number,
  pitchDeg: number,
  yawDeg: number,
  invert: boolean,
): { plane: THREE.Plane; point: THREE.Vector3; normal: THREE.Vector3 } {
  const normal = new THREE.Vector3(0, 1, 0);
  const point = new THREE.Vector3(0, offset, 0);

  if (orientation === 'horizontal') {
    normal.set(0, -1, 0); // Keeps lower body below the horizontal cut plane by default
    point.set(0, offset, 0);
  } else if (orientation === 'sagittal') {
    normal.set(-1, 0, 0);
    point.set(offset, 0.9, 0);
  } else if (orientation === 'coronal') {
    normal.set(0, 0, -1);
    point.set(0, 0.9, offset);
  } else {
    const euler = new THREE.Euler(
      THREE.MathUtils.degToRad(pitchDeg),
      THREE.MathUtils.degToRad(yawDeg),
      0,
      'YXZ',
    );
    normal.set(0, -1, 0).applyEuler(euler).normalize();
    point.copy(normal).negate().multiplyScalar(offset);
  }

  if (invert) normal.negate();
  const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, point);
  return { plane, point, normal };
}

/**
 * Computes & renders the interactive cross-section plane visual guide and
 * exact intersection outlines per mesh/garment.
 */
export class CrossSectionInspector {
  readonly group: THREE.Group;
  private readonly planeVisual: THREE.Mesh;
  private readonly outlineGroup: THREE.Group;
  private readonly rootInv = new THREE.Matrix4();

  constructor(parent: THREE.Group) {
    this.group = new THREE.Group();
    this.group.name = '__AnatomyCrossSection';
    this.group.userData.__anatomyDebug = true;
    this.group.renderOrder = 35;
    parent.add(this.group);

    const pGeo = new THREE.PlaneGeometry(1.1, 1.1);
    const pMat = new THREE.MeshBasicMaterial({
      color: '#9275e8',
      transparent: true,
      opacity: 0.08,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.planeVisual = new THREE.Mesh(pGeo, pMat);
    this.group.add(this.planeVisual);

    this.outlineGroup = new THREE.Group();
    this.group.add(this.outlineGroup);
  }

  private clearOutlines(): void {
    while (this.outlineGroup.children.length > 0) {
      const c = this.outlineGroup.children[0] as THREE.LineSegments;
      this.outlineGroup.remove(c);
      c.geometry?.dispose();
      (c.material as THREE.Material)?.dispose();
    }
  }

  update(params: {
    enabled: boolean;
    orientation: CrossSectionOrientation;
    offset: number;
    pitchDeg: number;
    yawDeg: number;
    invert: boolean;
    showOutline: boolean;
    deformedMeshes: DeformedMeshData[];
  }): { plane: THREE.Plane | null; metrics: CrossSectionMetrics | null } {
    this.group.visible = params.enabled;
    this.clearOutlines();
    if (!params.enabled) {
      return { plane: null, metrics: null };
    }

    const { plane, point, normal } = buildCrossSectionPlane(
      params.orientation,
      params.offset,
      params.pitchDeg,
      params.yawDeg,
      params.invert,
    );

    this.group.parent?.updateWorldMatrix(true, false);
    this.rootInv.copy(this.group.parent?.matrixWorld ?? new THREE.Matrix4()).invert();

    const localPt = point.clone().applyMatrix4(this.rootInv);
    this.planeVisual.position.copy(localPt);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    this.planeVisual.quaternion.copy(q);

    let totalSegs = 0;
    const byMesh: CrossSectionMetrics['byMesh'] = [];
    let primaryCircumferenceCm: number | null = null;
    let primaryWidthCm: number | null = null;
    let primaryDepthCm: number | null = null;
    let bodyWidthCm: number | null = null;
    let garmentWidthCm: number | null = null;

    for (const dm of params.deformedMeshes) {
      const sl = sliceMeshByPlane(dm, point, normal);
      if (sl.segmentCount === 0) continue;
      totalSegs += sl.segmentCount;
      const isBody = dm.category === 'body';
      const entry = {
        meshName: dm.name,
        category: dm.category,
        circumferenceCm: Number((sl.circumferenceM * 100).toFixed(2)),
        widthCm: Number((sl.widthM * 100).toFixed(2)),
        depthCm: Number((sl.depthM * 100).toFixed(2)),
        loopClosed: sl.loopClosed,
        segmentCount: sl.segmentCount,
        isPrimaryLoop: isBody,
      };
      byMesh.push(entry);

      if (isBody) {
        primaryCircumferenceCm = entry.circumferenceCm;
        primaryWidthCm = entry.widthCm;
        primaryDepthCm = entry.depthCm;
        bodyWidthCm = entry.widthCm;
      } else if (isClothingCategory(dm.category)) {
        if (garmentWidthCm === null || entry.widthCm > garmentWidthCm) {
          garmentWidthCm = entry.widthCm;
        }
      }

      if (params.showOutline && sl.segments.length > 0) {
        const localSegs = new Float32Array(sl.segments.length);
        const v = new THREE.Vector3();
        for (let i = 0; i < sl.segments.length; i += 3) {
          v.set(sl.segments[i]!, sl.segments[i + 1]!, sl.segments[i + 2]!).applyMatrix4(this.rootInv);
          localSegs[i] = v.x;
          localSegs[i + 1] = v.y;
          localSegs[i + 2] = v.z;
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(localSegs, 3));
        const mat = new THREE.LineBasicMaterial({
          color: isBody ? '#45f0a8' : isClothingCategory(dm.category) ? '#ffbd59' : '#c5b2ff',
          depthTest: false,
          transparent: true,
          opacity: 0.96,
        });
        const lines = new THREE.LineSegments(geo, mat);
        lines.renderOrder = 36;
        this.outlineGroup.add(lines);
      }
    }

    const clothingGapMm =
      bodyWidthCm !== null && garmentWidthCm !== null
        ? Number((((garmentWidthCm - bodyWidthCm) * 10) * 0.5).toFixed(1))
        : null;

    return {
      plane,
      metrics: {
        orientation: params.orientation,
        planePoint: [point.x, point.y, point.z],
        planeNormal: [normal.x, normal.y, normal.z],
        segments: totalSegs,
        byMesh,
        primaryCircumferenceCm,
        primaryWidthCm,
        primaryDepthCm,
        clothingGapMm,
      },
    };
  }

  dispose(): void {
    this.clearOutlines();
    this.group.removeFromParent();
    this.planeVisual.geometry.dispose();
    (this.planeVisual.material as THREE.Material).dispose();
  }
}
