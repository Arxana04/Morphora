import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const { chromium } = require(path.join(root, 'styleguard/node_modules/playwright'));

const outDir = path.join(root, 'review/original/v1/evidence');
fs.mkdirSync(outDir, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.json': 'application/json',
  '.png': 'image/png',
};

const threeRoot = path.join(root, 'node_modules/three');

const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  html, body { margin: 0; padding: 0; background: #1e1d24; overflow: hidden; font-family: system-ui, sans-serif; }
  canvas { display: block; }
</style>
<script type="importmap">
{
  "imports": {
    "three": "/three/build/three.module.js",
    "three/addons/": "/three/examples/jsm/"
  }
}
</script>
</head>
<body>
<script type="module">
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

window.__ready = false;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x282630);

const hemi = new THREE.HemisphereLight(0xfff4eb, 0x3b3848, 1.35);
scene.add(hemi);
const key = new THREE.DirectionalLight(0xfff6ea, 1.9);
key.position.set(2.2, 3.2, 2.8);
scene.add(key);
const rim = new THREE.DirectionalLight(0xb8c8ff, 0.85);
rim.position.set(-2.4, 2.0, -2.5);
scene.add(rim);
const fill = new THREE.DirectionalLight(0xffead8, 0.65);
fill.position.set(-1.5, 1.4, 2.2);
scene.add(fill);

const floor = new THREE.Mesh(
  new THREE.CircleGeometry(1.4, 48),
  new THREE.MeshStandardMaterial({ color: 0x34313d, roughness: 0.95, metalness: 0.0 })
);
floor.rotation.x = -Math.PI / 2;
floor.position.y = 0.0;
floor.name = 'STUDIO_FLOOR';
scene.add(floor);

const grid = new THREE.GridHelper(2.0, 16, 0x4e4a5c, 0x3f3c4a);
grid.position.y = 0.001;
grid.name = 'STUDIO_GRID';
scene.add(grid);

const loader = new GLTFLoader();
let activeRoot = null;
const restQuats = new Map();
const camera = new THREE.PerspectiveCamera(32, 1, 0.02, 20);

function setSize(w, h) {
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

window.__loadModel = async (url, showFloor = true) => {
  if (activeRoot) { scene.remove(activeRoot); activeRoot = null; }
  restQuats.clear();
  floor.visible = showFloor;
  grid.visible = showFloor;
  const gltf = await loader.loadAsync(url);
  activeRoot = gltf.scene;
  activeRoot.traverse((obj) => {
    if (obj.isBone) restQuats.set(obj, obj.quaternion.clone());
  });
  scene.add(activeRoot);
  return { ok: true };
};

window.__setCamera = (pos, target, fov = 32) => {
  camera.fov = fov;
  camera.position.set(pos[0], pos[1], pos[2]);
  camera.lookAt(target[0], target[1], target[2]);
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);
};

window.__poseBones = (rotations) => {
  if (!activeRoot) return;
  activeRoot.traverse((obj) => {
    if (obj.isBone && rotations[obj.name]) {
      const [rx, ry, rz] = rotations[obj.name];
      const base = restQuats.get(obj);
      const delta = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz));
      obj.quaternion.copy(base ? base.clone().multiply(delta) : delta);
    }
  });
  activeRoot.updateMatrixWorld(true);
};

window.__resetPose = () => {
  if (!activeRoot) return;
  activeRoot.traverse((obj) => {
    if (obj.isBone && restQuats.has(obj)) obj.quaternion.copy(restQuats.get(obj));
  });
  activeRoot.updateMatrixWorld(true);
};

window.__renderSheet = async (url, views, tileW, tileH, cols, showFloor = true) => {
  await window.__loadModel(url, showFloor);
  setSize(tileW, tileH);
  const rows = Math.ceil(views.length / cols);
  const sheet = document.createElement('canvas');
  sheet.width = cols * tileW;
  sheet.height = rows * tileH;
  const ctx = sheet.getContext('2d');
  ctx.fillStyle = '#1d1b22';
  ctx.fillRect(0, 0, sheet.width, sheet.height);

  for (let i = 0; i < views.length; i++) {
    const v = views[i];
    window.__resetPose();
    if (v.pose) window.__poseBones(v.pose);
    window.__setCamera(v.pos, v.target, v.fov || 30);
    const col = i % cols;
    const row = Math.floor(i / cols);
    ctx.drawImage(renderer.domElement, col * tileW, row * tileH, tileW, tileH);
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.strokeRect(col * tileW, row * tileH, tileW, tileH);
    if (v.label) {
      ctx.fillStyle = 'rgba(18,16,22,0.78)';
      ctx.fillRect(col * tileW + 8, row * tileH + 8, ctx.measureText(v.label).width + 20, 26);
      ctx.fillStyle = '#f2ece6';
      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.fillText(v.label, col * tileW + 16, row * tileH + 26);
    }
  }
  return sheet.toDataURL('image/png');
};

