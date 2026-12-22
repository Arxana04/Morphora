import { chromium } from '@playwright/test';
import { createServer, preview } from 'vite';
import { Morphora } from '../../../packages/character-runtime/dist/index.js';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const server = await createServer({ root, server: { port: 5296, strictPort: true } });
await server.listen();
const b = await chromium.launch({ args: ['--enable-precise-memory-info', '--enable-unsafe-swiftshader'] });
try {
  const page = await b.newPage();
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) console.log(m.text().slice(0, 350));
  });
  await page.goto(server.resolvedUrls.local[0] + 'assets/registry.json');
  // Exercise sculpt separately so the portable demo uses the unchanged Studio preset.
  await page.evaluate(async () => {
    await (await import('/tests/roundtrip.ts')).run('male');
  });
  const reports = [];
  for (const gender of ['male', 'female']) {
    const { dataUrl, manifest, frames, ...r } = await page.evaluate(
      async (gender) => (await import('/tests/roundtrip.ts')).run(gender, true),
      gender,
    );
    const glb = Buffer.from(dataUrl.split(',')[1], 'base64');
    if (gender === 'male' && !glb.subarray(20, 20 + glb.readUInt32LE(12)).includes('AlexComposedEyes'))
      throw Error('Current Studio portrait missing from export');
    const actor = await Morphora.load({ glb, manifest });
    if (!actor.materials.some((m) => m.map?.isDataTexture)) throw Error('No headless texture');
    actor.dispose();
    const dest = new URL('../../../test-results/runtime/' + gender + '/', import.meta.url);
    mkdirSync(dest, { recursive: true });
    writeFileSync(new URL('character.glb', dest), glb);
    writeFileSync(new URL('manifest.json', dest), JSON.stringify(manifest, null, 2));
    for (const [name, png] of Object.entries(frames ?? {}))
      writeFileSync(new URL(name + '.png', dest), Buffer.from(png.split(',')[1], 'base64'));
    r.headless = true;
    console.log(
      gender,
      r.bytes,
      'bytes',
      r.report.issues.numErrors,
      'errors',
      r.report.issues.numWarnings,
      'warnings',
    );
    reports.push(r);
  }
  const pg = await preview({
    root: fileURLToPath(new URL('../../playground/', import.meta.url)),
    preview: { port: 5297, strictPort: true },
  });
  try {
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(pg.resolvedUrls.local[0]);
    await page.getByText(/Verified: Runtime vs/).waitFor();
    for (const report of reports) {
      const folder = new URL('../../../test-results/runtime/' + report.gender + '/', import.meta.url);
      await page
        .locator('input[type=file][multiple]')
        .setInputFiles(['manifest.json', 'character.glb'].map((f) => fileURLToPath(new URL(f, folder))));
      const picker = page.getByRole('combobox', { name: 'Animation' });
      await page.getByText(/Loaded external GLB/).waitFor();
      await page.waitForFunction(
        (n) => document.querySelector('[aria-label=Animation]').disabled === n,
        !report.clips.length,
      );
      if (report.clips.length) {
        await picker.selectOption('Walk_Forward');
        for (const name of ['Play', 'Pause', 'Resume', 'Reset pose', 'Face', 'Back', 'Front'])
          await page.getByRole('button', { name, exact: true }).click();
      }
      report.playground = true;
    }
    if (errors.length) throw Error(errors.join('\n'));
  } finally {
    await pg.close();
  }
  writeFileSync(
    new URL('../../../docs/runtime-validation.json', import.meta.url),
    JSON.stringify(reports, null, 2) + '\n',
  );
} finally {
  await b.close();
  await server.close();
}
