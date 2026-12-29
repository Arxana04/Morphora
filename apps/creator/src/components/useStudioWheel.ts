import { useEffect, type ComponentRef, type RefObject } from 'react';
import type { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';

export function useStudioWheel(
  containerRef: RefObject<HTMLElement | null>,
  controlsRef: RefObject<ComponentRef<typeof OrbitControls> | null>,
  canvasOnly = false,
) {
  // Trackpad & wheel ergonomics:
  // - Two-finger slide (wheel without ctrlKey) pans camera & target without zooming
  // - Pinch-to-zoom (wheel with ctrlKey on macOS trackpads) zooms smoothly toward target
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const applyZoom = (factor: number) => {
      const ctrl = controlsRef.current;
      if (!ctrl) return;
      const cam = ctrl.object;
      if ((cam as THREE.PerspectiveCamera).isPerspectiveCamera) {
        const offset = cam.position.clone().sub(ctrl.target);
        const dist = offset.length();
        const nextDist = Math.min(ctrl.maxDistance, Math.max(ctrl.minDistance, dist * factor));
        offset.setLength(nextDist);
        cam.position.copy(ctrl.target).add(offset);
      } else {
        const ortho = cam as THREE.OrthographicCamera;
        ortho.zoom = Math.min(2000, Math.max(40, ortho.zoom / factor));
        ortho.updateProjectionMatrix();
      }
      ctrl.update();
    };

    const onWheel = (e: WheelEvent) => {
      // Compact tool rows scroll independently of the model camera.
      if (e.target instanceof Element && e.target.closest('.studio-view-tools')) return;
      // Catch wheel events before OrbitControls zooms, keeping touch gestures enabled.
      if (canvasOnly) {
        if (!(e.target instanceof HTMLCanvasElement)) return;
        e.stopPropagation();
      }
      e.preventDefault();
      const ctrl = controlsRef.current;
      if (!ctrl) return;

      ctrl.dispatchEvent({ type: 'start', target: ctrl });
      if (e.ctrlKey || e.metaKey) {
        // Pinch-to-zoom (or Ctrl/Cmd + wheel)
        const zoomFactor = Math.exp(e.deltaY * 0.008);
        applyZoom(zoomFactor);
      } else {
        // Two-finger slide -> Pan without zooming
        const cam = ctrl.object;
        const dist = cam.position.distanceTo(ctrl.target);
        const panScale = Math.max(0.0008, dist * 0.0014);

        const right = new THREE.Vector3();
        const up = new THREE.Vector3();
        cam.updateMatrixWorld();
        right.setFromMatrixColumn(cam.matrixWorld, 0);
        up.setFromMatrixColumn(cam.matrixWorld, 1);

        const panOffset = new THREE.Vector3()
          .addScaledVector(right, e.deltaX * panScale)
          .addScaledVector(up, -e.deltaY * panScale);

        cam.position.add(panOffset);
        ctrl.target.add(panOffset);
        ctrl.update();
      }
    };

    el.addEventListener('wheel', onWheel, { passive: false, capture: canvasOnly });
    return () => el.removeEventListener('wheel', onWheel, canvasOnly);
  }, [containerRef, controlsRef, canvasOnly]);
}
