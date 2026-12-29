import { expect, test } from '@playwright/test';

const CREATOR_URL = 'http://localhost:4173';

test.describe('Studio home menu', () => {
  test('the intro plays once per session, can be skipped, and reveals the menu', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${CREATOR_URL}/#/studio`, { waitUntil: 'domcontentloaded' });

    const splash = page.getByTestId('morphora-intro-splash');
    await expect(splash).toBeVisible();
    await page.keyboard.press('Escape');
    // Slow CI machines can take a while to load the studio chunk and run the timers.
    await expect(splash).toBeHidden({ timeout: 15_000 });

    const menu = page.getByRole('navigation', { name: 'Studio menu' });
    await expect(menu.getByRole('button')).toHaveText([
      /Create new character/i,
      '2D Live',
      /Anime models/i,
      /Saved projects/i,
      /Animations/i,
    ]);
    // The terrain is live WebGL, not a video.
    await expect(page.getByTestId('home-terrain').locator('canvas')).toHaveCount(1);
    await expect(page.locator('video')).toHaveCount(0);

    // Same session: a reload goes straight to the menu.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('home-screen')).toBeVisible();
    await expect(splash).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('the studio remembers light mode across reload and the picker', async ({ page }) => {
    await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
    await page.goto(`${CREATOR_URL}/#/studio`);
    const light = page.getByRole('button', { name: 'Switch to light mode' });
    const dark = page.getByRole('button', { name: 'Switch to dark mode' });
    await light.click();
    await expect(dark).toBeVisible();
    await page.reload();
    await expect(dark).toBeVisible();
    await page.getByTestId('home-create-character').click();
    await dark.click();
    await page.getByTestId('start-back-home-btn').click();
    await expect(light).toBeVisible();
  });

  test('menu paths lead into the studio and back', async ({ page }) => {
    await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
    await page.goto(`${CREATOR_URL}/#/studio`, { waitUntil: 'domcontentloaded' });

    await page.getByTestId('home-create-character').click();
    await expect(page.getByTestId('start-screen')).toBeVisible();
    await page.getByTestId('start-back-home-btn').click();
    await expect(page.getByTestId('home-screen')).toBeVisible();

    await page.getByTestId('home-saved-projects').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');

    await page.getByTestId('home-back-to-site').click();
    await expect(page.getByTestId('landing-page')).toBeVisible();
  });
});

test('versioned collections retain separate edits while switching animated rigs', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('console', message => {
    if (/Shader Error|VALIDATE_STATUS false/.test(message.text())) errors.push(message.text());
  });
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
  await page.goto(`${CREATOR_URL}/#/studio`);
  await page.getByTestId('home-animations').click();
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  for (const name of ['Naruto V2', 'Sakura', 'Kakashi', 'Itachi', 'Hinata', 'Neji', 'Luffy']) {
    if (name === 'Luffy') {
      await expect(button('Luffy')).toHaveCount(0);
      await page.getByLabel('Collection').selectOption('one-piece/v2');
    }
    await button(name).click();
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible({ timeout: 20000 });
    await expect(button('Pause')).toBeVisible({ timeout: 20000 });
    await button('Run').click();
    await button('Pause').click();
    const mass = page.getByRole('slider', { name: /body mass/i });
    if (name === 'Naruto V2') await mass.fill('0.45');
    else await expect(mass).not.toHaveValue('0.45');
    await button('Play').click();
  }
  await page.getByLabel('Collection').selectOption('naruto/v2');
  await button('Naruto V2').click();
  await expect(page.getByRole('slider', { name: /body mass/i })).toHaveValue('0.45', { timeout: 20000 });
  await button('Reset appearance').click();
  await expect(page.getByRole('slider', { name: /body mass/i })).toHaveValue('0.025');
  const stage = page.locator('.cast-stage');
  const background = () => stage.evaluate(el => getComputedStyle(el).backgroundImage);
  const dark = await background();
  await button('Switch to light mode').click();
  await expect.poll(background).not.toBe(dark);
  await button('Hair').click();
  await button('Tint #bd96ff').click();
  const tint = page.getByLabel('Tint', { exact: true });
  await expect(tint).toHaveValue('#bd96ff');
  await button('Undo').click();
  await expect(tint).toHaveValue('#ffffff');
  await button('Redo').click();
  await expect(tint).toHaveValue('#bd96ff');
  await button('Wireframe').click();
  await expect(button('Wireframe')).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('Collection').selectOption('naruto/v1');
  await expect(button('Naruto V1')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', {name: 'Naruto V1', exact: true})).toBeVisible();
  await expect(button('Export GLB')).toBeVisible();
  expect(errors).toEqual([]);
});

test('a slow hoodie request cannot replace a reselected tee or break hair changes', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    sessionStorage.setItem('morphora.intro.seen', '1');
    localStorage.setItem('morphora.studio.theme', 'light');
  });
  await page.goto(`${CREATOR_URL}/#/studio`);
  const id = (name: string) => page.getByTestId(name);
  const stats = id('render-stats-bar');
  await id('home-create-character').click();
  await id('choose-archetype-male').click();
  await expect(stats).toContainText('Tris 22,769', { timeout: 30_000 });
  // The light theme reaches the viewport bar.
  await expect(page.locator('.viewport-bar')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await id('category-face').click();
  await id('head-square').click();
  await expect(id('head-square')).toHaveAttribute('aria-pressed', 'true');
  await expect(id('export-glb-btn')).toBeEnabled({ timeout: 20_000 });
  await id('head-original').click();
  await expect(id('export-glb-btn')).toBeEnabled({ timeout: 20_000 });
  await id('category-hair').hover();
  await expect(id('category-hair')).toHaveCSS('background-color', 'rgb(238, 232, 252)');
  await id('category-upperClothing').click();
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  const hoodie = /\/hoodie\.glb(\?|$)/;
  await page.route(hoodie, async route => {
    await held;
    await route.continue();
  });
  try {
    await Promise.all([page.waitForRequest(hoodie), id('alex_hoodie_v2').click()]);
    await id('alex_crew_tee_v2').click();
    await expect(id('alex_crew_tee_v2')).toHaveAttribute('aria-pressed', 'true');
  } finally {
    release();
  }
  await expect(id('export-glb-btn')).toBeEnabled({ timeout: 20_000 });
  await expect(stats).toContainText('Tris 22,769');
  await id('alex_academy_shirt_v2').click();
  await expect(stats).toContainText('Tris 49,609', { timeout: 20_000 });
  await id('category-hair').click();
  await id('alex_swept').click();
  await expect(stats).toContainText('Meshes 5', { timeout: 20_000 });
  await id('alex_layered').click();
  await expect(stats).toContainText('Meshes 4', { timeout: 20_000 });
  await id('category-body').click();
  await id('gender-female').click();
  await id('category-face').click();
  await id('head-heart').click();
  await expect(id('head-heart')).toHaveAttribute('aria-pressed', 'true');
  await expect(id('export-glb-btn')).toBeEnabled({ timeout: 20_000 });
  await id('head-original').click();
  await expect(id('export-glb-btn')).toBeEnabled({ timeout: 20_000 });
  await id('category-hair').click();
  await id('anya_bob').click();
  await expect(id('anya_bob')).toHaveAttribute('aria-pressed', 'true');
  await expect(stats).toContainText('Tris 21,340', { timeout: 20_000 });
  await id('category-animations').click();
  await id('anim-clip-sprint').click();
  const timeline = page.getByLabel('Animation timeline',{exact:true});
  await expect(timeline).not.toHaveValue('0');
  await timeline.fill('0.4');
  await id('category-upperClothing').click();
  await id('anya_hoodie_v2').click();
  await expect(id('export-glb-btn')).toBeEnabled({ timeout: 20_000 });
  await expect(timeline).toHaveValue('0.4');
  await page.getByRole('button',{name:'Rest',exact:true}).click();
  await expect(timeline).toBeDisabled();
  expect(errors).toEqual([]);
});

