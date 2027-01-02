import { safeFilename } from '@character-studio/shared-types';
import * as THREE from 'three';
import { create } from 'zustand';
import { getViewport } from '../agent/viewportHandle';
import { useCreatorStore } from '../store/useCreatorStore';
import { pauseBlinking, usePosing } from './posing';

export function download(blob: Blob, name: string): void {
  // Downloads may contain user-authored HTML. Never expose it as a document
  // with studio origin, even if the browser ignores the download attribute.
  const url = URL.createObjectURL(blob.slice(0, blob.size, 'application/octet-stream'));
  if (!url.startsWith('blob:')) throw Error('Invalid download URL.');
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const fileName = (extension: string) =>
  `${safeFilename(useCreatorStore.getState().config.name)}.${extension}`;

/** Grid, joints and other tools stay out of pictures. */
function hideTools(scene: THREE.Scene): () => void {
  const hidden: THREE.Object3D[] = [];
  scene.traverseVisible((node) => {
    if (node.userData.editorOnly || node.type.endsWith('Helper') || node.type.startsWith('TransformControls')) hidden.push(node);
  });
  for (const node of hidden) node.visible = false;
  return () => { for (const node of hidden) node.visible = true; };
}
const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
function viewport() {
  const view = getViewport();
  if (!view) throw new Error('Open the studio first.');
  return view;
}

/** The picture or video being made, whichever button or command started it. */
export const useCapture = create<{
  busy: 'Saving…' | 'Filming…' | null;
  progress: number | null;
  stop: (() => void) | null;
}>(() => ({ busy: null, progress: null, stop: null }));

/** Stops an in-progress turntable video without saving a file. */
export const stopTurntable = (): void => {
  useCapture.getState().stop?.();
};

/** A capture moves the camera and hides tools, so a second one would put back the wrong view. */
async function oneAtATime(busy: 'Saving…' | 'Filming…', job: () => Promise<void>): Promise<void> {
  if (useCapture.getState().busy) throw new Error('Wait until the current picture or video is done.');
  useCapture.setState({ busy, progress: null, stop: null });
  try { await job(); } finally { useCapture.setState({ busy: null, progress: null, stop: null }); }
}

export const savePicture = (options: { transparent?: boolean } = {}): Promise<void> => oneAtATime('Saving…', () => takePicture(options));
/** Films one turn around the character. */
export const saveTurntable = (seconds?: number, progress?: (share: number) => void): Promise<void> => oneAtATime('Filming…', () => filmTurntable(seconds, progress));

const MAX_THUMBNAIL_BYTES = 65_536;

/**
 * Captures a small (~160px wide) preview data URL of the current viewport.
 * Returns `undefined` if the viewport is unavailable, busy, or capture fails.
 */
export async function captureThumbnail(maxWidth = 160): Promise<string | undefined> {
  try {
    if (useCapture.getState().busy) return undefined;
    const view = getViewport();
    if (!view) return undefined;
    const { gl, scene, camera } = view;
    const show = hideTools(scene);
    try {
      gl.render(scene, camera());
      const src = gl.domElement;
      if (!src || src.width === 0 || src.height === 0) return undefined;
      const width = Math.min(maxWidth, src.width);
      const height = Math.max(1, Math.round(src.height * (width / src.width)));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return undefined;
      ctx.drawImage(src, 0, 0, width, height);
      const webp = canvas.toDataURL('image/webp', 0.8);
      const dataUrl = webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.8);
      if (!dataUrl.startsWith('data:image/') || dataUrl.length > MAX_THUMBNAIL_BYTES) return undefined;
      return dataUrl;
    } finally {
      show();
    }
  } catch {
    return undefined;
  }
}

