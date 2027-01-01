import { expect, test } from '@playwright/test';

const CREATOR_URL = 'http://localhost:'+(process.env.CREATOR_TEST_PORT ?? 4173);
const PLAYGROUND_URL = 'http://localhost:'+(process.env.PLAYGROUND_TEST_PORT ?? 4174);

test.describe('Phase 1 Acceptance Verification', () => {
  test('Creator Studio loads 3D character, supports camera/gender/morphs/undo/save/export/import', async ({
    page,
  }) => {
    // The longest flow in the suite, rendered on CPU (SwiftShader) in CI.
    test.setTimeout(180_000);
    // Hosted SwiftShader renders two character loads, a reload and two GLB exports.
    // Bound individual actions separately from the whole end-to-end sequence.
    if (process.env.CI) {
      test.setTimeout(240_000);
      page.setDefaultTimeout(30_000);
    }
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });

    // Skip the once-per-session brand intro, then leave the studio home menu.

    await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));

    await page.goto(`${CREATOR_URL}/#/studio`, { waitUntil: 'networkidle' });

    await page.getByTestId('home-create-character').click();

    // The studio opens on the archetype page: Male, Female, Non-Human Male, Female, Non-Human selection
    await expect(page.getByTestId('start-screen')).toBeVisible();
    await expect(page.getByTestId('choose-archetype-male')).toBeEnabled();
    await expect(page.getByTestId('choose-archetype-female')).toBeEnabled();
    await expect(page.getByTestId('choose-archetype-nonhuman')).toBeEnabled();
    await expect(page.getByTestId('choose-anime-models')).toBeEnabled();

    // The Non-human library shows a selectable, downloadable model and returns.
    await page.getByTestId('choose-archetype-nonhuman').click();
    await expect(page.getByTestId('non-human-library')).toBeVisible();
    await expect(page.getByTestId('non-human-viewer')).toBeVisible();
    await expect(page.getByRole('button', { name: /Orbit/, pressed: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('link', {name:'Download GLB'})).toHaveAttribute('href', /orbit\.glb$/);
    await page.getByTestId('non-human-back').click();
    await expect(page.getByTestId('start-screen')).toBeVisible();

    // Selecting Male opens the Base Body studio preface
    await page.getByTestId('choose-archetype-male').click();

    // Wait for character load & render stats to populate
    const statsBar = page.getByTestId('render-stats-bar');
    await expect(statsBar).toBeVisible();
    await expect(statsBar).toContainText('Bones 62', { timeout: 15_000 });
    // Alex v2 is the only male body in Studio.
    await expect(page.getByTestId('technical-asset-info')).toContainText('body_male_alex_v2', { timeout: 15_000 });
    await expect(statsBar).toContainText('Tris 22,769');
    await expect(page.getByLabel('Alex body version')).toHaveCount(0);

    // Verify genuine WebGL canvas is rendered
    const canvas = page.locator('canvas');
    await expect(canvas).toBeVisible();
    const box = await canvas.boundingBox();
    expect(box?.width).toBeGreaterThan(300);
    expect(box?.height).toBeGreaterThan(300);

    // Camera presets & projection toggle
    await page.getByTestId('cam-preset-left').click();
    await page.getByTestId('cam-preset-right').click();
    await page.getByTestId('cam-preset-back').click();
    await page.getByTestId('cam-focus-face').click();
    await page.getByTestId('cam-preset-front').click();

    await page.getByTestId('toggle-projection').click();
    await expect(page.getByTestId('toggle-projection')).toHaveText('Ortho');
    await page.getByTestId('toggle-projection').click();
    await expect(page.getByTestId('toggle-projection')).toHaveText('Persp');

    // Wireframe & Skeleton toggles
    await page.getByTestId('toggle-wireframe').click();
    await page.getByTestId('toggle-skeleton').click();
    await page.getByTestId('toggle-wireframe').click();
    await page.getByTestId('toggle-skeleton').click();

    await expect(page.getByTestId('morph-neckThickness-slider')).toBeEnabled();

    // Supported morph slider alters value and enables Undo
    const muscularSlider = page.getByTestId('morph-muscularity-number');
    await muscularSlider.fill('0.91');
    // A typed number counts once Enter is pressed or the box loses focus.
    await muscularSlider.press('Enter');
    await expect(page.getByTestId('btn-undo')).toBeEnabled();

    // On reload the inspector shows a placeholder until assembly completes.
    // Wait for export readiness first, then verify the exact assembled body.
    const expectAssembled = async (id: string) => {
      await expect(page.getByTestId('export-glb-btn')).toBeEnabled({ timeout: 30_000 });
      await expect(page.getByTestId('technical-asset-info')).toContainText(id, { timeout: 10_000 });
      await expect(statsBar).toContainText('Bones 62');
    };
    await page.getByTestId('gender-female').click();
    await expect(page.getByTestId('preset-female_petite')).toBeVisible();
    await expectAssembled('body_female_anya');

    await page.getByTestId('btn-undo').click();
    await expectAssembled('body_male_alex_v2');
    await page.getByTestId('btn-redo').click();
    await expectAssembled('body_female_anya');

    // Name, Save, Reload, and Open from IndexedDB
    await page.getByTestId('character-name-input').fill('Aria Vanguard');
    await page.getByTestId('btn-save-character').click();
    await expect(page.getByTestId('unsaved-indicator')).toHaveCount(0);

    // Ensure the saved config can appear before its model without exporting an empty scene.
    let releaseModel!: () => void;
    const modelReady = new Promise<void>((resolve) => { releaseModel = resolve; });
    await page.route('**/*.glb', async (route) => {
      await modelReady;
      await route.continue();
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    // A reload lands on the studio home menu; Saved projects opens the same library.
    await page.getByTestId('home-saved-projects').click();
    await expect(page.getByTestId('saved-library-modal')).toContainText('Aria Vanguard');
    await page.locator('[data-testid^="load-saved-"]').first().click();
    await expect(page.getByTestId('character-name-input')).toHaveValue('Aria Vanguard');

    // Export Modal: JSON preview + GLB export validation
    await page.getByTestId('btn-export').click();
    const jsonPreview = await page.getByTestId('export-json-preview').textContent();
    expect(jsonPreview).toContain('"Aria Vanguard"');

    await expect(page.getByTestId('download-glb-btn')).toBeDisabled();
    await expect(page.getByTestId('export-glb-btn')).toBeDisabled();
    releaseModel();
    await expectAssembled('body_female_anya');
    await expect(page.getByTestId('download-glb-btn')).toBeEnabled({timeout: 15000});
    const [glbDownload] = await Promise.all([
      page.waitForEvent('download', {timeout: 90_000}),
      page.getByTestId('download-glb-btn').click(),
    ]);
    expect(glbDownload.suggestedFilename()).toContain('.glb');
    await expect(page.getByTestId('glb-export-status')).toContainText('62 bones', {
      timeout: 15_000,
    });
    await page.getByTestId('export-modal').locator('button').first().click();

    // Import Modal: rejects invalid JSON, accepts valid JSON
    await page.getByTestId('btn-import').click();
    await page.getByTestId('import-json-textarea').fill('{invalid');
    await page.getByTestId('confirm-import-btn').click();
    await expect(page.getByTestId('import-error-message')).toContainText('Malformed JSON');

    await page.getByTestId('import-json-textarea').fill(jsonPreview!);
    await page.getByTestId('confirm-import-btn').click();
    await expect(page.getByTestId('import-modal')).toHaveCount(0);

    await expect(page.locator('.character-grid[aria-label="Character"] button')).toHaveText(['Body', 'Face', 'Hair', 'Eyes', 'Skin', 'Details']);
    await page.getByTestId('category-skin').click();
    await expect(page.getByTestId('skin-color-picker')).toBeVisible();
    await page.getByTestId('category-eyes').click();
    await expect(page.getByTestId('face-slider-eyeSize')).toBeVisible();

    // Future category empty state
    await page.getByTestId('sidebar-coming-soon-toggle').click();
    await page.getByTestId('category-materials').click();
    await expect(page.getByTestId('future-category-empty-state')).toContainText('Phase 3');

    // Top bar: Copy code gives code for any three.js game, Export GLB triggers a valid download
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.getByTestId('copy-code-btn').click();
    await expect(page.getByTestId('copy-code-btn')).toContainText('Copied');
    const snippet = await page.evaluate(() => navigator.clipboard.readText());
    expect(snippet).toContain('GLTFLoader');
    expect(snippet).toContain('/aria_vanguard.glb');
    // The export dialog also has the editable runtime version.
    await page.getByTestId('btn-export').click();
    await page.getByTestId('code-runtime').click();
    await expect(page.getByTestId('export-code-text')).toContainText('spawnCharacter');
    await expect(page.getByTestId('export-code-text')).toContainText('"schemaVersion": 1');
    await page.keyboard.press('Escape');
    const [bottomGlbDownload] = await Promise.all([
      page.waitForEvent('download', {timeout: 90_000}),
      page.getByTestId('export-glb-btn').click(),
    ]);
    expect(bottomGlbDownload.suggestedFilename()).toContain('.glb');

    // Clicking New returns to the Male / Female / Non-Human first page
    await page.getByTestId('btn-new-character').click();
    await expect(page.getByTestId('unsaved-changes-dialog')).toBeVisible();
    await page.getByTestId('btn-unsaved-dont-save').click();
    await expect(page.getByTestId('start-screen')).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('Testing Playground spawns runtime character and verifies exported GLB side-by-side', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });

    await page.goto(PLAYGROUND_URL, { waitUntil: 'networkidle' });

    await expect(page.getByTestId('pg-status')).toContainText('Verified: Runtime vs Exported GLB', {
      timeout: 15_000,
    });
    await expect(page.getByTestId('pg-runtime-metrics')).toContainText('Bones: 62');
    await expect(page.getByTestId('pg-exported-metrics')).toContainText('Bones: 62');

    await page.getByTestId('pg-turntable-btn').click();
    await page.waitForTimeout(300);

    expect(errors).toEqual([]);
  });
});

