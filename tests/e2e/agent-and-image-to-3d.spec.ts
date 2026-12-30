import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { createBridgeClient } from '../../packages/morphora-mcp/lib/bridge-client.mjs';
import { readServers } from '../../packages/morphora-mcp/lib/bridge.mjs';
import { makeTriangleGlb } from '../unit/glb-fixture';

const CREATOR_URL = 'http://localhost:4173';
const STATE_FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.morphora/agent.json');

// Vite publishes the numeric loopback address on IPv4-first systems.
// Keep the exact preview port so the dev studio cannot receive these commands.
function previewServer() {
  const server = readServers(STATE_FILE).find((s) =>
    s.url === CREATOR_URL || s.url === 'http://127.0.0.1:4173');
  if (!server) throw new Error(`No bridge for ${CREATOR_URL} in ${STATE_FILE}`);
  return server;
}

function clientForPreview() {
  const server = previewServer();
  return createBridgeClient({ env: { MORPHORA_URL: server.url, MORPHORA_TOKEN: server.token } });
}

test('Image → 3D import and AI assistant bridge drive the live studio', async ({ page }) => {
  if (process.env.CI) test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  // Skip the once-per-session brand intro, then leave the studio home menu.

  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));

  await page.goto(`${CREATOR_URL}/#/studio`, { waitUntil: 'networkidle' });

  await page.getByTestId('home-create-character').click();
  await expect(page.getByTestId('morphora-logo').first()).toBeVisible();
  await page.getByTestId('choose-archetype-male').click();
  await expect(page.getByTestId('render-stats-bar')).toContainText('Bones 62', { timeout: 30_000 });

  // ── Image → 3D: manual GLB import ───────────────────────────────
  await page.getByTestId('category-imageTo3d').click();
  await expect(page.getByTestId('image-to-3d-panel')).toBeVisible();
  await page.getByTestId('create-step-4').click();
  await expect(page.getByTestId('img2threejs-prompt')).toContainText('morphora_import_model');
  await page.getByTestId('prop-placement-select').selectOption('hand_r');
  await page.getByTestId('glb-dropzone').locator('input[type=file]').setInputFiles({
    name: 'crystal.glb',
    mimeType: 'model/gltf-binary',
    buffer: Buffer.from(makeTriangleGlb()),
  });
  await expect(page.getByTestId('prop-list')).toContainText('crystal');

  // An unsafe model (external buffer URI) is refused with a clear message.
  await page.getByTestId('glb-dropzone').locator('input[type=file]').setInputFiles({
    name: 'sneaky.glb',
    mimeType: 'model/gltf-binary',
    buffer: Buffer.from(makeTriangleGlb({ externalBufferUri: 'https://example.com/steal.bin' })),
  });
  await expect(page.getByTestId('image-to-3d-error')).toContainText(/external/i);
  await expect(page.getByTestId('prop-list').locator('li')).toHaveCount(1);

  // Reference photo shows up in the viewport.
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  );
  await page.getByTestId('reference-dropzone').locator('input[type=file]').setInputFiles({
    name: 'reference.png',
    mimeType: 'image/png',
    buffer: png,
  });
  await expect(page.getByTestId('reference-card')).toBeVisible();

  // ── AI assistant bridge ─────────────────────────────────────────
  await page.getByTestId('create-with-assistant').click();
  await expect(page.getByTestId('assistant-status')).toHaveAttribute('data-state', 'ready', { timeout: 15_000 });
  const indicator = page.getByTestId('mcp-connected');
  await expect(indicator).toHaveCount(0);
  const preview = previewServer();
  const mcp = spawn(process.execPath, [path.resolve('packages/morphora-mcp/bin/morphora-mcp.mjs')], {
    env: { ...process.env, MORPHORA_URL: preview.url, MORPHORA_TOKEN: preview.token },
  });
  try {
    mcp.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }) + '\n');
    mcp.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
    await expect(indicator).toBeVisible();
    await expect(page.getByTestId('assistant-status')).toHaveAttribute('data-state', 'connected');
  } finally {
    mcp.stdin.end();
  }
  await expect(indicator).toHaveCount(0);
  await expect(page.getByTestId('assistant-status')).toHaveAttribute('data-state', 'ready');
  await page.getByTestId('assistant-tab-codex').click();
  await expect(page.getByTestId('assistant-panel')).toContainText('mcp_servers.morphora');

  const agent = clientForPreview();
  expect(await agent.health()).toMatchObject({ browserConnected: true });

  const edit = await agent.command('update_character', { name: 'Agent Hero', height: 1.9, morphs: { muscularity: 0.8 } });
  expect(edit.applied).toHaveLength(3);
  expect(edit.loadError).toBeNull();
  await expect(page.getByTestId('assistant-activity')).toContainText('Edited name, height, morphs');

  const state = await agent.command('get_state');
  expect(state.character).toMatchObject({ name: 'Agent Hero', heightMeters: 1.9 });
  expect(state.props).toHaveLength(1);
  expect(state.canUndo).toBe(true);

  const shot = await agent.command('screenshot', { view: 'front' });
  expect(shot.dataUrl).toMatch(/^data:image\/png;base64,/);
  expect(Buffer.from(shot.dataUrl.split(',')[1], 'base64').length).toBeGreaterThan(5_000);

  const reference = await agent.command('get_reference_image');
  expect(reference.dataUrl).toBe(`data:image/png;base64,${png.toString('base64')}`);

  // Agent import goes through the same safety checks as the UI.
  const blobId = await agent.upload(Buffer.from(makeTriangleGlb()), 'model/gltf-binary', 'agent-shield');
  const imported = await agent.command('import_model', { blobId, name: 'agent-shield', placement: 'back', size: 0.9 });
  expect(imported.imported).toMatchObject({ placement: 'back', size: 0.9, source: 'agent' });
  await page.getByTestId('category-imageTo3d').click();
  await expect(page.getByTestId('prop-list').locator('li')).toHaveCount(2);

  // One undo reverts the whole agent edit.
  await agent.command('history', { action: 'undo' });
  const undone = await agent.command('get_state');
  expect(undone.character.name).not.toBe('Agent Hero');

  // Hair design: one call is one undo step, and bad values are explained.
  const hair = await agent.command('design_hair', { style: 'spiky', baseColor: '#E8C84A', settings: { volume: 5 }, locks: [{ points: [[0, 19, 2], [0, 27, 6]], width: 3 }] });
  expect(hair.hairDesign).toMatchObject({ style: 'spiky', baseColor: '#E8C84A', volume: 1 });
  expect(hair.warnings).toEqual(['volume adjusted to 1']);
  expect(hair.loadError).toBeNull();
  await expect(agent.command('design_hair', { baseColor: 'gold' })).rejects.toThrow(/baseColor/);
  await agent.command('history', { action: 'undo' });
  expect((await agent.command('get_state')).character.hairDesign).toBeNull();

  // Clothing design: pieces merge, one call is one undo step, and values outside 0..1 are refused.
  const outfit = await agent.command('design_outfit', { top: { kind: 'jacket', collar: 'high', color: '#100F18' }, shoes: { kind: 'dress' } });
  expect(outfit.outfitDesign).toMatchObject({ top: { kind: 'jacket', collar: 'high', color: '#100F18' }, shoes: { kind: 'dress' } });
  expect(outfit.loadError).toBeNull();
  await expect(agent.command('design_outfit', { top: { fit: 3 } })).rejects.toThrow(/top\.fit/);
  expect((await agent.command('design_outfit', { shoes: null })).outfitDesign).not.toHaveProperty('shoes');
  await agent.command('history', { action: 'undo' });
  await agent.command('history', { action: 'undo' });
  expect((await agent.command('get_state')).character.outfitDesign).toBeNull();

  // Motion from a file, posed at one moment.
  const motionId = await agent.upload(fs.readFileSync('tests/fixtures/kimodo-wave.npz'), 'application/x-npz', 'wave');
  const motion = await agent.command('play_motion', { blobId: motionId, name: 'wave', at: 0.4 });
  expect(motion).toMatchObject({ motion: 'wave', inPlace: true, playing: false, at: 0.4 });
  await expect(agent.command('play_motion', { clip: 'Moonwalk' })).rejects.toThrow(/Unknown clip/);
  expect(await agent.command('play_motion', { clip: 'Rest' })).toMatchObject({ motion: 'Rest' });

  // A held object gets its outline, takes it along when removed, and stays gripped in a library pose.
  const draws = async () => Number((await page.getByTestId('render-stats-bar').innerText()).match(/Draws\s*(\d+)/)![1]);
  await page.waitForTimeout(1200);
  const without = await draws();
  const staffId = await agent.upload(new Uint8Array(makeTriangleGlb()), 'model/gltf-binary', 'staff.glb');
  const staff = await agent.command('import_model', { blobId: staffId, name: 'staff', placement: 'hand_r', grip: 0.5 });
  await expect.poll(draws).toBeGreaterThan(without + 1);
  expect((await agent.command('pose', { body: 'standing' })).pose.joints.rightIndex1.flex).toBeGreaterThan(60);
  await agent.command('update_prop', { id: staff.imported.id, remove: true });
  await expect.poll(draws).toBe(without);

  // Poses stay inside human ranges, animations carry every key, and one call is one undo step.
  const posed = await agent.command('pose', { body: 'standing', hands: { right: 'point' }, expression: 'smirk', joints: { leftLowerArm: { flex: 400 } } });
  expect(posed.warnings.join()).toContain('used 150°');
  expect(posed.pose.joints.leftLowerArm.flex).toBe(150);
  const animated = await agent.command('pose', { animation: { duration: 2, keys: [{ time: 0, body: 'guard' }, { time: 1, body: 'punch' }, { time: 2, body: 'guard' }] } });
  expect(animated.animation).toEqual({ duration: 2, loop: true, keys: [0, 1, 2] });
  await expect(agent.command('pose', { body: 'moonwalk' })).rejects.toThrow(/Unknown body pose/);
  await agent.command('history', { action: 'undo' });
  expect((await agent.command('pose', {})).animation).toBeNull();

  await expect(agent.command('update_character', { height: 'tall' })).rejects.toThrow(/finite number/);
  expect(fs.existsSync(STATE_FILE)).toBe(true);
  expect(errors).toEqual([]);
});

for (const gender of ['male', 'female'] as const)
  test('every joint, finger and face control moves on ' + gender, async ({ page }) => {
    test.setTimeout(300_000);
    await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
    await page.goto(CREATOR_URL + '/#/studio');
    await page.getByTestId('home-create-character').click();
    await page.getByTestId('choose-archetype-' + gender).click();
    await expect(page.getByTestId('export-glb-btn')).toBeEnabled({ timeout: 30_000 });
    const agent = clientForPreview();
    await expect.poll(async () => (await agent.health()).browserConnected, { timeout: 15_000 }).toBe(true);
    const check = await agent.command('pose', { check: true });
    expect(check.problems).toEqual([]);
    expect(check.works).toBe(check.total);
    expect(check.total).toBe(74); // Includes independent cheekLift and eyeRelax channels.
  });
