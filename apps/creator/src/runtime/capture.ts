import * as THREE from 'three';
import { getViewport } from '../agent/viewportHandle';
import { useCreatorStore } from '../store/useCreatorStore';
import { pauseBlinking, usePosing } from './posing';

export function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const fileName = (extension: string) =>
  `${useCreatorStore.getState().config.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'character'}.${extension}`;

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

export async function savePicture({ transparent = false } = {}): Promise<void> {
  const { gl, scene, camera } = viewport(), ratio = gl.getPixelRatio(), background = scene.background, alpha = gl.getClearAlpha();
  const studio = useCreatorStore.getState(), grid = studio.showGrid, { open } = usePosing.getState();
  studio.setShowGrid(false);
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
    studio.setShowGrid(grid);
    usePosing.setState({ open });
  }
  if (!blob) throw new Error('The picture could not be made.');
  download(blob, fileName('png'));
}

/** Films one turn around the character. */
export async function saveTurntable(seconds = 6, progress: (share: number) => void = () => {}): Promise<void> {
  const { gl, scene, camera, controls } = viewport();
  const type = ['video/mp4;codecs=avc1.640028', 'video/webm;codecs=vp9', 'video/webm'].find((t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t));
  if (!type) throw new Error('This browser cannot record video.');
  const studio = useCreatorStore.getState(), grid = studio.showGrid, orbit = controls(), { open } = usePosing.getState();
  studio.setShowGrid(false);
  usePosing.setState({ open: false });
  await frame();
  const show = hideTools(scene), cam = camera(), target = orbit?.target.clone() ?? new THREE.Vector3(0, 0.9, 0), home = cam.position.clone();
  if (orbit) orbit.enabled = false;
  const stream = gl.domElement.captureStream(60), chunks: Blob[] = [];
  const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 16_000_000 });
  recorder.ondataavailable = ({ data }) => { if (data.size) chunks.push(data); };
  const stopped = new Promise((resolve) => { recorder.onstop = resolve; });
  try {
    recorder.start();
    const start = performance.now(), offset = home.clone().sub(target), up = new THREE.Vector3(0, 1, 0);
    for (let share = 0; share < 1; ) {
      await frame();
      share = Math.min(1, (performance.now() - start) / (seconds * 1000));
      cam.position.copy(offset).applyAxisAngle(up, share * Math.PI * 2).add(target);
      cam.lookAt(target);
      progress(share);
    }
    recorder.stop();
    await stopped;
  } finally {
    if (recorder.state !== 'inactive') recorder.stop();
    for (const track of stream.getTracks()) track.stop();
    show();
    cam.position.copy(home);
    if (orbit) { orbit.enabled = true; orbit.update(); }
    studio.setShowGrid(grid);
    usePosing.setState({ open });
  }
  download(new Blob(chunks, { type: type.split(';')[0] }), fileName(type.includes('mp4') ? 'mp4' : 'webm'));
}
