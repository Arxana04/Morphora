/**
 * Render Phase 1 Anya Base Mesh orthographic views, three-quarter views, quad wireframes,
 * close-ups (head/neck, torso/hip, hands/feet), and before/after comparisons against existing Anya.
 */
import { chromium } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const three = dirname(createRequire(import.meta.url).resolve('three'));
const dir = new URL('../../review/anya-phase1/', import.meta.url);
const rootDir = new URL('../../', import.meta.url);

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage();
  await page.route('http://phase1.local/**', async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === '/') {
      return route.fulfill({
        contentType: 'text/html',
        body: '<script type="importmap">{"imports":{"three":"/build/three.module.js"}}</script>',
      });
    }
    if (pathname.startsWith('/review/')) {
      return route.fulfill({ body: await readFile(new URL(pathname.slice(1), rootDir)) });
    }
    if (pathname.endsWith('.json')) {
      return route.fulfill({ contentType: 'application/json', body: await readFile(new URL(pathname.slice(1), dir)) });
    }
    if (pathname.endsWith('.glb')) {
      return route.fulfill({ body: await readFile(new URL(pathname.slice(1), dir)) });
    }
    return route.fulfill({ contentType: 'text/javascript', body: await readFile(join(three, '..', pathname)) });
  });

  await page.goto('http://phase1.local/');
  await page.exposeFunction('save', async (name, url) =>
    writeFile(new URL(name + '.png', dir), Buffer.from(url.split(',')[1], 'base64')),
  );

  await page.evaluate(async () => {
    const T = await import('three');
    const { GLTFLoader } = await import('/examples/jsm/loaders/GLTFLoader.js');
    const loader = new GLTFLoader();

    const base = (await loader.loadAsync('/anya_phase1_base.glb')).scene;
    const before = (await loader.loadAsync('/anya_phase1_before.glb')).scene;
    const anyaV2 = (await loader.loadAsync('/review/anya-v2/female_base_v2.glb')).scene;
    const wire = await (await fetch('/wireframe.json')).json();

    const clayMat = new T.MeshStandardMaterial({
      color: 0x94979e,
      roughness: 0.66,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    for (const obj of [base, before]) {
      obj.traverse((m) => {
        if (m.isMesh) m.material = clayMat;
      });
    }

    const wireGeo = new T.BufferGeometry();
    wireGeo.setAttribute('position', new T.Float32BufferAttribute(wire.edges, 3));
    const wireLines = new T.LineSegments(
      wireGeo,
      new T.LineBasicMaterial({ color: 0x1a1d24, transparent: true, opacity: 0.62 }),
    );

    const loopGeo = new T.BufferGeometry();
    loopGeo.setAttribute('position', new T.Float32BufferAttribute(wire.loops, 3));
    const loopLines = new T.LineSegments(
      loopGeo,
      new T.LineBasicMaterial({ color: 0xd61c7c, transparent: true, opacity: 0.92 }),
    );

    const scene = new T.Scene();
    scene.background = new T.Color(0x282b31);
    scene.add(new T.HemisphereLight(0xf6f8ff, 0x3b3f47, 1.35));
    for (const [x, y, z, i] of [
      [-2.5, 4.5, 4.0, 1.9],
      [3.0, 2.0, 2.5, 0.9],
      [1.5, 2.5, -4.0, 1.2],
    ]) {
      const l = new T.DirectionalLight(0xffffff, i);
      l.position.set(x, y, z);
      scene.add(l);
    }

    const holder = new T.Group();
    scene.add(holder);
    const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });

    async function renderSheet(name, w, h, panels, orthoH = 1.72, bg = 0x2a2d34) {
      scene.background = new T.Color(bg);
      const colW = Math.floor(w / panels.length);
      renderer.setSize(w, h);
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#' + bg.toString(16).padStart(6, '0');
      ctx.fillRect(0, 0, w, h);

      for (let i = 0; i < panels.length; i++) {
        const p = panels[i];
        holder.clear();
        holder.add(p.obj);
        if (p.wire) holder.add(wireLines);
        if (p.loops) holder.add(loopLines);
        holder.rotation.set(0, p.yaw ?? 0, 0);
        holder.position.set(0, p.offsetY ?? 0, 0);

        const aspect = colW / h;
        let cam;
        if (p.persp) {
          cam = new T.PerspectiveCamera(28, aspect, 0.01, 20);
          const cy = p.centerY ?? 0.78;
          cam.position.set(p.camX ?? 0, cy + (p.camYOff ?? 0.12), p.camZ ?? 3.15);
          cam.lookAt(p.targetX ?? (p.camX ?? 0), cy, p.targetZ ?? 0);
        } else {
          const halfH = (p.orthoH ?? orthoH) * 0.5;
          cam = new T.OrthographicCamera(-halfH * aspect, halfH * aspect, halfH, -halfH, 0.01, 20);
          const cy = p.centerY ?? 0.78;
          cam.position.set(p.camX ?? 0, cy + (p.camYOff ?? 0), p.camZ ?? 4);
          cam.lookAt(p.targetX ?? (p.camX ?? 0), cy, p.targetZ ?? 0);
        }

        renderer.render(scene, cam);
        ctx.drawImage(renderer.domElement, 0, 0, w, h, i * colW, 0, colW, h);

        if (p.label) {
          ctx.fillStyle = bg > 0x888888 ? 'rgba(20,24,30,0.85)' : 'rgba(235,240,248,0.92)';
          ctx.font = 'bold 15px -apple-system, BlinkMacSystemFont, sans-serif';
          ctx.fillText(p.label, i * colW + 14, 24);
        }
      }
      await window.save(name, canvas.toDataURL('image/png'));
    }

    // 1. Neutral Gray Clay Orthographic + 3/4 sheet (Front, 3/4 L, Side L, Back, 3/4 R)
    await renderSheet('orthographic-clay', 2700, 740, [
      { obj: base, yaw: 0, label: 'FRONT (0°)' },
      { obj: base, yaw: Math.PI / 4, label: 'FRONT 3/4 (-45°)' },
      { obj: base, yaw: Math.PI / 2, label: 'SIDE LEFT (-90°)' },
      { obj: base, yaw: Math.PI, label: 'BACK (180°)' },
      { obj: base, yaw: -Math.PI / 4, label: 'FRONT 3/4 (+45°)' },
    ], 1.78);

    // 2. Quad Wireframe + Anatomical Flow Guides sheet
    await renderSheet('wireframe-views', 2700, 740, [
      { obj: base, yaw: 0, wire: true, loops: true, label: 'WIREFRAME FRONT' },
      { obj: base, yaw: Math.PI / 4, wire: true, loops: true, label: 'WIREFRAME 3/4' },
      { obj: base, yaw: Math.PI / 2, wire: true, label: 'WIREFRAME SIDE' },
      { obj: base, yaw: Math.PI, wire: true, loops: true, label: 'WIREFRAME BACK' },
      { obj: base, yaw: -Math.PI / 2, wire: true, label: 'WIREFRAME RIGHT' },
    ], 1.78);

    // 3. Close-ups (Head Front, Head 3/4, Torso/Pelvis Front, Back Shoulder/Glute, Left Hand, Left Foot)
    await renderSheet('detail-closeups', 1920, 640, [
      { obj: base, yaw: 0, wire: true, centerY: 1.39, orthoH: 0.34, label: 'HEAD / FACE' },
      { obj: base, yaw: Math.PI / 5, wire: true, centerY: 1.39, orthoH: 0.34, label: 'HEAD 3/4' },
      { obj: base, yaw: 0, wire: true, loops: true, centerY: 0.99, orthoH: 0.56, label: 'TORSO / PELVIS' },
      { obj: base, yaw: Math.PI, wire: true, loops: true, centerY: 0.99, orthoH: 0.56, label: 'SCAPULA / GLUTES' },
      { obj: base, yaw: -0.35, wire: true, camX: 0.50, centerY: 0.87, orthoH: 0.25, label: 'LEFT HAND' },
      { obj: base, yaw: -0.65, wire: true, camX: -0.02, centerY: 0.055, orthoH: 0.27, label: 'LEFT FOOT & TOES' },
    ]);

    // 4. Side-by-side Comparison: Anya v2 (clay) vs Phase 1 Base (clay + wire) Front & Side
    anyaV2.traverse((m) => {
      if (m.isMesh) {
        if (m.name && m.name.toLowerCase().includes('hair')) m.visible = false;
        m.material = clayMat;
      }
    });
    await renderSheet('comparison', 2160, 740, [
      { obj: anyaV2, yaw: 0, label: 'ANYA V2 (FRONT)' },
      { obj: base, yaw: 0, wire: true, label: 'PHASE 1 BASE (FRONT)' },
      { obj: anyaV2, yaw: Math.PI / 2, label: 'ANYA V2 (SIDE)' },
      { obj: base, yaw: Math.PI / 2, wire: true, label: 'PHASE 1 BASE (SIDE)' },
    ], 1.78, 0xe6ebf1);

    // 5. Required Refinement Comparison & Close-up Deliverables (Section 13):
    // 5A. Full-body Front / Side / Back Orthographic + Three-Quarter Perspective (Clay)
    await renderSheet('refinement-fullbody', 2400, 740, [
      { obj: before, yaw: 0, label: 'BEFORE: FRONT (ORTHO)' },
      { obj: base, yaw: 0, label: 'REFINED: FRONT (ORTHO)' },
      { obj: base, yaw: Math.PI / 2, label: 'REFINED: SIDE (ORTHO)' },
      { obj: base, yaw: Math.PI, label: 'REFINED: BACK (ORTHO)' },
      { obj: base, yaw: Math.PI / 5, persp: true, camZ: 3.15, camYOff: 0.14, label: 'REFINED: 3/4 PERSPECTIVE' },
    ], 1.78, 0x262930);

    // 5B. Dedicated Close-Ups: Shoulders, Armpits, Waist & Hips, Ears (Side/3-4 Front/Back 3-4)
    await renderSheet('anatomy-closeups', 2520, 680, [
      { obj: base, yaw: 0, wire: true, centerY: 1.19, orthoH: 0.34, label: 'SHOULDERS & NECK' },
      { obj: base, yaw: -0.35, wire: true, camX: 0.14, centerY: 1.15, orthoH: 0.24, label: 'ARMPIT & DELTOID' },
      { obj: base, yaw: 0, wire: true, loops: true, centerY: 0.94, orthoH: 0.52, label: 'WAIST & HIPS' },
      { obj: base, yaw: Math.PI / 2, wire: true, camX: 0.01, centerY: 1.38, orthoH: 0.14, label: 'EAR (SIDE LEFT)' },
      { obj: base, yaw: -0.78, wire: true, camX: 0.03, centerY: 1.38, orthoH: 0.16, label: 'EAR (3/4 FRONT)' },
      { obj: base, yaw: -Math.PI + 0.65, wire: true, camX: -0.02, centerY: 1.38, orthoH: 0.16, label: 'EAR (BACK 3/4)' },
    ], 0.34, 0x262930);

    // 5C. Direct Before vs After Side-by-Side Comparison (Front, Side, Waist, Shoulders/Armpit, Ears)
    await renderSheet('refinement-comparison', 2800, 720, [
      { obj: before, yaw: 0, label: '1. BEFORE FRONT' },
      { obj: base, yaw: 0, label: '2. REFINED FRONT' },
      { obj: before, yaw: Math.PI / 2, label: '3. BEFORE SIDE' },
      { obj: base, yaw: Math.PI / 2, label: '4. REFINED SIDE' },
      { obj: before, yaw: 0, centerY: 1.18, orthoH: 0.32, label: '5. BEFORE SHOULDERS' },
      { obj: base, yaw: 0, wire: true, centerY: 1.18, orthoH: 0.32, label: '6. REFINED SHOULDERS' },
      { obj: before, yaw: Math.PI / 2, camX: 0.01, centerY: 1.38, orthoH: 0.14, label: '7. BEFORE EAR' },
      { obj: base, yaw: Math.PI / 2, wire: true, camX: 0.01, centerY: 1.38, orthoH: 0.14, label: '8. REFINED EAR' },
    ], 1.78, 0x262930);

    // Keep legacy waist-fix-comparison up to date too
    await renderSheet('waist-fix-comparison', 2800, 740, [
      { obj: before, yaw: 0, label: '1. ORIGINAL FRONT' },
      { obj: base, yaw: 0, wire: true, label: '2. CORRECTED FRONT' },
      { obj: before, yaw: Math.PI / 2, label: '3. ORIGINAL SIDE' },
      { obj: base, yaw: Math.PI / 2, wire: true, label: '4. CORRECTED SIDE' },
      { obj: base, yaw: Math.PI, wire: true, label: '5. CORRECTED BACK' },
      { obj: base, yaw: Math.PI / 4, wire: true, label: '6. CORRECTED 3/4' },
      { obj: base, yaw: 0, wire: true, loops: true, centerY: 0.94, orthoH: 0.56, label: '7. WAIST WIREFRAME' },
    ], 1.78, 0x262930);
  });
} finally {
  await browser.close();
}
