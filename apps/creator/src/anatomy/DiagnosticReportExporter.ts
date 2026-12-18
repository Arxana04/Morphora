import * as THREE from 'three';
import type { CharacterInstance } from '@character-studio/character-assembler';
import type { AnatomyState } from './useAnatomyStore';

export function buildDiagnosticJsonReport(params: {
  instance: CharacterInstance;
  anatomy: AnatomyState;
}): string {
  const { instance, anatomy } = params;
  const boneMapObj: Record<string, unknown> = {};
  for (const b of anatomy.bones) {
    boneMapObj[b.name] = {
      parent: b.parentName,
      depth: b.depth,
      isHumanoidCore: b.isHumanoidCore,
      worldPositionM: b.worldPosition.map((v) => Number(v.toFixed(5))),
      localEulerDeg: b.localEulerDeg.map((v) => Number(v.toFixed(2))),
      localQuaternion: b.localQuaternion.map((v) => Number(v.toFixed(5))),
    };
  }

  const report = {
    schema: 'morphora-anatomy-report/v1',
    exportedAt: new Date().toISOString(),
    character: {
      characterId: instance.config.characterId,
      name: instance.config.name,
      gender: instance.config.gender,
      bodyAssetId: instance.config.body.assetId,
      bodyAssetVersion: instance.config.body.assetVersion,
      preset: instance.config.body.preset,
      heightMeters: instance.config.body.height,
      customization: {
        morphs: instance.config.body.morphs,
        proportions: instance.config.body.proportions,
        skinTone: instance.config.appearance.skinTone,
        slots: instance.config.slots,
      },
    },
    coordinateConventions: anatomy.coordinateReport,
    currentPose: anatomy.debugPose,
    thresholds: {
      symmetryToleranceMm: anatomy.symmetryToleranceMm,
      hardEdgeAngleDeg: anatomy.hardEdgeAngleDeg,
      clothingClearanceMm: anatomy.clothingThresholds,
    },
    meshStatistics: {
      drawCalls: anatomy.drawCallsSnapshot,
      totalMeshes: anatomy.meshStats.length,
      totalVertices: anatomy.meshStats.reduce((s, m) => s + m.vertexCount, 0),
      totalTriangles: anatomy.meshStats.reduce((s, m) => s + m.triangleCount, 0),
      boneCount: anatomy.bones.length,
      meshes: anatomy.meshStats,
    },
    measurements: anatomy.measurements,
    landmarks: anatomy.landmarks,
    boneHierarchy: boneMapObj,
    morphTargets: anatomy.morphTargets.map((m) => ({
      name: m.name,
      meshes: m.meshes,
      affectedVertexCount: m.affectedVertexCount,
      currentValue: Number(m.currentValue.toFixed(4)),
      defaultValue: m.defaultValue,
      isCorrective: m.isCorrective,
    })),
    geometryIssues: anatomy.diagnosticsIssues.map((issue) => ({
      id: issue.id,
      severity: issue.severity,
      category: issue.category,
      meshName: issue.meshName,
      title: issue.title,
      description: issue.description,
      count: issue.count,
      intentionalCandidate: Boolean(issue.intentionalCandidate),
      focusPointWorldM: issue.focusPoint?.map((v) => Number(v.toFixed(5))) ?? null,
      sampleVertexIndices: issue.vertexIndices.slice(0, 50),
      sampleFaceIndices: issue.faceIndices.slice(0, 50),
    })),
    symmetry: anatomy.symmetryResult,
    clothingClearance: anatomy.clothingReports.map((r) => ({
      garmentName: r.garmentName,
      category: r.category,
      bodyMeshName: r.bodyMeshName,
      bodyMeshOpen: r.bodyMeshOpen,
      vertexCount: r.vertexCount,
      penetrationCount: r.penetrationCount,
      uncertainPenetrationCount: r.uncertainPenetrationCount,
      minClearanceMm: r.minClearanceMm,
      meanClearanceMm: r.meanClearanceMm,
      maxClearanceMm: r.maxClearanceMm,
      bands: r.bands,
      regions: r.regions,
      measurements: r.measurements,
      garmentCollisions: r.garmentCollisions,
    })),
    deformationDiagnostics: anatomy.deformationDiagnostics,
    limitations: [
      'Imported glTF meshes are triangulated; quad topology metadata is only shown if explicitly embedded.',
      'Anatomical regions are derived approximately from bone influences and spatial ratios (no authored region masks).',
      'Eyes are painted onto the body skin portrait atlas on current Alex/Anya assets (no separate eye mesh).',
      'Penetration checks on open body meshes are marked uncertain where ray/normal consensus is ambiguous.',
    ],
  };

  return JSON.stringify(report, null, 2);
}

