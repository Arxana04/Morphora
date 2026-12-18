import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ANATOMICAL_REGIONS, computeAnatomicalRegionColors } from '../../apps/creator/src/anatomy/anatomicalRegions';
import { analyzeGarmentClearance, clearanceMmToColor } from '../../apps/creator/src/anatomy/ClothingClearanceAnalyzer';
import { computeDeformationAnalysis } from '../../apps/creator/src/anatomy/DeformationInspector';
import { evaluateDeformedMesh } from '../../apps/creator/src/anatomy/deformedMesh';
import { sliceMeshByPlane } from '../../apps/creator/src/anatomy/MeasurementEngine';
import { analyzeMeshDiagnostics } from '../../apps/creator/src/anatomy/MeshDiagnostics';
import { countBoundaryEdges, TriangleBVH, trianglesIntersect } from '../../apps/creator/src/anatomy/spatial';
import { auditSkinWeights, buildSkinWeightColors, weightToHeatmapColor } from '../../apps/creator/src/anatomy/SkinWeightVisualizer';
import { analyzeSymmetry } from '../../apps/creator/src/anatomy/SymmetryAnalyzer';

function makeSphereMesh(radius: number, name = 'BodyMesh', segs = 16): THREE.Mesh {
  const geo = new THREE.SphereGeometry(radius, segs, segs);
  const mat = new THREE.MeshStandardMaterial({ name: 'mat_body_skin' });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = name;
  return mesh;
}

