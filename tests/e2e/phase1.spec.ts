import { expect, test } from '@playwright/test';

const CREATOR_URL = 'http://localhost:4173';
const PLAYGROUND_URL = 'http://localhost:4174';

test.describe('Phase 1 Acceptance Verification', () => {
  test('Anime models opens registered models and returns home', async ({ page }) => {
    await page.goto(CREATOR_URL);
    const actions = page.getByRole('navigation', { name: 'Primary actions' });
    await expect(actions.getByRole('button').nth(1)).toHaveText('Anime models');
    await page.getByTestId('home-anime-models').click();
    await expect(page.getByRole('heading', { name: 'Anime models' })).toBeVisible();
    for (const id of ['body_male_alex', 'body_female_anya']) {
      await expect(page.getByTestId('anime-' + id)).toBeEnabled();
    }
    await expect(page.getByTestId('anime-body_male_alex_v2')).toHaveCount(0);
    await expect(page.getByTestId('anime-body_female_anya_v2')).toHaveCount(0);
    await page.getByTestId('start-back-home-btn').click();
    await expect(actions).toBeVisible();
  });

  test('Back returns from the female body editor to the previous selection screen', async ({ page }) => {
    await page.goto(CREATOR_URL);
    const back = page.getByRole('banner').getByRole('button', { name: 'Back', exact: true });
    await page.getByTestId('home-create-character').click();
    await page.getByTestId('choose-archetype-female').click();
    await back.click();
    await expect(page.getByTestId('choose-archetype-female')).toBeVisible();

    await page.getByTestId('start-back-home-btn').click();
    await page.getByTestId('home-anime-models').click();
    await page.getByTestId('anime-body_female_anya').click();
    const name = page.getByTestId('character-name-input');
    await name.fill('Ada');
    const leave = page.getByRole('dialog', { name: 'Save changes before leaving?' });
    await back.click();
    await leave.getByRole('button', { name: 'Keep editing' }).click();
    await expect(leave).toBeHidden();
    await expect(name).toHaveValue('Ada');
    await back.click();
    await leave.getByRole('button', { name: 'Discard changes' }).click();
    await expect(page.getByTestId('anime-body_female_anya')).toBeVisible();
  });

  test('Anime models includes Alex v2 in development', async ({ page }) => {
    await page.goto(process.env.CI ? 'http://localhost:4175' : 'http://localhost:5173');
    await page.getByTestId('home-anime-models').click();
    await expect(page.getByTestId('anime-body_female_anya_v2')).toBeEnabled();
    await page.getByTestId('anime-body_male_alex_v2').click();
    await expect(page.getByTestId('technical-asset-info')).toContainText('body_male_alex_v2');
  });

  test('Creator Studio loads 3D character, supports camera/gender/morphs/undo/save/export/import', async ({
    page,
  }) => {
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

    await page.goto(CREATOR_URL, { waitUntil: 'networkidle' });

    // Hero home page opens first; clicking "Create new character" opens archetype selection
    await expect(page.getByTestId('home-screen')).toBeVisible();
    await page.getByTestId('home-create-character').click();

    // First archetype page must show Male, Female, Non-Human selection
    await expect(page.getByTestId('start-screen')).toBeVisible();
    await expect(page.getByTestId('choose-archetype-male')).toBeEnabled();
    await expect(page.getByTestId('choose-archetype-female')).toBeEnabled();
    await expect(page.getByTestId('choose-archetype-nonhuman')).toBeDisabled();

    // Selecting Male opens the Base Body studio preface
    await page.getByTestId('choose-archetype-male').click();

    // Wait for character load & render stats to populate
    const statsBar = page.getByTestId('render-stats-bar');
    await expect(statsBar).toBeVisible();
    await expect(statsBar).toContainText('Bones 62', { timeout: 15_000 });
    await expect(statsBar).toContainText('Tris 148,968');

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

    // Unsupported morph control must be clearly disabled
    const unsupportedSlider = page.getByTestId('morph-neckThickness-slider');
    await expect(unsupportedSlider).toBeDisabled();
    await expect(page.getByTestId('morph-neckThickness-disabled-badge')).toBeVisible();

    // Supported morph slider alters value and enables Undo
    const muscularSlider = page.getByTestId('morph-muscularity-number');
    await muscularSlider.fill('0.91');
    await expect(page.getByTestId('btn-undo')).toBeEnabled();

    // Gender switch to Female loads female asset and updates 5 female presets
    await page.getByTestId('gender-female').click();
    await expect(page.getByTestId('preset-female_petite')).toBeVisible();
    await expect(page.getByTestId('technical-asset-info')).toContainText('body_female_anya', {
      timeout: 10_000,
    });

    // Undo restores male configuration, Redo restores female configuration
    await page.getByTestId('btn-undo').click();
    await expect(page.getByTestId('technical-asset-info')).toContainText('body_male_alex', {
      timeout: 10_000,
    });
    await page.getByTestId('btn-redo').click();
    await expect(page.getByTestId('technical-asset-info')).toContainText('body_female_anya', {
      timeout: 10_000,
    });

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
    await page.getByTestId('home-anime-models').click();
    await expect(page.getByRole('button', { name: /Aria Vanguard/ })).toBeVisible();
    await page.getByTestId('start-back-home-btn').click();
    await page.getByTestId('home-saved-projects').click();
    await expect(page.getByTestId('saved-library-modal')).toContainText('Aria Vanguard');
    await page.locator('[data-testid^="load-saved-"]').first().click();
    await expect(page.getByTestId('character-name-input')).toHaveValue('Aria Vanguard');

    // Export Modal: JSON preview + GLB export validation
    await page.getByTestId('btn-export').click();
    const jsonPreview = await page.getByTestId('export-json-preview').textContent();
    expect(jsonPreview).toContain('"Aria Vanguard"');

    await expect(page.getByTestId('download-glb-btn')).toBeDisabled();
    await expect(page.getByTestId('bottom-export-glb-btn')).toBeDisabled();
    releaseModel();
    await expect(page.getByTestId('download-glb-btn')).toBeEnabled({timeout: 15000});
    const [glbDownload] = await Promise.all([
      page.waitForEvent('download'),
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

    // Future category empty state
    await page.getByTestId('category-hair').click();
    await expect(page.getByTestId('future-category-empty-state')).toContainText('Phase 2');

    // Bottom quick export bar: Copy code disabled, Export GLB triggers valid download
    await expect(page.getByTestId('bottom-copy-code-btn')).toBeDisabled();
    const [bottomGlbDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('bottom-export-glb-btn').click(),
    ]);
    expect(bottomGlbDownload.suggestedFilename()).toContain('.glb');

    // Clicking New returns to the Male / Female / Non-Human first page
    await page.getByTestId('btn-new-character').click();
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

test('production previews serve the pinned legacy inventory only', async ({request}) => {
  for (const server of [CREATOR_URL, PLAYGROUND_URL]) {
    const source = await (await request.get(server+'/assets/library-provenance.json')).json();
    expect(source.channel).toBe('legacy');
    const registry = await (await request.get(server+'/assets/registry.json')).json();
    expect(registry.assets).toHaveLength(4);
    for (const asset of registry.assets) {
      expect(source.files[asset.modelUrl]).toMatch(/^[a-f0-9]{64}$/);
      expect(asset.assetQuality).not.toBe('temporary_dev');
    }
  }
});