export function triggerDownloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportCanvasPng(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, filename: string): void {
  gl.render(scene, camera);
  gl.domElement.toBlob((blob) => {
    if (blob) triggerDownloadBlob(blob, filename);
  }, 'image/png');
}

/**
 * Captures 6 orthographic comparison screenshots (Front, Back, Left, Right, Top, Bottom)
 * with identical frustum scale and framing, stitched onto one labeled PNG sheet.
 */
export function exportSixAngleOrthographicSheet(params: {
  gl: THREE.WebGLRenderer;
  scene: THREE.Scene;
  bounds: THREE.Box3;
  filename: string;
}): void {
  const { gl, scene, bounds, filename } = params;
  const center = bounds.getCenter(new THREE.Vector3());
  const size = bounds.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z, 0.5) * 1.18;

  const tileW = 512;
  const tileH = 512;
  const half = maxDim * 0.5;
  const dist = maxDim * 2.5;

  const ortho = new THREE.OrthographicCamera(-half, half, half, -half, 0.05, dist * 4);
  const views: Array<{ label: string; pos: [number, number, number]; up: [number, number, number] }> = [
    { label: 'FRONT (+Z)', pos: [center.x, center.y, center.z + dist], up: [0, 1, 0] },
    { label: 'BACK (-Z)', pos: [center.x, center.y, center.z - dist], up: [0, 1, 0] },
    { label: 'LEFT (+X)', pos: [center.x + dist, center.y, center.z], up: [0, 1, 0] },
    { label: 'RIGHT (-X)', pos: [center.x - dist, center.y, center.z], up: [0, 1, 0] },
    { label: 'TOP (+Y)', pos: [center.x, center.y + dist, center.z], up: [0, 0, -1] },
    { label: 'BOTTOM (-Y)', pos: [center.x, center.y - dist, center.z], up: [0, 0, 1] },
  ];

  const prevSize = new THREE.Vector2();
  gl.getSize(prevSize);
  const prevPixelRatio = gl.getPixelRatio();

  const sheet = document.createElement('canvas');
  sheet.width = tileW * 3;
  sheet.height = tileH * 2;
  const ctx = sheet.getContext('2d');
  if (!ctx) return;
  ctx.fillStyle = '#101116';
  ctx.fillRect(0, 0, sheet.width, sheet.height);

  gl.setPixelRatio(1);
  gl.setSize(tileW, tileH, false);

  views.forEach((v, idx) => {
    ortho.position.set(v.pos[0], v.pos[1], v.pos[2]);
    ortho.up.set(v.up[0], v.up[1], v.up[2]);
    ortho.lookAt(center);
    ortho.updateMatrixWorld(true);
    ortho.updateProjectionMatrix();
    gl.render(scene, ortho);

    const col = idx % 3;
    const row = Math.floor(idx / 3);
    ctx.drawImage(gl.domElement, col * tileW, row * tileH, tileW, tileH);

    // Label & frame border
    ctx.strokeStyle = '#30333e';
    ctx.lineWidth = 2;
    ctx.strokeRect(col * tileW + 1, row * tileH + 1, tileW - 2, tileH - 2);
    ctx.fillStyle = 'rgba(16, 17, 22, 0.8)';
    ctx.fillRect(col * tileW + 10, row * tileH + 10, 130, 24);
    ctx.fillStyle = '#b5a2f4';
    ctx.font = 'bold 12px monospace';
    ctx.fillText(v.label, col * tileW + 18, row * tileH + 26);
  });

  // Restore WebGL viewport immediately
  gl.setPixelRatio(prevPixelRatio);
  gl.setSize(prevSize.x, prevSize.y, false);

  sheet.toBlob((blob) => {
    if (blob) triggerDownloadBlob(blob, filename);
  }, 'image/png');
}
