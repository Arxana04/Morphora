import * as T from 'three';
import { MorphoraEngine } from '@morphora/engine';

const scene = new T.Scene();
const start = performance.now();
const engine = new MorphoraEngine({ scene });
const initMs = performance.now() - start;
if (location.search === '?test') {
  Object.assign(window, { engine, scene, initMs, review: async () => (await import('./views')).reviewer() });
} else {
  const renderer = new T.WebGLRenderer({ antialias: true });
  const camera = new T.PerspectiveCamera(32, innerWidth / innerHeight, 0.01, 50);
  camera.position.set(0, 0.85, 3.6);
  renderer.setSize(innerWidth, innerHeight);
  document.body.append(renderer.domElement);
  const key = new T.DirectionalLight(0xffffff, 2);
  key.position.set(3, 5, 4);
  scene.add(key, new T.HemisphereLight(0xffffff, 0xcad5ff, 1.6));
  const response = await fetch('/alex-v2.glb');
  if (!response.ok) throw Error('Add your exported alex-v2.glb to public/');
  const source = await response.arrayBuffer();
  const header = new DataView(source);
  const json = new TextDecoder().decode(new Uint8Array(source, 20, header.getUint32(12, true)));
  if (!json.includes('AlexComposedEyes') || !json.includes('body_male_alex_v2'))
    throw Error('Supply the current Studio Alex v2 export with the composed portrait');
  const actor = await engine.loadCharacter({ id: 'player', source });
  actor.playAnimation('Walk_Forward');
  let previous = performance.now();
  let frames = 0;
  renderer.setAnimationLoop((now) => {
    engine.update(Math.max(0, now - previous) / 1000);
    previous = now;
    renderer.render(scene, camera);
    if (frames < 3) renderer.domElement.dataset.frames = String(++frames);
  });
  addEventListener(
    'pagehide',
    () => {
      renderer.setAnimationLoop(null);
      engine.dispose();
      renderer.dispose();
    },
    { once: true },
  );
}