describe('Developer Anatomy View core geometry engines', () => {
  it('slices a real cylinder cross-section and reports exact circumference (not bounding box)', () => {
    const r = 0.15;
    const geo = new THREE.CylinderGeometry(r, r, 1.0, 48, 4, true);
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ name: 'mat_body_skin' }));
    mesh.name = 'CylBody';
    const data = evaluateDeformedMesh(mesh);

    const slice = sliceMeshByPlane(data, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0));
    const expectedCirc = 2 * Math.PI * r;
    expect(slice.segmentCount).toBeGreaterThan(30);
    expect(slice.circumferenceM).toBeCloseTo(expectedCirc, 2);
    expect(slice.widthM).toBeCloseTo(r * 2, 2);
    expect(slice.depthM).toBeCloseTo(r * 2, 2);
  });

  it('TriangleBVH finds exact closest points, ray hits, and triangle intersections', () => {
    const mesh = makeSphereMesh(0.2);
    const data = evaluateDeformedMesh(mesh);
    const bvh = new TriangleBVH(data.positions, data.indices);

    const hit = bvh.closestPoint(0.25, 0, 0);
    expect(hit).not.toBeNull();
    expect(hit!.distance).toBeCloseTo(0.05, 2);

    const hits = bvh.countRayHits(0, 0, 0, 1, 0.11, 0.07);
    expect(hits % 2).toBe(1); // center of closed sphere -> odd hit count

    // Crossing triangle pair check
    const posA = new Float32Array([-1, 0, 0, 1, 0, 0, 0, 1, 0]);
    const posB = new Float32Array([0, 0.2, -1, 0, 0.2, 1, 0, 0.8, 0]);
    const idx = new Uint32Array([0, 1, 2]);
    expect(trianglesIntersect(posA, idx, 0, posB, idx, 0)).toBe(true);
  });

  it('MeshDiagnostics detects degenerate faces, isolated vertices, open boundaries, and inverted normals without mutating geometry', () => {
    const pos = new Float32Array([
      0, 0, 0,
      1, 0, 0,
      0, 1, 0,
      0.5, 0, 0, // collinear -> degenerate face
      5, 5, 5,   // isolated vertex
    ]);
    const norm = new Float32Array([
      0, 0, -1, // flipped relative to +Z geometric face normal
      0, 0, -1,
      0, 0, -1,
      0, 0, 1,
      0, 1, 0,
    ]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
    geo.setIndex([0, 1, 2, 0, 1, 3]);
    const origPosCopy = Float32Array.from(pos);

    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ name: 'mat_body_skin' }));
    mesh.name = 'TestMesh';
    const data = evaluateDeformedMesh(mesh);
    const { issues, degenerateFaceMask, invertedFaceMask } = analyzeMeshDiagnostics(data);

    expect(degenerateFaceMask[1]).toBe(1);
    expect(invertedFaceMask[0]).toBe(1);
    expect(issues.some((i) => i.category === 'degenerateFaces' && i.severity === 'error')).toBe(true);
    expect(issues.some((i) => i.category === 'isolatedGeometry')).toBe(true);
    expect(issues.some((i) => i.category === 'openBoundaries')).toBe(true);
    expect(issues.some((i) => i.category === 'invertedNormals')).toBe(true);

    // Original geometry untouched
    expect(Array.from(geo.getAttribute('position').array)).toEqual(Array.from(origPosCopy));
  });

  it('SkinWeightVisualizer audits unweighted, unnormalized, and abrupt weight transitions accurately', () => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute([0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0], 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute([
      1, 0, 0, 0,       // valid, bone 0
      0.5, 0, 0, 0,     // unnormalized (sum 0.5), bone 1 (abrupt jump vs v0)
      0, 0, 0, 0,       // unweighted
    ], 4));
    geo.setIndex([0, 1, 2]);
    const sk = new THREE.SkinnedMesh(geo, new THREE.MeshStandardMaterial());
    sk.name = 'SkMesh';
    const b0 = new THREE.Bone(); b0.name = 'Hips';
    const b1 = new THREE.Bone(); b1.name = 'Spine';
    sk.bind(new THREE.Skeleton([b0, b1]));

    const audit = auditSkinWeights(sk);
    expect(audit.unweightedVertices).toEqual([2]);
    expect(audit.unnormalizedVertices.map((u) => u.index)).toEqual([1, 2]);
    expect(audit.abruptTransitionEdges.length).toBeGreaterThan(0);

    const cols = buildSkinWeightColors(sk, 'boneInfluence', 'Hips', audit);
    expect(cols.length).toBe(9);

    const c0 = weightToHeatmapColor(0, new THREE.Color());
    const c1 = weightToHeatmapColor(1, new THREE.Color());
    expect(c0.b).toBeGreaterThan(c0.r); // dark blue at 0
    expect(c1.r).toBeGreaterThan(c1.b); // red at 1
  });

  it('SymmetryAnalyzer reports zero error on a symmetric sphere and detects offset asymmetry', () => {
    const body = evaluateDeformedMesh(makeSphereMesh(0.25, 'SymBody', 20));
    const sym = analyzeSymmetry({
      body,
      allMeshes: [body],
      boneMap: {},
      toleranceMm: 2.0,
      evaluatedPose: 'neutral',
    });
    expect(sym.result.overallMeanErrorMm).toBeLessThan(2.0);
    expect(sym.result.withinTolerancePct).toBeGreaterThan(95);

    // Shift +X side by 15 mm
    const asymMesh = makeSphereMesh(0.25, 'AsymBody', 20);
    const pa = asymMesh.geometry.getAttribute('position');
    for (let i = 0; i < pa.count; i++) {
      if (pa.getX(i) > 0.05) pa.setX(i, pa.getX(i) + 0.015);
    }
    const asymData = evaluateDeformedMesh(asymMesh);
    const asymRes = analyzeSymmetry({
      body: asymData,
      allMeshes: [asymData],
      boneMap: {},
      toleranceMm: 2.0,
      evaluatedPose: 'neutral',
    });
    expect(asymRes.result.overallMaxErrorMm).toBeGreaterThan(10);
  });

  it('ClothingClearanceAnalyzer distinguishes clearance bands and marks open-body penetration uncertain', () => {
    // Open cylinder body + outer tee (10mm clearance) + penetrating patch (-10mm)
    const bodyGeo = new THREE.CylinderGeometry(0.15, 0.15, 0.6, 24, 2, true);
    const bodyMesh = new THREE.Mesh(bodyGeo, new THREE.MeshStandardMaterial({ name: 'mat_body_skin' }));
    bodyMesh.name = 'OpenBody';
    const bodyData = evaluateDeformedMesh(bodyMesh);
    expect(countBoundaryEdges(bodyData.positions, bodyData.indices).boundaryEdges).toBeGreaterThan(0);

    const looseGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.4, 24, 2, true);
    const looseShirt = new THREE.Mesh(looseGeo, new THREE.MeshStandardMaterial({ name: 'mat_outfit_tshirt' }));
    looseShirt.name = 'CrewTee';

    const tightGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.4, 24, 2, true);
    const tightShirt = new THREE.Mesh(tightGeo, new THREE.MeshStandardMaterial({ name: 'mat_outfit_hoodie' }));
    tightShirt.name = 'Hoodie';

    const { reports } = analyzeGarmentClearance({
      body: bodyData,
      garments: [evaluateDeformedMesh(looseShirt), evaluateDeformedMesh(tightShirt)],
      boneMap: {},
      thresholds: { tightMm: 2, snugMm: 5, regularMm: 15, looseMm: 30 },
    });

    const looseRep = reports.find((r) => r.garmentName === 'CrewTee')!;
    const tightRep = reports.find((r) => r.garmentName === 'Hoodie')!;
    expect(looseRep.meanClearanceMm).toBeCloseTo(10, 0);
    expect(looseRep.bands.snugToRegular).toBeGreaterThan(0);
    expect(tightRep.bodyMeshOpen).toBe(true);
    expect(tightRep.penetrationCount).toBeGreaterThan(0);
    expect(tightRep.uncertainPenetrationCount).toBeGreaterThan(0);
    expect(tightRep.garmentCollisions.length).toBe(0);

    const red = clearanceMmToColor(-5, false, { tightMm: 2, snugMm: 5, regularMm: 15, looseMm: 30 }, new THREE.Color());
    const blue = clearanceMmToColor(40, false, { tightMm: 2, snugMm: 5, regularMm: 15, looseMm: 30 }, new THREE.Color());
    expect(red.r).toBeGreaterThan(0.9);
    expect(blue.b).toBeGreaterThan(0.9);
  });

  it('DeformationAnalysis detects vertex stretching and anatomical regions list has all 27 regions', () => {
    expect(ANATOMICAL_REGIONS.length).toBe(27);
    const refMesh = makeSphereMesh(0.2, 'DefBody', 16);
    const refData = evaluateDeformedMesh(refMesh);
    const curMesh = makeSphereMesh(0.2, 'DefBody', 16);
    curMesh.scale.set(1.3, 1.0, 1.0);
    const curData = evaluateDeformedMesh(curMesh);

    const def = computeDeformationAnalysis({
      current: curData,
      reference: refData,
      boneMap: {},
      mode: 'both',
    });
    expect(Array.from(def.ratios).some((r) => r > 1.1)).toBe(true);

    const reg = computeAnatomicalRegionColors(refData, new Map(), 'chest');
    expect(reg.regionIds.length).toBe(refData.vertexCount);
    expect(reg.colors.length).toBe(refData.vertexCount * 3);
  });

  it('evaluateDeformedMesh includes live morphTargetInfluences accurately', () => {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const pos = geo.getAttribute('position');
    const delta = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) delta[i * 3 + 1] = 0.25;
    geo.morphTargetsRelative = true;
    geo.morphAttributes.position = [new THREE.BufferAttribute(delta, 3)];
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial());
    mesh.morphTargetDictionary = { lift: 0 };
    mesh.morphTargetInfluences = [1.0];

    const morphed = evaluateDeformedMesh(mesh);
    const base = evaluateDeformedMesh(mesh, { ignoreMorphs: true });
    expect(morphed.bounds.max.y - base.bounds.max.y).toBeCloseTo(0.25, 4);
  });
});
