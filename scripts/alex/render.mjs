import { chromium } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const three = dirname(createRequire(import.meta.url).resolve('three'));
const dir = new URL('../../review/alex-v2/', import.meta.url);
const browser = await chromium.launch({
  args:
    process.platform === 'darwin'
      ? ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist']
      : ['--enable-unsafe-swiftshader'],
});

try {
  const page = await browser.newPage();
  page.on('console', (m) => console.log(m.text().slice(0, 180)));
  await page.route('http://studio.local/**', async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === '/') {
      return route.fulfill({
        contentType: 'text/html',
        body: '<script type="importmap">{"imports":{"three":"/build/three.module.js"}}</script>',
      });
    }
    if (pathname.endsWith('.json')) {
      return route.fulfill({
        contentType: 'application/json',
        body: await readFile(new URL(pathname.slice(1), dir)),
      });
    }
    if (pathname === '/oldtee.glb')
      return route.fulfill({
        body: await readFile('assets/clothing/male/crew_tee.glb'),
      });
    if (pathname.endsWith('.glb')) {
      return route.fulfill({
        body: await readFile(new URL(pathname.slice(1), dir)),
      });
    }
    return route.fulfill({
      contentType: 'text/javascript',
      body: await readFile(join(three, '..', pathname)),
    });
  });
  await page.goto('http://studio.local/');
  await page.exposeFunction('save', async (name, url) =>
    writeFile(
      new URL(name + '.png', dir),
      Buffer.from(url.split(',')[1], 'base64'),
    ),
  );

  await page.evaluate(async (option) => {
    const T = await import('three');
    const { GLTFLoader } = await import('/examples/jsm/loaders/GLTFLoader.js');
    const load = async (name) =>
      (await new GLTFLoader().loadAsync('/' + name + '.glb')).scene;
    const [old, body, tee, shorts, oldtee] = await Promise.all([
      load('alex-v1'),
      load('male_base_v2'),
      load('crew_tee'),
      load('shorts'),
      load('oldtee'),
    ]);
    const proxies = await (await fetch('/collision_proxies.json')).json();

    const scene = new T.Scene();
    const renderer = new T.WebGLRenderer({ antialias: true });
    scene.background = new T.Color(0xe6ebf1);
    scene.add(new T.HemisphereLight(0xfffaff, 0xede4f4, 1.65));
    for (const [x, y, z, i] of [
      [-3, 5, 4, 2.1],
      [2, 1, -3, 1.4],
    ]) {
      const l = new T.DirectionalLight(0xffffff, i);
      l.position.set(x, y, z);
      scene.add(l);
    }

    const group = new T.Group();
    scene.add(group);
    const cam = new T.OrthographicCamera(-0.35, 0.35, 0.88, -0.88, 0.01, 10);
    cam.position.set(0, 0.82, 3);

    const materials = new Map();
    const origColors = new Map();
    for (const object of [old, body, tee, shorts, oldtee]) {
      object.traverse((m) => {
        if (m.isMesh) {
          materials.set(m, m.material);
          if (m.geometry.attributes.color)
            origColors.set(m, m.geometry.attributes.color.clone());
        }
      });
    }

    // Bind modular garments to body's skeleton for posed/morph renders
    let bodyMesh;
    body.traverse((m) => {
      if (m.isSkinnedMesh && !bodyMesh) bodyMesh = m;
    });
    const boneByName = new Map(bodyMesh.skeleton.bones.map((b) => [b.name, b]));
    for (const garment of [tee, shorts]) {
      garment.traverse((m) => {
        if (m.isSkinnedMesh) {
          m.bind(bodyMesh.skeleton, new T.Matrix4());
        }
      });
    }

    function applyClayOrMode(mode) {
      for (const [m, original] of materials) {
        m.material = original;
        if (origColors.has(m)) {
          m.geometry.setAttribute('color', origColors.get(m));
        }
        if (mode === 'weight') {
          const skinIdx = m.geometry.attributes.skinIndex;
          const skinWgt = m.geometry.attributes.skinWeight;
          if (skinIdx && skinWgt) {
            const cols = new Float32Array(skinIdx.count * 3);
            const palette = [
              [0.55, 0.55, 0.65],
              [0.95, 0.35, 0.35],
              [0.95, 0.65, 0.25],
              [0.95, 0.9, 0.25],
              [0.35, 0.85, 0.45],
              [0.25, 0.75, 0.95],
              [0.45, 0.45, 0.95],
              [0.85, 0.35, 0.9],
            ];
            for (let vi = 0; vi < skinIdx.count; vi++) {
              let r = 0,
                g = 0,
                b = 0;
              for (let k = 0; k < 4; k++) {
                const j = skinIdx.array[4 * vi + k];
                const w = skinWgt.array[4 * vi + k];
                const c = palette[j % palette.length];
                r += c[0] * w;
                g += c[1] * w;
                b += c[2] * w;
              }
              cols[3 * vi] = r;
              cols[3 * vi + 1] = g;
              cols[3 * vi + 2] = b;
            }
            m.geometry.setAttribute('color', new T.BufferAttribute(cols, 3));
            m.material = new T.MeshStandardMaterial({
              vertexColors: true,
              roughness: 0.7,
              side: T.DoubleSide,
            });
          } else {
            m.material = new T.MeshStandardMaterial({
              color: 0x6b7280,
              roughness: 0.7,
              side: T.DoubleSide,
            });
          }
        } else if (
          ['fit', 'wire', 'clay', 'rig', 'proxies', 'landmarks'].includes(mode)
        ) {
          m.material = new T.MeshStandardMaterial({
            color:
              original.name === 'mat_outfit_shorts'
                ? 0x465466
                : original.name === 'mat_hair_alex'
                  ? 0x9aa3b2
                  : 0xb5bfcc,
            side: T.DoubleSide,
            wireframe: mode === 'wire',
            transparent:
              mode === 'proxies' || mode === 'rig' || mode === 'landmarks',
            opacity:
              mode === 'proxies' || mode === 'rig' || mode === 'landmarks'
                ? 0.55
                : 1.0,
          });
        }
      }
    }

    async function sheet(name, views, w = 352, h = 880) {
      const canvas = document.createElement('canvas');
      canvas.width = w * views.length;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      renderer.setSize(w, h);
      for (const [
        i,
        [angle, mode = '', before = false, morphs = null, pose = null],
      ] of views.entries()) {
        group.clear();
        group.add(before ? old : body);
        if (!before) group.add(shorts);
        if (!mode || mode === 'guides') group.add(before ? oldtee : tee);
        group.rotation.y = (angle * Math.PI) / 180;

        // Reset morphs & bones
        const targets = [bodyMesh];
        for (const g of [tee, shorts])
          g.traverse((m) => {
            if (m.isSkinnedMesh) targets.push(m);
          });
        for (const m of targets) {
          if (m.morphTargetInfluences) m.morphTargetInfluences.fill(0);
        }
        for (const b of bodyMesh.skeleton.bones) {
          b.rotation.set(0, 0, 0);
        }
        if (morphs) {
          for (const m of targets) {
            for (const [k, v] of Object.entries(morphs)) {
              const idx = m.morphTargetDictionary?.[k];
              if (typeof idx === 'number') m.morphTargetInfluences[idx] = v;
            }
          }
        }
        if (pose) {
          for (const [bName, rot] of Object.entries(pose)) {
            boneByName.get(bName)?.rotation.set(...rot);
          }
        }

        // Helpers
        let helper = null;
        if (mode === 'rig') {
          helper = new T.SkeletonHelper(before ? old : body);
          helper.material.depthTest = false;
          helper.renderOrder = 5;
          group.add(helper);
        } else if (mode === 'proxies') {
          helper = new T.Group();
          const pMat = new T.MeshBasicMaterial({
            color: 0x10b981,
            wireframe: true,
          });
          for (const cap of proxies.capsules) {
            const a = new T.Vector3(...cap.a).multiplyScalar(0.001);
            const b = new T.Vector3(...cap.b).multiplyScalar(0.001);
            const len = a.distanceTo(b);
            const geo = new T.CapsuleGeometry(cap.radius * 0.001, len, 6, 12);
            const mesh = new T.Mesh(geo, pMat);
            mesh.position.copy(a).lerp(b, 0.5);
            const dir = b.clone().sub(a).normalize();
            mesh.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir);
            helper.add(mesh);
          }
          group.add(helper);
        } else if (mode === 'landmarks') {
          helper = new T.Group();
          const sGeo = new T.SphereGeometry(0.011, 12, 12);
          const sMat = new T.MeshBasicMaterial({
            color: 0x097a64,
            depthTest: false,
          });
          group.updateMatrixWorld(true);
          for (const b of bodyMesh.skeleton.bones) {
            if (
              !/^(Root|Hips|Spine|Chest|UpperChest|Neck|Head|Left|Right)/.test(
                b.name,
              )
            )
              continue;
            const dot = new T.Mesh(sGeo, sMat);
            group.worldToLocal(b.getWorldPosition(dot.position));
            helper.add(dot);
          }
          group.add(helper);
        } else if (mode === 'guides') {
          helper = new T.Group();
          const top = 1.57693;
          const headH = 0.2292;
          const lMat = new T.LineBasicMaterial({ color: 0xef4444 });
          for (let hIdx = 0; hIdx <= 7.5; hIdx += 0.5) {
            const y = top - hIdx * headH;
            if (y < -0.02) continue;
            const pts = [
              new T.Vector3(-0.28, y, 0.22),
              new T.Vector3(0.28, y, 0.22),
            ];
            helper.add(
              new T.Line(new T.BufferGeometry().setFromPoints(pts), lMat),
            );
          }
          group.add(helper);
        }

        applyClayOrMode(mode);
        renderer.render(scene, cam);
        ctx.drawImage(renderer.domElement, i * w, 0);
        if (helper) group.remove(helper);
      }
      await window.save(name, canvas.toDataURL());
    }

    if (!option || option === '--details') {
      const crop = async (name, center, eye, extent, views) => {
        cam.position.fromArray(eye);
        cam.lookAt(...center);
        cam.left = cam.bottom = -extent;
        cam.top = cam.right = extent;
        cam.updateProjectionMatrix();
        await sheet(name, views, 512, 512);
      };
      await crop('portrait', [0, 1.49, 0], [0, 1.49, 3], 0.174, [
        [0, '', true],
        [0],
        [-42],
      ]);
      const fingers = ['Index', 'Middle', 'Ring', 'Little', 'Thumb'];
      const curl = (amount, point = false) =>
        Object.fromEntries(
          fingers.flatMap((f) =>
            [0, 1, 2].map((j) => [
              'L' + f + j,
              [
                0,
                0,
                f === 'Thumb' ? -0.35 : point && f === 'Index' ? 0 : -amount,
              ],
            ]),
          ),
        );
      await crop('hands', [0.231, 0.696, 0], [2.7, 0.77, 0.28], 0.105, [
        [0, 'fit'],
        [0, 'fit', false, null, curl(0.65)],
        [0, 'fit', false, null, curl(1.05)],
        [0, 'fit', false, null, curl(1.05, true)],
      ]);
      await crop('feet', [0.076, 0.052, 0.072], [1.9, 1.45, 2.2], 0.15, [
        [0, 'fit'],
        [0, 'wire'],
        [0, 'fit', false, null, { LeftToes: [-0.42, 0, 0] }],
      ]);
      if (option === '--details') return;
      cam.position.set(0, 0.82, 3);
      cam.rotation.set(0, 0, 0);
      cam.left = -0.35;
      cam.right = 0.35;
      cam.top = 0.88;
      cam.bottom = -0.88;
      cam.updateProjectionMatrix();
    }
    if (option !== '--poses') {
      await sheet('check', [
        [0, '', true],
        [0],
        [0, 'fit'],
        [-90, 'fit'],
        [180, 'fit'],
      ]);
      if (option === '--quick') return;
      await sheet(
        'six-views',
        [0, -45, -90, 180, 90, 45].map((a) => [a]),
        528,
        1320,
      );
      await sheet(
        'technical-views',
        ['wire', 'rig', 'landmarks', 'proxies', 'weight', 'guides'].map((m) => [
          0,
          m,
        ]),
        400,
        1000,
      );
      await sheet(
        'comparison',
        ['', 'wire', 'rig'].flatMap((m) => [
          [0, m, true],
          [0, m],
        ]),
        400,
        1000,
      );
      await sheet(
        'neutral',
        [0, -45, -90, 180, 90, 45].map((a) => [a, 'fit']),
        400,
        1000,
      );
    }
    cam.left = -0.8;
    cam.right = 0.8;
    cam.top = 1.03;
    cam.bottom = -1.03;
    cam.position.y = 0.98;
    cam.updateProjectionMatrix();
    await sheet(
      'poses',
      [
        [
          0,
          '',
          false,
          null,
          { Head: [0, 0.45, 0], LeftLowerArm: [-1.15, 0, 0] },
        ],
        [
          -50,
          '',
          false,
          null,
          {
            Spine: [0, 0.38, 0],
            LeftUpperArm: [0, 0, 2.5],
            RightUpperArm: [0, 0, -2.5],
          },
        ],
        [
          -80,
          '',
          false,
          null,
          {
            LeftUpperLeg: [-1.1, 0, 0],
            RightUpperLeg: [-1.1, 0, 0],
            LeftLowerLeg: [1.5, 0, 0],
            RightLowerLeg: [1.5, 0, 0],
            Spine: [0.35, 0, 0],
          },
        ],
      ],
      780,
      1000,
    );
  }, process.argv[2]);
} finally {
  await browser.close();
}