test('production previews serve the signed legacy inventory plus pinned, labelled previews', async ({request}) => {
  for (const server of [CREATOR_URL, PLAYGROUND_URL]) {
    const source = await (await request.get(server+'/assets/library-provenance.json')).json();
    expect(source.channel).toBe('legacy');
    expect(source.preview.channel).toBe('preview');
    const registry = await (await request.get(server+'/assets/registry.json')).json();
    const signed = registry.assets.filter((a: {assetQuality: string}) => a.assetQuality !== 'temporary_dev');
    expect(signed.map((a: {id:string}) => a.id)).toEqual(['body_female_anya']);
    expect(registry.assets.some((a: {id:string}) => a.id === 'body_male_alex')).toBe(false);
    expect(registry.assets.some((a: {id:string}) => a.id === 'body_male_alex_v2')).toBe(true);
    expect((await request.get(server+'/assets/bodies/male/alex_body.glb', { headers: { Accept: 'model/gltf-binary' } })).status()).toBe(404);
    for (const asset of signed) expect(source.files[asset.modelUrl]).toMatch(/^[a-f0-9]{64}$/);
    // Everything else is an in-review preview whose bytes are pinned.
    for (const asset of registry.assets.filter((a: {assetQuality: string}) => a.assetQuality === 'temporary_dev'))
      expect(source.preview.files[asset.modelUrl].sha256).toMatch(/^[a-f0-9]{64}$/);
  }
});
