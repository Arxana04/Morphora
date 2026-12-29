import { expect, test, type Page, type Locator } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readPuppet, writePsd } from '../../packages/puppet/dist/index.js';

const creator = 'http://localhost:' + (process.env.CREATOR_TEST_PORT ?? 4173);
const button = (page: Page, name: string) => page.getByTestId('avatar-workshop').getByRole('button', { name, exact: true });
async function studio(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && /WebGL|THREE|Shader/i.test(m.text())) errors.push(m.text()); });
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
  await page.goto(creator + '/#/studio');
  return errors;
}
async function save(page: Page, control: Locator) {
  const [file] = await Promise.all([page.waitForEvent('download', { timeout: 40_000 }), control.click()]);
  const path = await file.path();
  return { name: file.suggestedFilename(), mimeType: 'application/octet-stream', buffer: await readFile(path) };
}

// Sample the actual graphics buffer. A missing outline group or lost vertex colors was invisible to metadata checks.
async function renderedAvatar(canvas: Locator) {
  return canvas.evaluate((c: HTMLCanvasElement) => {
    const { width: w, height: h } = c;
    const image = Object.assign(document.createElement('canvas'), { width: w, height: h });
    const ctx = image.getContext('2d')!; ctx.drawImage(c, 0, 0);
    const rgba = ctx.getImageData(0, 0, w, h).data;
    let hair = 0, tee = 0, shorts = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (rgba[i + 3]! < 240) continue;
      if (y < h * 0.19 && rgba[i]! < 150 && rgba[i + 2]! > rgba[i]! + 12) hair++;
      if (y > h * 0.26 && y < h * 0.41 && rgba[i]! > 230 && rgba[i + 1]! > 230 && rgba[i + 2]! > 230) tee++;
      if (y > h * 0.51 && y < h * 0.605 && rgba[i + 2]! < 95 && rgba[i]! < 65) shorts++;
    }
    return [hair, tee, shorts].map((area) => area / (h * h));
  });
}

