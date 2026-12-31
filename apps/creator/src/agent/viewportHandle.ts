// Lets non-React code (the agent command handlers) read the live viewport.
import type * as THREE from 'three';
import { pauseBlinking, usePosing } from '../runtime/posing';

export interface ViewportHandle {
  gl: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: () => THREE.Camera;
  isCameraMoving: () => boolean;
  controls: () => { target: THREE.Vector3; enabled: boolean; update(): void } | null;
}

let current: ViewportHandle | null = null;

export function registerViewport(handle: ViewportHandle): () => void {
  current = handle;
  return () => {
    if (current === handle) current = null;
  };
}

export function getViewport(): ViewportHandle | null {
  return current;
}

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/**
 * Renders a fresh frame and returns it as a PNG data URL, scaled so the long
 * edge is at most `maxEdge` pixels (keeps agent payloads small).
 */
export async function captureViewport(maxEdge = 1024): Promise<{ dataUrl: string; width: number; height: number }> {
  const handle = current;
  if (!handle) throw new Error('The 3D viewport is not open. Enter the studio first.');
  const { open } = usePosing.getState();
  if (open) usePosing.setState({ open: false });
  const blink = await pauseBlinking();
  await nextFrame();
  await nextFrame();
  handle.gl.render(handle.scene, handle.camera());
  blink();
  if (open) usePosing.setState({ open });
  const source = handle.gl.domElement;
  const scale = Math.min(1, maxEdge / Math.max(source.width, source.height));
  const width = Math.max(1, Math.round(source.width * scale));
  const height = Math.max(1, Math.round(source.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not create a 2D canvas for the screenshot.');
  ctx.drawImage(source, 0, 0, width, height);
  return { dataUrl: canvas.toDataURL('image/png'), width, height };
}

/** Resolves once the camera preset animation has settled (or after timeoutMs). */
export async function waitForCameraToSettle(timeoutMs = 2500): Promise<void> {
  const started = performance.now();
  await nextFrame();
  while (current?.isCameraMoving() && performance.now() - started < timeoutMs) {
    await nextFrame();
  }
  await nextFrame();
}