window.__renderMultiAssetSheet = async (items, tileW, tileH, cols) => {
  setSize(tileW, tileH);
  const rows = Math.ceil(items.length / cols);
  const sheet = document.createElement('canvas');
  sheet.width = cols * tileW;
  sheet.height = rows * tileH;
  const ctx = sheet.getContext('2d');
  ctx.fillStyle = '#1d1b22';
  ctx.fillRect(0, 0, sheet.width, sheet.height);

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    await window.__loadModel(item.url, false);
    // Compute mesh bounding box cleanly
    const box = new THREE.Box3().setFromObject(activeRoot);
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(size);
    const maxDim = Math.max(size.x, size.y, size.z, 0.08);
    const dist = maxDim * 2.15;
    const angle = item.angle ?? 0.55;
    const elev = item.elev ?? 0.22;
    const cx = center.x + Math.sin(angle) * Math.cos(elev) * dist;
    const cy = center.y + Math.sin(elev) * dist;
    const cz = center.z + Math.cos(angle) * Math.cos(elev) * dist;
    window.__setCamera([cx, cy, cz], [center.x, center.y, center.z], 30);

    const col = i % cols;
    const row = Math.floor(i / cols);
    ctx.drawImage(renderer.domElement, col * tileW, row * tileH, tileW, tileH);
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.strokeRect(col * tileW, row * tileH, tileW, tileH);
    ctx.fillStyle = 'rgba(18,16,22,0.8)';
    ctx.fillRect(col * tileW + 8, row * tileH + 8, Math.max(120, ctx.measureText(item.label).width + 18), 24);
    ctx.fillStyle = '#f2ece6';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillText(item.label, col * tileW + 15, row * tileH + 24);
  }
  return sheet.toDataURL('image/png');
};

window.__ready = true;
</script>
</body>
</html>`;

const server = http.createServer((req, res) => {
  const rawPath = (req.url || '/').split('?')[0];
  let urlPath;
  try {
    urlPath = decodeURIComponent(rawPath);
  } catch {
    res.writeHead(400);
    res.end('Bad request');
    return;
  }
  if (urlPath === '/' || urlPath === '/index.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
    return;
  }
  const isThree = urlPath.startsWith('/three/');
  const allowedRoot = path.resolve(isThree ? threeRoot : root);
  const rel = (isThree ? urlPath.slice('/three/'.length) : urlPath).replace(/^\/+/, '');
  if (!rel || rel.includes('\0') || rel.includes('\\') || rel.split('/').includes('..')) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  const filePath = path.resolve(allowedRoot, rel);
  if (!filePath.startsWith(allowedRoot + path.sep)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  let realPath;
  try {
    realPath = fs.realpathSync(filePath);
  } catch {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  const realRoot = fs.realpathSync(allowedRoot);
  if (!realPath.startsWith(realRoot + path.sep) || !fs.statSync(realPath).isFile()) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  const ext = path.extname(realPath);
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(realPath).pipe(res);
});

async function saveDataUrl(dataUrl, filename) {
  const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
  fs.writeFileSync(path.join(outDir, filename), Buffer.from(base64, 'base64'));
  console.log('  saved', path.join('review/original/v1/evidence', filename));
}

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const baseUrl = `http://127.0.0.1:${port}`;

const browser = await chromium.launch({
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});

