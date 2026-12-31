import { chromium } from '@playwright/test';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { mkdtempSync, readFileSync, cpSync, writeFileSync, readdirSync, statSync, mkdirSync } from 'node:fs';
import { tmpdir, cpus, platform, arch } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { decode } = createRequire(new URL('../packages/character-runtime/package.json', import.meta.url))(
  'fast-png',
);

const cwd = mkdtempSync(join(tmpdir(), 'morphora-engine-'));
console.log(cwd);
const run = (cmd, ...args) => execFileSync(cmd, args, { cwd, encoding: 'utf8' });
const source = 'test-results/runtime/male/';
const out = 'test-results/engine/';
mkdirSync(out, { recursive: true });
for (const file of readdirSync('examples/threejs-engine-consumer')) {
  if (/\.(ts|json|html)$/.test(file)) cpSync('examples/threejs-engine-consumer/' + file, join(cwd, file));
}
execFileSync('pnpm', ['pack', '--pack-destination', cwd], { cwd: 'packages/engine' });
const tgz = readdirSync(cwd).find((f) => f.endsWith('.tgz'));
const files = run('tar', 'tzf', tgz).trim().split('\n');
assert(
  files.every((f) =>
    /^package\/(LICENSE|README.md|package.json|dist\/(index.d.ts|index.js|png-[\w-]+.js))$/.test(f),
  ),
);
assert(!run('tar', 'xOf', tgz, 'package/package.json').includes('workspace:'));
run('npm', 'install', '--ignore-scripts', '--no-audit', '--no-fund', './' + tgz);
const tree = run('npm', 'ls', '--all', '--omit=dev').split('\n').slice(1).join('\n');
cpSync(join(cwd, tgz), out + tgz);
assert.equal(run('npm', 'ls', 'three', '--parseable').trim().split('\n').length, 1);
assert(!/react|zustand|@character-studio/.test(tree));
run('node_modules/.bin/tsc');
run('npm', 'run', 'build');
const dist = join(cwd, 'dist');
const scripts = readdirSync(join(dist, 'assets')).map((f) => readFileSync(join(dist, 'assets', f)));
const metrics = {
  cpu: cpus()[0].model,
  platform: platform() + ' ' + arch(),
  files,
  tree,
  packed: statSync(join(cwd, tgz)).size,
  js: scripts.reduce((n, b) => n + b.length, 0),
  gzip: scripts.reduce((n, b) => n + gzipSync(b).length, 0),
};
const browser = await chromium.launch({
  args: ['--enable-unsafe-swiftshader', '--enable-precise-memory-info'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } });
  const requests = [],
    errors = [];
  page.on('pageerror', (e) => {
    errors.push(String(e));
    console.error(e);
  });
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    requests.push(url.pathname);
    if (
      url.origin !== 'https://game.test' ||
      !/^\/(assets\/[\w.-]+\.js|(?:alex|anya)-v2\.glb)?$/.test(url.pathname)
    )
      return route.abort();
    return route.fulfill({ path: join(dist, url.pathname === '/' ? 'index.html' : url.pathname) });
  });
  await page.goto('https://game.test/?test');
  await page.waitForFunction(() => window.engine);
  assert(requests.every((f) => f === '/' || f.endsWith('.js')));
  metrics.bootstrap = requests.slice();
  metrics.browser = browser.version();
  metrics.empty = await page.evaluate(() => ({ initMs: window.initMs, ...window.engine.diagnostics() }));
  const character = readFileSync(source + 'character.glb');
  const manifest = JSON.parse(readFileSync(source + 'manifest.json'));
  assert.equal(manifest.character.body.id, 'body_male_alex_v2');
  assert.equal(manifest.character.assetVersion, '2.0.0');
  assert(character.subarray(20, 20 + character.readUInt32LE(12)).includes('AlexComposedEyes'));
  cpSync(source + 'character.glb', join(dist, 'alex-v2.glb'));
  const hash = createHash('sha256')
    .update(readFileSync(source + 'character.glb'))
    .digest('hex');
  assert.equal(hash, JSON.parse(readFileSync(source + 'manifest.json')).files['character.glb']);
  const { frames, ...results } = await page.evaluate(async (sha256) => {
    const { engine: e, scene } = window;
    function check(ok, why) {
      if (!ok) throw Error(why);
    }
    const opts = { id: 'player', version: '2.0.0' };
    e.register({
      ...opts,
      type: 'character',
      source: '/alex-v2.glb',
      sha256,
      rigVersion: 'humanoid_v1',
      dependencies: ['body_male_alex_v2'],
    });
    const samples = [];
    const t0 = performance.now();
    const engines = Array.from({ length: 10000 }, () => new e.constructor({ scene }));
    const meanInitMs = (performance.now() - t0) / engines.length;
    engines.forEach((engine) => engine.dispose());
    for (const count of [1, 5, 10, 25]) {
      const start = performance.now();
      const actors = await Promise.all(Array.from({ length: count }, () => e.loadCharacter(opts)));
      const loadMs = performance.now() - start;
      check(e.diagnostics().cached === 1 && e.diagnostics().references === count, 'cache');
      actors.forEach((a, i) => {
        a.setPosition(i, 0, 0);
        a.setRotation(0, i / 10, 0);
        a.playAnimation(i % 2 ? 'Idle' : 'Walk_Forward');
      });
      const t = performance.now();
      for (let i = 0; i < 120; i++) e.update(1 / 60);
      samples.push({ count, loadMs, updateMs: (performance.now() - t) / 120, ...e.diagnostics() });
      const [a, b] = actors;
      if (b) {
        const mesh = (x) => x.object3D.getObjectByName('AlexBody');
        check(
          mesh(a).geometry === mesh(b).geometry &&
            mesh(a).material !== mesh(b).material &&
            mesh(a).skeleton !== mesh(b).skeleton,
          'ownership',
        );
        check(
          a.getBone('Hips') !== b.getBone('Hips') &&
            b.object3D.position.x === 1 &&
            b.object3D.rotation.y === 0.1,
          'independence',
        );
        const q = a.getBone('LeftUpperLeg').quaternion.clone();
        a.pause();
        e.update(0.13);
        check(q.equals(a.getBone('LeftUpperLeg').quaternion), 'pause');
        a.resume();
        a.setAnimationSpeed(2);
        e.update(0.1);
        check(!q.equals(a.getBone('LeftUpperLeg').quaternion), 'resume');
        a.playAnimation('Idle', { fadeDuration: 0.2 });
        e.update(0.3);
        const previousHook = mesh(b).material.onBeforeCompile;
        a.blink();
        check(
          mesh(b).material.onBeforeCompile === previousHook &&
            mesh(a).material.onBeforeCompile !== previousHook,
          'blink independence',
        );
        a.setSecondaryMotion(true, b.object3D.position);
        e.update(0.08);
        check(
          a.object3D.getObjectByName('AlexBody_Hair').geometry !==
            b.object3D.getObjectByName('AlexBody_Hair').geometry,
          'hair',
        );
        a.setSecondaryMotion(false);
        let done = 0;
        const unsubscribe = a.onFinished(() => done++);
        a.playAnimation('Jump', { loop: false });
        e.update(4);
        e.update(1);
        unsubscribe();
        check(done === 1, 'completion');
        let freed = 0;
        mesh(b).geometry.addEventListener('dispose', () => freed++);
        a.dispose();
        a.dispose();
        e.update(0.05);
        check(!freed, 'early release');
        actors.forEach((x) => x.dispose());
        check(freed === 1, 'final release');
      } else a.dispose();
      check(!scene.children.length && Object.values(e.diagnostics()).every((v) => !v), 'leak');
    }
    const a = await e.loadCharacter(opts);
    check(
      a.capabilities.rendering === 'StudioEffects' && a.object3D.getObjectByName('Studio ink')?.visible,
      'missing StudioEffects',
    );
    const review = await window.review();
    review.capture(a.object3D);
    for (const f of [0.25, 0.75]) {
      a.playAnimation('Walk_Forward');
      e.update(f * a.animationDuration('Walk_Forward'));
      review.capture(a.object3D, 'walk' + f);
    }
    a.resetPose();
    review.capture(a.object3D, 'reset');
    const held = a.object3D.getObjectByName('AlexBody').geometry;
    for (let i = 0; i < 50; i++) {
      const temp = await e.loadCharacter(opts);
      check(temp.object3D.getObjectByName('AlexBody').geometry === held, 'shared geometry');
      temp.playAnimation('Idle');
      e.update(1 / 60);
      temp.dispose();
      check(e.diagnostics().references === 1 && scene.children.length === 1, 'spawn cycle');
    }
    review.dispose();
    e.dispose();
    e.dispose();
    return { samples, meanInitMs, frames: review.frames, after: e.diagnostics() };
  }, hash);
  Object.assign(metrics, results, { sha256: hash });
  assert.equal(requests.filter((f) => f === '/alex-v2.glb').length, 5);
  function compare(frames, source, prefix = '') {
    const visual = {};
    for (const [name, png] of Object.entries(frames)) {
      const bytes = Buffer.from(png.split(',')[1], 'base64');
      writeFileSync(out + prefix + name + '.png', bytes);
      const a = decode(readFileSync(source + (name === 'reset' ? 'front' : name) + '.png')),
        b = decode(bytes);
      assert.equal(a.data.length, b.data.length);
      let sum = 0,
        changed = 0;
      for (let i = 0; i < a.data.length; i++) {
        const d = Math.abs(a.data[i] - b.data[i]);
        sum += d;
        if (d) changed++;
      }
      assert.equal(a.width, 1024);
      assert.equal(b.height, 1024);
      assert(sum / a.data.length < 0.01, 'Review visual deviation in ' + name);
      visual[name] = { meanAbsoluteChannelError: sum / a.data.length, changedChannels: changed };
    }
    return visual;
  }
  metrics.visual = compare(frames, source);
  await page.goto('https://game.test/');
  await page.waitForFunction(() => document.querySelector('canvas')?.width === 1024);
  await page.waitForFunction(() => Number(document.querySelector('canvas')?.dataset.frames) >= 3);
  // Run a separate, single-asset scene after the Alex-only production check.
  await page.goto('https://game.test/?test');
  await page.waitForFunction(() => window.engine);
  const female = 'test-results/runtime/female/';
  const anya = readFileSync(female + 'character.glb');
  metrics.anyaSha256 = createHash('sha256').update(anya).digest('hex');
  assert.equal(metrics.anyaSha256, JSON.parse(readFileSync(female + 'manifest.json')).files['character.glb']);
  writeFileSync(join(dist, 'anya-v2.glb'), anya);
  const anyaFrames = await page.evaluate(async (sha256) => {
    const a = await window.engine.loadCharacter({ id: 'second', source: '/anya-v2.glb', sha256 });
    if (!a.object3D.getObjectByName('Studio ink')?.visible) throw Error('Missing outline');
    const review = await window.review();
    review.capture(a.object3D);
    review.dispose();
    window.engine.dispose();
    return review.frames;
  }, metrics.anyaSha256);
  metrics.anyaVisual = compare(anyaFrames, female, 'anya-');
  assert.deepEqual(errors, []);
  writeFileSync(out + 'metrics.json', JSON.stringify(metrics, null, 2) + '\n');
  console.log(metrics);
} finally {
  await browser.close();
}
run('npm', 'prune', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund');
metrics.runtimeKiB = parseInt(run('du', '-sk', 'node_modules'));
writeFileSync(out + 'metrics.json', JSON.stringify(metrics, null, 2) + '\n');