async function takePicture({ transparent = false }: { transparent?: boolean }): Promise<void> {
  const { gl, scene, camera } = viewport(), ratio = gl.getPixelRatio(), background = scene.background, alpha = gl.getClearAlpha();
  const studio = useCreatorStore.getState(), { open } = usePosing.getState();
  studio.setShowGrid(false, { persist: false });
  usePosing.setState({ open: false });
  const blink = await pauseBlinking();
  await frame();
  const show = hideTools(scene);
  let blob: Blob | null;
  try {
    gl.setPixelRatio(Math.min(4, ratio * 2));
    if (transparent) { scene.background = null; gl.setClearAlpha(0); }
    gl.render(scene, camera());
    blob = await new Promise((resolve) => gl.domElement.toBlob(resolve, 'image/png'));
  } finally {
    show();
    blink();
    scene.background = background;
    gl.setClearAlpha(alpha);
    gl.setPixelRatio(ratio);
    studio.restoreGridPreference();
    usePosing.setState({ open });
  }
  if (!blob) throw new Error('The picture could not be made.');
  download(blob, fileName('png'));
}

async function filmTurntable(seconds = 6, progress: (share: number) => void = () => {}): Promise<void> {
  const { gl, scene, camera, controls } = viewport();
  const type = ['video/mp4;codecs=avc1.640028', 'video/webm;codecs=vp9', 'video/webm'].find((t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t));
  if (!type) throw new Error('This browser cannot record video.');
  const studio = useCreatorStore.getState(), orbit = controls(), { open } = usePosing.getState();
  let cancelled: string | null = null;
  // A hidden tab draws no frames, so a stop must not wait for the next one.
  let wake = () => {};
  const woken = new Promise<void>((resolve) => { wake = resolve; });
  const frameOrStop = () => Promise.race([frame(), woken]);
  const cancel = (reason = '') => {
    if (cancelled === null) cancelled = reason;
    wake();
  };
  const onVisibility = () => {
    if (typeof document !== 'undefined' && document.hidden) {
      cancel('Turntable video stopped because you switched tabs.');
    }
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      cancel('');
    }
  };
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
  if (typeof window !== 'undefined') window.addEventListener('keydown', onKeyDown);
  useCapture.setState({ progress: 0, stop: () => cancel('') });
  if (typeof document !== 'undefined' && document.hidden) {
    cancel('Turntable video stopped because you switched tabs.');
  }
  let show: (() => void) | undefined;
  let cam: THREE.Camera | undefined;
  let home: THREE.Vector3 | undefined;
  const chunks: Blob[] = [];
  let stream: MediaStream | undefined, recorder: MediaRecorder | undefined;
  try {
    studio.setShowGrid(false, { persist: false });
    usePosing.setState({ open: false });
    await frameOrStop();
    if (cancelled !== null) {
      if (cancelled) throw new Error(cancelled);
      return;
    }
    show = hideTools(scene);
    cam = camera();
    const target = orbit?.target.clone() ?? new THREE.Vector3(0, 0.9, 0);
    home = cam.position.clone();
    if (orbit) orbit.enabled = false;
    stream = gl.domElement.captureStream(60);
    recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 16_000_000 });
    recorder.ondataavailable = ({ data }) => { if (data.size) chunks.push(data); };
    const stopped = new Promise((resolve) => { recorder!.onstop = resolve; });
    recorder.start();
    const start = performance.now(), offset = home.clone().sub(target), up = new THREE.Vector3(0, 1, 0);
    for (let share = 0; share < 1; ) {
      await frameOrStop();
      if (cancelled !== null) break;
      share = Math.min(1, (performance.now() - start) / (seconds * 1000));
      cam.position.copy(offset).applyAxisAngle(up, share * Math.PI * 2).add(target);
      cam.lookAt(target);
      useCapture.setState({ progress: share });
      progress(share);
    }
    recorder.stop();
    await stopped;
    if (cancelled !== null) {
      if (cancelled) throw new Error(cancelled);
      return;
    }
  } finally {
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
    if (typeof window !== 'undefined') window.removeEventListener('keydown', onKeyDown);
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    for (const track of stream?.getTracks() ?? []) track.stop();
    show?.();
    if (cam && home) cam.position.copy(home);
    if (orbit) { orbit.enabled = true; orbit.update(); }
    studio.restoreGridPreference();
    usePosing.setState({ open });
  }
  download(new Blob(chunks, { type: type.split(';')[0] }), fileName(type.includes('mp4') ? 'mp4' : 'webm'));
}
