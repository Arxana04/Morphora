import { chromium } from '@playwright/test';
const browser = await chromium.launch({
  args: ['--enable-unsafe-swiftshader', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])],
});
try {
  const p = await browser.newPage({ viewport: { width: 1080, height: 660 } });
  p.setDefaultTimeout(120000);
  p.on('pageerror', console.error);
  await p.goto(process.env.CREATOR_URL ?? 'http://localhost:5173/');
  // Keep the WebGL canvas small for software-rendered picker tests.
  await p.addStyleTag({
    content: '[data-testid="viewport-container"]{max-width:160px;max-height:200px}',
  });
  const click = async (id) => {
    await p.waitForFunction((key) => Boolean(document.querySelector('[data-testid="' + key + '"]')), id);
    await p.evaluate((key) => document.querySelector('[data-testid="' + key + '"]').click(), id);
    console.log(id);
  };
  async function equipped(worn) {
    await p.waitForFunction(async (expected) => {
      const root = (await import('/src/runtime/runtimeBridge.ts')).getActiveCharacterInstance()
        ?.object3D;
      let shorts;
      root?.traverse((o) => {
        if (o.material?.name === 'mat_outfit_shorts') shorts = o.visible;
      });
      return (
        shorts === !expected && Boolean(root?.getObjectByName('Trousers')?.isSkinnedMesh) === expected
      );
    }, worn);
  }
  await click('choose-archetype-male');
  await click('category-lowerClothing');
  await equipped(false);
  console.log('Confirmed default shorts');
  await click('alex_trousers');
  await equipped(true);
  console.log('Confirmed trousers');
  const panel = p.getByTestId('alex_trousers').locator('../..');
  if (
    !(await panel.locator('img').evaluateAll(async (imgs) => {
      await Promise.all(imgs.map((img) => img.decode()));
      return imgs.length === 2;
    }))
  )
    throw Error('Missing garment thumbnail');
  await click('base-shorts');
  await equipped(false);
  console.log('Confirmed default shorts');
  await click('alex_trousers');
  await equipped(true);
  console.log('Confirmed trousers');
  await click('category-upperClothing');
  await click('alex_charcoal');
  await p.waitForFunction(
    async () =>
      (await import('/src/runtime/runtimeBridge.ts'))
        .getActiveCharacterInstance()
        ?.object3D.getObjectByName('Charcoal')?.isSkinnedMesh,
  );
  await equipped(true);
  console.log('Confirmed trousers');
  console.log('Passed selection, removal, re-equipping and shirt change');
} finally {
  await browser.close();
}