try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  page.on('console', (m) => { if (m.type() === 'error') console.error('[browser]', m.text()); });
  await page.goto(baseUrl, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__ready === true, { timeout: 20000 });

  // Sheet A — Six-angle full-body
  const sixViews = [
    { label: '1. Front',          pos: [0.0, 0.88, 2.95],   target: [0.0, 0.78, 0.0], fov: 33 },
    { label: '2. Right 3/4',      pos: [-2.05, 0.90, 2.15], target: [0.0, 0.78, 0.0], fov: 33 },
    { label: '3. Right Profile',  pos: [-2.95, 0.88, 0.0],  target: [0.0, 0.78, 0.0], fov: 33 },
    { label: '4. Rear',           pos: [0.0, 0.90, -2.95],  target: [0.0, 0.78, 0.0], fov: 33 },
    { label: '5. Left Profile',   pos: [2.95, 0.88, 0.0],   target: [0.0, 0.78, 0.0], fov: 33 },
    { label: '6. Left 3/4',       pos: [2.05, 0.90, 2.15],  target: [0.0, 0.78, 0.0], fov: 33 },
  ];
  console.log('Rendering Sheet A (Six-angle full-body)...');
  const sheetA = await page.evaluate((v) => window.__renderSheet('/review/original/v1/gaby_v1.glb', v, 420, 560, 3, true), sixViews);
  await saveDataUrl(sheetA, 'sheet_a_six_angle.png');

  // Sheet B — Facial identity, hair, goggles
  const faceViews = [
    { label: 'Front Close-up',    pos: [0.0, 1.40, 0.62],   target: [0.0, 1.38, 0.0], fov: 30 },
    { label: '3/4 Close-up',      pos: [0.36, 1.42, 0.50],  target: [0.0, 1.38, 0.0], fov: 30 },
    { label: 'Left Profile',      pos: [0.62, 1.40, 0.0],   target: [0.0, 1.38, 0.0], fov: 30 },
    { label: 'Rear Hair + Tie',   pos: [0.0, 1.42, -0.62],  target: [0.0, 1.38, 0.0], fov: 30 },
    { label: 'Goggles Top/Crown', pos: [0.22, 1.66, 0.48],  target: [0.0, 1.42, 0.0], fov: 30 },
    { label: 'Studio Distance',   pos: [0.0, 0.92, 3.60],   target: [0.0, 0.78, 0.0], fov: 32 },
  ];
  console.log('Rendering Sheet B (Facial identity & hair)...');
  const sheetB = await page.evaluate((v) => window.__renderSheet('/review/original/v1/gaby_v1.glb', v, 420, 420, 3, false), faceViews);
  await saveDataUrl(sheetB, 'sheet_b_face_hair.png');

  // Sheet C — Standalone modular wardrobe assets
  const wardrobeItems = [
    { label: 'hair_gaby_half_tied_v1',       url: '/assets/hair/hair_gaby_half_tied_v1.glb',            angle: 0.55 },
    { label: 'accessory_gaby_goggles_v1',    url: '/assets/gaby/accessory_gaby_goggles_v1.glb',         angle: 0.35, elev: 0.35 },
    { label: 'accessory_gaby_choker_v1',     url: '/assets/gaby/accessory_gaby_choker_v1.glb',          angle: 0.40, elev: 0.25 },
    { label: 'upper_gaby_crop_tank_v1',      url: '/assets/gaby/upper_gaby_crop_tank_v1.glb',           angle: 0.45 },
    { label: 'upper_gaby_oversized_jacket_v1', url: '/assets/gaby/upper_gaby_oversized_jacket_v1.glb',  angle: 0.45 },
    { label: 'accessory_gaby_wristband_v1',  url: '/assets/gaby/accessory_gaby_wristband_v1.glb',       angle: 0.30, elev: 0.30 },
    { label: 'lower_gaby_wide_trousers_v1',  url: '/assets/gaby/lower_gaby_wide_trousers_v1.glb',       angle: 0.45 },
    { label: 'accessory_gaby_utility_belt_v1', url: '/assets/gaby/accessory_gaby_utility_belt_v1.glb',  angle: 0.30, elev: 0.30 },
    { label: 'accessory_gaby_thigh_tool_pouch_v1', url: '/assets/gaby/accessory_gaby_thigh_tool_pouch_v1.glb', angle: -1.10 },
    { label: 'tool_gaby_wrench_v1',          url: '/assets/gaby/tool_gaby_wrench_v1.glb',               angle: -1.20 },
    { label: 'footwear_gaby_chunky_boots_v1', url: '/assets/gaby/footwear_gaby_chunky_boots_v1.glb',    angle: 0.65, elev: 0.22 },
  ];
  console.log('Rendering Sheet C (Standalone wardrobe assets)...');
  const sheetC = await page.evaluate((items) => window.__renderMultiAssetSheet(items, 360, 320, 4), wardrobeItems);
  await saveDataUrl(sheetC, 'sheet_c_wardrobe_assets.png');

  // Sheet D — Technical inspection (layering, asymmetry, pouch/wrench, boots, posed deformation)
  const techViews = [
    { label: 'Shoulder Asymmetry (Front)', pos: [0.0, 1.24, 1.05],  target: [0.0, 1.12, 0.0], fov: 32 },
    { label: 'Shoulder Asymmetry (Back)',  pos: [0.0, 1.24, -1.05], target: [0.0, 1.10, 0.0], fov: 32 },
    { label: 'Thigh Pouch + Wrench',       pos: [-0.72, 0.72, 0.48], target: [-0.14, 0.70, 0.0], fov: 30 },
    { label: 'Boot Soles & Ground',        pos: [0.42, 0.16, 0.72], target: [0.0, 0.10, 0.05], fov: 32 },
    {
      label: 'Pose: Arm Raise + Turn',
      pos: [0.95, 1.00, 2.55],
      target: [0.0, 0.80, 0.0],
      fov: 34,
      pose: {
        LeftUpperArm: [0.0, 0.0, 0.65],
        LeftLowerArm: [-0.35, 0.0, 0.30],
        RightUpperArm: [-0.25, 0.0, -0.25],
        RightLowerArm: [-0.65, 0.0, 0.0],
        Spine: [0.0, 0.15, 0.0],
      },
    },
    {
      label: 'Pose: Stride / Crouch Check',
      pos: [-1.85, 0.85, 2.15],
      target: [0.0, 0.72, 0.0],
      fov: 34,
      pose: {
        LeftUpperLeg: [-0.48, 0.0, 0.04],
        LeftLowerLeg: [0.55, 0.0, 0.0],
        RightUpperLeg: [0.32, 0.0, -0.04],
        RightLowerLeg: [0.22, 0.0, 0.0],
        Spine: [0.10, 0.0, 0.0],
      },
    },
  ];
  console.log('Rendering Sheet D (Technical & pose inspection)...');
  const sheetD = await page.evaluate((v) => window.__renderSheet('/review/original/v1/gaby_v1.glb', v, 420, 420, 3, true), techViews);
  await saveDataUrl(sheetD, 'sheet_d_technical.png');
} finally {
  await browser.close();
  server.close();
}