test('Orbit saves edits locally and exports the chosen shell material', async ({page})=>{
  await page.addInitScript(()=>sessionStorage.setItem('morphora.intro.seen','1'));
  await page.goto(CREATOR_URL+'/#/studio');
  const open=async()=>{
    await page.getByTestId('home-create-character').click();
    await page.getByTestId('choose-archetype-nonhuman').click();
    await page.getByRole('button',{name:'Edit Orbit'}).click();
    await page.getByRole('button',{name:'Colors'}).click();
  };
  await open();
  await page.getByLabel('Shell',{exact:true}).fill('#ff0000');
  await page.getByRole('button',{name:'Wave',exact:true}).click();
  const [download]=await Promise.all([
    page.waitForEvent('download'), page.getByRole('button',{name:'Export GLB'}).click()
  ]);
  const {readFile} = await import('node:fs/promises');
  const glb=await readFile(await download.path());
  expect(glb.toString('ascii',0,4)).toBe('glTF');
  const doc=JSON.parse(glb.toString('utf8',20,20+glb.readUInt32LE(12)));
  expect(doc.materials.find((m:{name:string})=>m.name==='Shell').pbrMetallicRoughness.baseColorFactor).toEqual([1,0,0,1]);
  await page.reload();
  await open();
  await expect(page.getByLabel('Shell',{exact:true})).toHaveValue('#ff0000');
  await page.getByRole('button',{name:'Reset appearance'}).click();
  await expect(page.getByLabel('Shell',{exact:true})).toHaveValue('#f2f1ff');
});

test('AniGuard rejects unreadable video locally and keeps built-in playback usable', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', req => {
    // Studio sends an unrelated presence heartbeat even before a video is selected.
    const presence = req.url() === CREATOR_URL + '/__morphora/agent/presence';
    if (req.url().includes('pose_landmarker') || (!presence && req.method() === 'POST') ||
        req.postDataBuffer()?.includes('invalid video')) requests.push(req.url());
  });
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
  await page.goto(CREATOR_URL + '/#/studio');
  for (const id of ['home-create-character', 'choose-archetype-male', 'category-animations']) {
    await page.getByTestId(id).click();
  }
  await page.getByLabel('Video motion', { exact: true }).setInputFiles({
    name: 'broken.mp4', mimeType: 'video/mp4', buffer: Buffer.from('invalid video'),
  });
  await expect(page.getByText(/Cannot decode this video/)).toBeVisible({ timeout: 25000 });
  expect(requests).toEqual([]);
  await page.getByTestId('anim-clip-run').click();
  await expect(page.getByLabel('Inspector animation timeline')).not.toHaveValue('0');
});
