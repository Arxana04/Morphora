import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

const URL = (process.env.STUDIO_URL ?? 'http://localhost:4173') + '/#/studio';

/** Exports the character and returns its painted skin and head shape as comparable values. */
async function exportFace(page: Page) {
  const button = page.getByTestId('export-glb-btn');
  await expect(button).toBeEnabled({ timeout: 25_000 });
  const download = page.waitForEvent('download', { timeout: 45_000 });
  await button.click();
  const glb = await readFile(await (await download).path());
  const jsonLength = glb.readUInt32LE(12);
  const gltf = JSON.parse(glb.toString('utf8', 20, 20 + jsonLength));
  const bin = glb.subarray(28 + jsonLength);
  const view = (index: number) => {
    const { byteOffset = 0, byteLength } = gltf.bufferViews[index];
    return createHash('sha256').update(bin.subarray(byteOffset, byteOffset + byteLength)).digest('hex');
  };
  type Primitive = { material: number; attributes: { POSITION: number } };
  const primitive = gltf.meshes
    .flatMap((mesh: { primitives: Primitive[] }) => mesh.primitives)
    .find((p: Primitive) => gltf.materials[p.material]?.name === 'mat_body_skin') as Primitive;
  expect(primitive, 'body skin').toBeTruthy();
  const texture = gltf.materials[primitive.material].pbrMetallicRoughness.baseColorTexture.index;
  return {
    shape: view(gltf.accessors[primitive.attributes.POSITION].bufferView),
    skin: view(gltf.images[gltf.textures[texture].source].bufferView),
  };
}

for (const gender of ['male', 'female'] as const) {
  test('shapes, undoes, saves, reopens and exports a face on ' + gender, async ({ page }) => {
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
    await page.goto(URL);
    const id = (key: string) => page.getByTestId(key);
    await id('home-create-character').click();
    await id('choose-archetype-' + gender).click();
    await expect(id('render-stats-bar')).toContainText('Bones 62', { timeout: 35_000 });
    await id('category-face').click();
    await expect(id('face-reset')).toHaveCount(0);
    const authored = await exportFace(page);

    await id('face-slider-jawWidth').fill('-0.8');
    await id('face-slider-chinLength').fill('0.6');
    const shaped = await exportFace(page);
    expect(shaped.shape).not.toBe(authored.shape);
    expect(shaped.skin).toBe(authored.skin);

    await id('category-eyes').click();
    await id('face-slider-eyeSize').fill('0.7');
    await id('face-irisColor').fill('#3060e0');
    await id('face-slider-irisSize').fill('-0.6');
    await id('face-slider-browAngle').fill('0.8');
    await id('face-slider-lashWeight').fill('-0.7');
    await id('face-slider-eyeHeight').fill('0.5');
    await id('category-details').click();
    await id('face-mark-underEye').click();
    await expect(id('face-mark')).toHaveCount(1);
    const painted = await exportFace(page);
    expect(painted.shape).toBe(shaped.shape);
    expect(painted.skin).not.toBe(authored.skin);

    await page.keyboard.press('ControlOrMeta+z');
    await expect(id('face-mark')).toHaveCount(0);
    await id('category-eyes').click();
    await expect(id('face-slider-browAngle')).toHaveValue('0.8');
    await expect(id('face-slider-lashWeight')).toHaveValue('-0.7');
    await id('category-details').click();
    await page.keyboard.press('ControlOrMeta+Shift+z');
    await expect(id('face-mark')).toHaveCount(1);

    await id('btn-save-character').click();
    await expect(id('unsaved-indicator')).toHaveCount(0);
    await page.reload();
    await id('home-saved-projects').click();
    await page.locator('[data-testid^="load-saved-"]').first().click();
    await expect(id('render-stats-bar')).toContainText('Bones 62', { timeout: 35_000 });
    await id('category-face').click();
    await expect(id('face-slider-jawWidth')).toHaveValue('-0.8');
    await id('category-eyes').click();
    await expect(id('face-irisColor')).toHaveValue('#3060e0');
    await id('category-details').click();
    await expect(id('face-mark')).toHaveCount(1);
    expect(await exportFace(page)).toEqual(painted);

    await id('category-face').click();
    await id('face-reset').click();
    await expect(id('face-slider-jawWidth')).toHaveValue('0');
    expect(await exportFace(page)).toEqual(authored);
    expect(errors).toEqual([]);
  });
}