for (const body of ['male','female']) test('VRM export and in-studio review · ' + body, async ({ page }) => {
  test.setTimeout(150_000);
  const errors = await studio(page), get = (id: string) => page.getByTestId(id), btn = (name: string) => button(page,name);
  await get('home-create-character').click();
  await get('choose-archetype-' + body).click();
  await expect(get('render-stats-bar')).toContainText(/Bones [1-9]/, { timeout: 30000 });
  await get('btn-export').click();
  await page.getByText('VRM 1.0 avatar', { exact: true }).click();
  await expect(get('download-vrm')).toBeDisabled();
  await page.getByLabel('Creator credit').fill('Test author');
  const file = await save(page, get('download-vrm'));
  expect(file.name).toMatch(/\.vrm$/);
  await expect(get('vrm-export-status')).toContainText('55 bones');
  await page.keyboard.press('Escape');
  await get('btn-import').click(); await get('import-workshop').click();
  await get('avatar-vrm').setInputFiles(file);
  await expect(get('avatar-canvas')).toBeVisible({ timeout: 20_000 });
  await expect(get('avatar-workshop')).toContainText('Test author');
  await btn('Relax arms').click();
  await expect.poll(async () => {
    const [hair, tee, shorts] = await renderedAvatar(get('avatar-canvas'));
    return hair! > 0.004 && tee! > 0.012 && shorts! > 0.009;
  }, { timeout: 15_000 }).toBe(true);

  if (body === 'male') {
    await btn('Face').click(); await btn('Add key').click();
    await page.getByLabel('Yaw exact value').fill('-22.5');
    await page.getByLabel('Happy exact value').fill('0.42');
    await btn('Add key').click();
    await btn('Preview keys').click();
    await expect(btn('Pause')).toBeVisible();
    const animation = await save(page, btn('Save VRMA'));
    expect(animation.name).toMatch(/\.vrma$/);
    await btn('Pose').click();
    const color = get('avatar-workshop').locator('.av-swatch input[type="color"]').first();
    await color.fill('#bd324a');
    await btn('Undo avatar edit').click(); await expect(color).not.toHaveValue('#bd324a');
    await btn('Redo avatar edit').click(); await expect(color).toHaveValue('#bd324a');
    const colored = await save(page, btn('Save colored VRM'));
    await btn('Close workshop').click(); await btn('Keep editing').click();
    await btn('Save locally').click();
    await expect(get('avatar-workshop')).toContainText('Copy saved');
    await btn('Close workshop').click();
    await page.goto(creator + '/#/studio'); await page.reload();
    await get('home-workshop').click(); await btn('Saved avatars').click();
    await page.locator('.av-row').first().click();
    await expect(page.getByLabel('Yaw exact value')).toHaveValue('-22.5');
    await expect(page.getByLabel('Happy exact value')).toHaveValue('0.42');
    await expect(color).toHaveValue('#bd324a');
    await expect(get('avatar-workshop')).toContainText('Keyframes · 2');
    await get('avatar-vrm').setInputFiles(colored);
    await expect(get('avatar-workshop')).toContainText('Keyframes · 0');
    await expect(color).toHaveValue('#bd324a');
    await get('avatar-vrma').setInputFiles(animation);
    await expect(btn('Pause')).toBeVisible();
    await btn('Pause').click();
    const png = await save(page, btn('PNG'));
    expect(png.buffer.toString('ascii',1,4)).toBe('PNG');
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(btn('Close workshop')).toBeInViewport();
    expect(await get('avatar-workshop').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBeTruthy();
  } else {
    await get('avatar-vrm').setInputFiles({ name: 'bad.vrm', mimeType: 'application/octet-stream', buffer: Buffer.from('bad') });
    await btn('Discard and continue').click();
    await expect(get('avatar-workshop').getByRole('alert')).toContainText(/GLB/);
    await expect(get('avatar-canvas')).toBeVisible();
  }
  expect(errors).toEqual([]);
});

function rectangle(order: number, role: string, x: number, y: number, width: number, height: number) {
  const uvs = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
  return { id: 'layer-' + order, sourceName: role, role, order, texture: 'textures/' + order + '.png', opacity: 1,
    blendMode: 'normal', bounds: { x, y, width, height }, weights: { head: 1, body: 0, gaze: 0, physics: 0 },
    mesh: { points: uvs.map((v) => ({ x: x + width * v.x, y: y + height * v.y })), uvs, triangles: [0,1,2,0,2,3] } };
}
async function sample(canvas: Locator, y = 0.5) {
  return canvas.evaluate((c: HTMLCanvasElement, v) => {
    const target = document.createElement('canvas'), ctx = target.getContext('2d')!;
    ctx.drawImage(c, Math.floor(c.width/2), Math.floor(c.height * v), 1,1, 0,0,1,1);
    return Array.from(ctx.getImageData(0,0,1,1).data);
  }, y);
}
test('PuppetLoom folder, editable take, project save and layered downloads', async ({ page }, info) => {
  test.setTimeout(120000);
  const errors = await studio(page), get = (id: string) => page.getByTestId(id), btn = (name: string) => button(page,name);
  await get('home-workshop').click(); await btn('2D puppet').click();
  const root = info.outputPath('Sky');
  await mkdir(join(root,'textures'),{ recursive:true });
  const layers = [rectangle(0,'face',.1,.1,.8,.8),rectangle(1,'mouth',.3,.45,.4,.1)];
  const project = { version: 4, name: 'Sky', anchors: {}, canvas: { width: 192, height: 192 }, layers };
  await writeFile(join(root,'puppetloom.json'),JSON.stringify(project));
  await get('loom-folder').setInputFiles(root); await expect(get('puppet-error')).toContainText('Missing texture');
  for (const layer of layers) {
    const base64 = await page.evaluate((color) => {
      const c = Object.assign(document.createElement('canvas'), { width: 32, height: 16 });
      const g = c.getContext('2d')!; g.fillStyle = color; g.fillRect(0,0,c.width,c.height);
      return c.toDataURL().split(',')[1]!;
    }, layer.order === 0 ? '#ffffaa' : '#cc1144');
    await writeFile(join(root,layer.texture),Buffer.from(base64,'base64'));
  }
  await get('loom-folder').setInputFiles(root);
  await expect(get('puppet-passed')).toContainText('13 test poses');
  await expect.poll(() => sample(get('puppet-canvas'))).toEqual([204,17,68,255]);
  await btn('Raise').click(); await expect.poll(() => sample(get('puppet-canvas'))).toEqual([255,255,170,255]);
  await btn('Undo edit').click(); await btn('Move layer right').click();
  await expect.poll(() => sample(get('puppet-canvas'))).toEqual([204,17,68,255]);
  await btn('Add pose').click(); await get('puppet-head.yaw').fill('15'); await btn('Add pose').click();
  await btn('Play take').click(); await btn('Pause take').click();
  const take = await save(page,btn('Save for PuppetLoom'));
  const data = JSON.parse(take.buffer.toString());
  expect(data.durationMs).toBe(1000);
  expect(data.events).toHaveLength(31);
  expect(data.events.at(-1).source.motion.headYaw).toBeCloseTo(.5);
  await get('loom-take').setInputFiles(take); await btn('Replace take').click();
  await expect(page.getByLabel('Take interpolation')).toHaveValue('hold');
  await page.getByLabel('Take position').fill('0.5');
  await expect(page.getByLabel('Take position')).toHaveValue('0.5');
  await btn('Use this frame').click();
  expect(Number(await get('puppet-head.yaw').inputValue())).toBeCloseTo(7.5,0);
  await btn('Save locally').click(); await expect(get('avatar-workshop')).toContainText('Copy saved');
  await page.reload(); await get('home-workshop').click(); await btn('Saved avatars').click(); await page.locator('.av-row').first().click();
  await expect(btn('Play take')).toBeEnabled(); await expect(get('puppet-passed')).toBeVisible();
  const file = await save(page, get('puppet-save-file')), model = readPuppet(file.buffer);
  expect(model.header.resolution).toEqual({width:192,height:192});
  expect(model.layers.map((l) => l.part.id)).toEqual(['face', 'mouth']);
  const psd = await save(page, get('puppet-save-psd'));
  expect(psd.buffer.toString('ascii',0,4)).toBe('8BPS');
  expect(psd.buffer.readUInt32BE(14)).toBe(192);
  const sheet = await save(page, get('puppet-save-sheet'));
  expect(sheet.buffer.readUInt32BE(16)).toBe(1600);
  const sprites = await save(page, get('puppet-save-sprites'));
  expect(sprites.buffer.toString('ascii',0,2)).toBe('PK');
  await get('puppet-close').click(); await get('layer-psd').setInputFiles(psd);
  await expect(get('puppet-notes')).toContainText('PSD motion');
  await expect.poll(() => sample(get('puppet-canvas'))).toEqual([204,17,68,255]);
  await btn('Move layer left').click(); await get('puppet-close').click(); await btn('Keep puppet').click();
  await expect(get('puppet-canvas')).toBeVisible();
  expect(errors).toEqual([]);
});

test('PSD keeps Unicode names, hidden mouth alternatives and their neutral and open colors', async ({page}) => {
  const errors = await studio(page), get = (id: string) => page.getByTestId(id);
  const layers = ['顔','口 closed','口 open'].map((name, i) => {
    const pixels = new Uint8ClampedArray(64 * 64 * 4);
    for (let n = 0; n < pixels.length; n += 4) pixels.set([25 + 100 * i, 80, 160, 255],n);
    return { name, pixels,width:64,height:64,left:0,top:0,visible:i < 2 };
  });
  const psd = writePsd(64,64,layers,layers[1]!.pixels);
  await get('home-workshop').click(); await button(page,'2D puppet').click();
  await get('layer-psd').setInputFiles({name:'Eyes.psd', mimeType:psd.type,buffer:Buffer.from(await psd.arrayBuffer())});
  await expect(page.getByLabel('Adjust layer')).toHaveValue('顔');
  await expect.poll(() => sample(get('puppet-canvas'))).toEqual([125,80,160,255]);
  await get('puppet-mouth.open').evaluate((node) => { node.closest('details')!.open = true; });
  await get('puppet-mouth.open').fill('1');
  await expect.poll(() => sample(get('puppet-canvas'))).toEqual([225,80,160,255]);
  expect(errors).toEqual([]);
});

for (const base of ['Alex','Anya']) test('local starter, wrist IK and a VRM to puppet performance · ' + base, async ({ page }) => {
  test.setTimeout(130_000);
  const errors = await studio(page), get = (id: string) => page.getByTestId(id), btn = (name: string) => button(page,name);
  await get('home-workshop').click();
  await page.getByText('Start with a Morphora model').click();
  await page.getByLabel('Creator credit').fill('Studio tester');
  await btn(base + ' V2').click();
  await expect(get('avatar-canvas')).toBeVisible({timeout:25000});
  await btn('Relax arms').click();
  await btn('Joint guides').click();
  const wrist = btn('Select right Hand');
  await expect.poll(async () => (await wrist.boundingBox())?.y ?? 0).toBeGreaterThan(200);
  const before = (await wrist.boundingBox())!;
  await page.mouse.move(before.x + 10,before.y + 10); await page.mouse.down();
  await page.mouse.move(before.x + 30,before.y - 22,{steps:4}); await page.mouse.up();
  await expect.poll(async () => (await wrist.boundingBox())!.y).toBeCloseTo(before.y - 32,0);
  await btn('Undo avatar edit').click();
  await expect.poll(async () => (await wrist.boundingBox())!.x).toBeCloseTo(before.x,1);
  await expect.poll(async () => (await wrist.boundingBox())!.y).toBeCloseTo(before.y,1);
  await btn('Joint guides').click();
  await btn('Add key').click();
  await btn('Thinking').click();
  await btn('Add key').click();
  await page.getByText('PuppetLoom motion',{exact:true}).click();
  const take = await save(page,btn('Save for PuppetLoom'));
  expect(JSON.parse(take.buffer.toString()).events).toHaveLength(31);
  await get('avatar-loom-take').setInputFiles(take);
  await btn('Replace keyframes').click();
  await expect(get('avatar-workshop')).toContainText('Keyframes · 31');
  await btn('Preview keys').click(); await expect(btn('Pause')).toBeVisible(); await btn('Pose').click();
  if (base === 'Anya') {
    await btn('Render settings').click();
    await page.getByLabel('Longest side').selectOption('1024');
    const views = await save(page,btn('Save four views'));
    expect(views.buffer.readUInt32BE(16)).toBe(1024);
    expect(views.buffer.readUInt32BE(20)).toBe(1024);
    expect(views.buffer.byteLength).toBeGreaterThan(10000);
    await btn('Render settings').click();
  }
  await btn('Relax arms').click();
  await get('avatar-puppet').click();
  await expect(get('puppet-passed')).toContainText('13 test poses', {timeout:45000});
  await expect(get('puppet-panel')).toContainText('Studio tester');
  await expect(get('puppet-notes')).not.toContainText('Painted eyes remain open');
  await btn('Play take').click(); await btn('Pause take').click();
  const file = await save(page, get('puppet-save-file')), model = readPuppet(file.buffer);
  expect(model.layers.flatMap((layer) => layer.shapes.map((shape) => shape.id)))
    .toEqual(expect.arrayContaining(['eye.left','eye.right','mouth.open','gaze.x','gaze.y']));
  expect(model.header.vrmCredit?.authors).toEqual(['Studio tester']);
  expect(model.layers.map((l) => l.part.role)).toEqual(expect.arrayContaining(['hair','clothing','body','face']));
  await btn('3D avatar').click(); await expect(get('avatar-canvas')).toBeVisible();
  expect(errors).toEqual([]);
});
