import * as T from 'three';

// Identical fixture for the Studio assembly and external production build.
export function reviewer() {
  const scene = new T.Scene(),
    renderer = new T.WebGLRenderer({ antialias: true });
  renderer.setSize(1024, 1024);
  scene.background = new T.Color(0x242739);
  const key = new T.DirectionalLight(0xffffff, 2);
  key.position.set(3, 5, 4);
  scene.add(key, new T.HemisphereLight(0xffffff, 0xcad5ff, 1.6));
  const frames: Record<string, string> = {};
  function capture(root: T.Object3D, pose = '') {
    const parent = root.parent;
    scene.add(root);
    for (const [name, degrees] of Object.entries(
      pose
        ? { [pose]: pose === 'reset' ? 0 : 25 }
        : { front: 0, back: 180, left: 90, right: -90, left34: 45, right34: -45, face: 0 },
    )) {
      const close = name === 'face',
        y = close ? 1.53 : 0.85,
        r = close ? 0.85 : 3.65;
      const camera = new T.PerspectiveCamera(30, 1, 0.01, 20);
      const angle = T.MathUtils.degToRad(degrees);
      camera.position.set(r * Math.sin(angle), y, r * Math.cos(angle));
      camera.lookAt(0, y, 0);
      renderer.render(scene, camera);
      frames[name] = renderer.domElement.toDataURL();
    }
    root.removeFromParent();
    parent?.add(root);
  }
  return {
    capture,
    frames,
    dispose() {
      renderer.dispose();
    },
  };
}
