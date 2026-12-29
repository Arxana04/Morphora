// Run separately from the unit suite on a quiet machine.
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { SculptSession } from '../../apps/creator/src/mesh-sculpt';
import { createLocalAssetLoader, spawnAnyaV2, DEFAULT_BRUSH, DEFAULT_SYM } from '../fixtures/sculpt-setup';

it('averages less than 25 ms per inflate stroke', async () => {
  const { registry, loader } = createLocalAssetLoader();
  const anyaSecondInstance = await spawnAnyaV2(registry, loader);
  try {
    const perfSession = new SculptSession(anyaSecondInstance);
    const perfWorld = perfSession.geometry.computeWorldSpacePositions();
    const chestPos = anyaSecondInstance.boneMap.Chest!.getWorldPosition(new THREE.Vector3());
    let seedVert = 0;
    let seedDist = Infinity;
    for (let i = 0; i < perfSession.geometry.vertexCount; i++) {
      if (perfSession.mask.getEffectiveMask()[i]! > 0.5) continue;
      const d = Math.hypot(perfWorld[i * 3]! - chestPos.x, perfWorld[i * 3 + 1]! - chestPos.y, perfWorld[i * 3 + 2]! - (chestPos.z + 0.1));
      if (d < seedDist) { seedDist = d; seedVert = i; }
    }
    const hitCenter = new THREE.Vector3(perfWorld[seedVert * 3]!, perfWorld[seedVert * 3 + 1]!, perfWorld[seedVert * 3 + 2]!);
    const started = performance.now();
    for (let k = 0; k < 105; k++) {
      perfSession.beginBrushStroke('inflate', hitCenter, new THREE.Vector3(0, 0, 1), seedVert, DEFAULT_BRUSH);
      perfSession.stepBrushStroke(hitCenter, new THREE.Vector3(0, 0, 1), seedVert, new THREE.Vector3(), new THREE.Vector3(0, 0, -1), 1.0, DEFAULT_BRUSH, DEFAULT_SYM, 'original');
      perfSession.endBrushStroke();
    }
    const averageMs = (performance.now() - started) / 105;
    console.log(`Average stroke: ${averageMs.toFixed(2)} ms`);
    expect(averageMs).toBeLessThan(25);
    expect(perfSession.history.getRetainedCount()).toBeGreaterThanOrEqual(100);
    expect(perfSession.history.getEstimatedBytes()).toBeLessThan(10 * 1024 * 1024);
    perfSession.dispose(true);
  } finally {
    anyaSecondInstance.dispose();
    loader.disposeAll();
  }
}, 90_000);
