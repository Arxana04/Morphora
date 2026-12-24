import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { readCharacterBytes } from '../../packages/character-runtime/dist/importer.js';

const creator = 'http://localhost:' + (process.env.CREATOR_TEST_PORT ?? 4173);

for (const [gender, name] of [['male', 'alex'], ['female', 'anya']] as const) {
  test(`${name} switches to the realistic look, exports it and switches back`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error' && /shader|WebGL|THREE/i.test(msg.text())) errors.push(msg.text());
    });
    await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
    await page.goto(creator + '/#/studio');
    await page.getByTestId('home-create-character').click();
    await page.getByTestId('choose-archetype-' + gender).click();
    await expect(page.getByTestId('technical-asset-info')).toContainText(`body_${gender}_${name}_v2`, { timeout: 30_000 });
    await expect(page.getByTestId('render-stats-bar')).toContainText(/Draws [1-9]/, { timeout: 30_000 });

    const anime = page.getByTestId('look-anime'), realistic = page.getByTestId('look-realistic');
    await expect(anime).toHaveAttribute('aria-pressed', 'true');
    await realistic.click();
    await expect(realistic).toHaveAttribute('aria-pressed', 'true');
    await page.waitForTimeout(3000); // let every program compile and draw

    const download = page.waitForEvent('download');
    await page.getByTestId('export-glb-btn').click();
    const glb = await readFile(await (await download).path());
    const { metadata, report } = await readCharacterBytes(glb);
    expect(report.issues.numErrors).toBe(0);
    expect(metadata?.rendering.profile).toBe('morphora-realistic-1');
    expect(metadata?.rendering.parameters.notExported).toMatch(/subsurface/i);
    const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
    expect(json.extensionsUsed).toEqual(expect.arrayContaining(['KHR_materials_clearcoat', 'KHR_materials_sheen', 'KHR_materials_anisotropy']));
    expect(json.extensionsRequired ?? []).toEqual([]);
    expect(json.materials.find((m: { name: string }) => m.name === 'mat_body_skin_face').normalTexture).toBeDefined();
    expect(JSON.stringify(json)).not.toMatch(/rl(strand|tissue)/i);

    await page.keyboard.press('ControlOrMeta+z');
    await expect(anime).toHaveAttribute('aria-pressed', 'true');
    await page.waitForTimeout(1000);
    expect(errors).toEqual([]);
  });
}
