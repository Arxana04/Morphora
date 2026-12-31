// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';
import { TOOLS, createMcpServer, createToolHandlers, runStdioServer } from '../../packages/morphora-mcp/lib/mcp-server.mjs';
import { STUDIO_COMMANDS } from '../../packages/morphora-mcp/lib/protocol.mjs';
import { makeTriangleGlb } from './glb-fixture';

const PNG_1PX =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

function fakeClient(results: Record<string, unknown> = {}) {
  return {
    health: vi.fn(async () => ({ bridge: 'ready', url: 'http://localhost:5173', browserConnected: true })),
    command: vi.fn(async (command: string, _args?: unknown) => {
      const value = results[command];
      if (value instanceof Error) throw value;
      return value ?? { ok: true };
    }),
    upload: vi.fn(async (_data: Uint8Array, _type: string, _name: string) => '00000000-0000-0000-0000-000000000000'),
  };
}

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'morphora-mcp-'));

async function initialized(handlers = createToolHandlers({ client: fakeClient() })) {
  const server = createMcpServer({ handlers });
  await server.handleMessage({ jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
  return server;
}

describe('MCP protocol', () => {
  it('negotiates the protocol version and lists tools with valid schemas', async () => {
    const server = createMcpServer({ handlers: createToolHandlers({ client: fakeClient() }) });
    const init = await server.handleMessage({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05' } });
    expect(init?.result.protocolVersion).toBe('2024-11-05');
    expect(init?.result.capabilities.tools).toBeDefined();
    expect(init?.result.instructions).toContain('img2threejs');
    const future = await server.handleMessage({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '2099-01-01' } });
    expect(future?.result.protocolVersion).toBe('2025-11-25');
    expect(await server.handleMessage({ jsonrpc: '2.0', method: 'notifications/initialized' })).toBeNull();

    const list = await server.handleMessage({ jsonrpc: '2.0', id: 3, method: 'tools/list' });
    const tools = list?.result.tools as typeof TOOLS;
    expect(tools).toHaveLength(24);
    for (const tool of tools) {
      expect(tool.name).toMatch(/^morphora_[a-z_]+$/);
      expect(tool.description.length).toBeGreaterThan(20);
      expect(tool.inputSchema.type).toBe('object');
    }
  });

  it('has a handler for every tool', () => {
    const handlers = createToolHandlers({ client: fakeClient() });
    for (const tool of TOOLS) expect(handlers).toHaveProperty(tool.name);
    expect(STUDIO_COMMANDS).toContain('import_model');
  });

  it('lists every MCP tool and package in the root README', () => {
    const readme = fs.readFileSync(path.resolve(process.cwd(), 'README.md'), 'utf8');
    const toolSection = readme.split('| Tool | What it does |')[1]?.split(/\r?\n\r?\n/)[0] ?? '';
    const documentedTools = toolSection
      .split(/\r?\n/)
      .filter((line) => line.startsWith('| `'))
      .flatMap((line) => [...(line.split('|')[1] ?? '').matchAll(/`(morphora_[a-z_]+)`/g)].map((m) => m[1]))
      .sort();
    expect(documentedTools).toEqual(TOOLS.map((tool) => tool.name).sort());

    const packageSection = readme.split('| Package | Responsibility |')[1]?.split(/\r?\n\r?\n/)[0] ?? '';
    const documentedPackages = [...packageSection.matchAll(/\(packages\/([^)]+)\)/g)].map((m) => m[1]).sort();
    const actualPackages = fs
      .readdirSync(path.resolve(process.cwd(), 'packages'), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    expect(documentedPackages).toEqual(actualPackages);
  });

  it('returns JSON-RPC errors for bad requests and tool errors as isError results', async () => {
    const pre = createMcpServer({ handlers: createToolHandlers({ client: fakeClient() }) });
    const early = await pre.handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'morphora_status' } });
    expect(early?.error?.code).toBe(-32002);

    const server = await initialized(createToolHandlers({ client: fakeClient({ get_state: new Error('Studio exploded') }) }));
    expect((await server.handleMessage({ jsonrpc: '2.0', id: 2, method: 'nope' }))?.error?.code).toBe(-32601);
    expect((await server.handleMessage({ id: 3 }))?.error?.code).toBe(-32600);
    const unknown = await server.handleMessage({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'constructor' } });
    expect(unknown?.error?.code).toBe(-32602);
    const failed = await server.handleMessage({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'morphora_get_character' } });
    expect(failed?.result).toEqual({ content: [{ type: 'text', text: 'Studio exploded' }], isError: true });
  });

  it('speaks newline-delimited JSON over stdio', async () => {
    const input = new PassThrough();
    const output = new PassThrough();
    const lines: string[] = [];
    output.on('data', (chunk) => lines.push(...String(chunk).split('\n').filter(Boolean)));
    runStdioServer({ input, output, server: await initialized() });
    input.write('{"jsonrpc":"2.0","id":7,"method":"ping"}\n{not json}\n');
    await new Promise((resolve) => setTimeout(resolve, 30));
    // Replies may arrive in any order (JSON-RPC matches them by id).
    const replies = lines.map((line) => JSON.parse(line));
    expect(replies).toContainEqual({ jsonrpc: '2.0', id: 7, result: {} });
    expect(replies.find((r) => r.id === null)?.error.code).toBe(-32700);
  });
});

describe('MCP tool handlers', () => {
  it('returns screenshots as image content', async () => {
    const client = fakeClient({ screenshot: { dataUrl: `data:image/png;base64,${PNG_1PX}`, summary: 'front view' } });
    const content = await createToolHandlers({ client }).morphora_screenshot({ view: 'front' });
    expect(content[0]).toEqual({ type: 'image', data: PNG_1PX, mimeType: 'image/png' });
    expect(client.command).toHaveBeenCalledWith('screenshot', { view: 'front' });
  });

  it('saves the reference photo to a local file img2threejs can read', async () => {
    const dir = tmp();
    const client = fakeClient({ get_reference_image: { name: 'cat.png', dataUrl: `data:image/png;base64,${PNG_1PX}` } });
    const content = await createToolHandlers({ client, tmpDir: dir }).morphora_get_reference_image({});
    const file = /saved to (.+)$/.exec(String(content[1]?.text))![1]!;
    expect(file.startsWith(path.join(dir, 'morphora'))).toBe(true);
    expect(fs.readFileSync(file).toString('base64')).toBe(PNG_1PX);
  });

  it('sends a picture, or the loaded reference, for a character match', async () => {
    const dir = tmp();
    const file = path.join(dir, 'hero.png');
    fs.writeFileSync(file, Buffer.from(PNG_1PX, 'base64'));
    const client = fakeClient();
    const handlers = createToolHandlers({ client, workspace: dir });
    await handlers.morphora_character_from_image({ path: file, body: 'female' });
    expect(client.command).toHaveBeenLastCalledWith('character_from_image', { body: 'female', blobId: '00000000-0000-0000-0000-000000000000', name: 'hero.png' });
    await handlers.morphora_character_from_image({ apply: false });
    expect(client.command).toHaveBeenLastCalledWith('character_from_image', { apply: false });
    expect(client.upload).toHaveBeenCalledTimes(1);
    await handlers.morphora_character_from_image({ path: file, facePath: file, headBackPath: file, bodyBackPath: file, sidePath: file, scoreOnly: true });
    const id = '00000000-0000-0000-0000-000000000000';
    expect(client.command).toHaveBeenLastCalledWith('character_from_image', { name: 'hero.png', blobId: id, faceBlobId: id, headBackBlobId: id, bodyBackBlobId: id, sideBlobId: id, scoreOnly: true });
    client.command.mockClear();
    await handlers.morphora_character_from_image({ paths: Array(20).fill(file), body: 'male' });
    expect(client.command).toHaveBeenCalledTimes(21);
    expect(client.command).toHaveBeenNthCalledWith(1, 'set_reference_image', { name: 'hero.png', blobId: id, add: false });
    expect(client.command).toHaveBeenNthCalledWith(20, 'set_reference_image', { name: 'hero.png', blobId: id, add: true });
    expect(client.command).toHaveBeenLastCalledWith('character_from_image', { body: 'male' });
    await expect(handlers.morphora_character_from_image({ path: file, paths: [file] })).rejects.toThrow(/either/);
  });

  it('uploads a GLB and imports it as a prop', async () => {
    const dir = tmp();
    const file = path.join(dir, 'sword.glb');
    fs.writeFileSync(file, Buffer.from(makeTriangleGlb()));
    const client = fakeClient({ import_model: { imported: { id: 'prop_1' } } });
    await createToolHandlers({ client, workspace: dir }).morphora_import_model({ path: file, placement: 'hand_r', size: 0.6 });
    expect(client.upload.mock.calls[0]![1]).toBe('model/gltf-binary');
    expect(client.command).toHaveBeenCalledWith(
      'import_model',
      expect.objectContaining({ name: 'sword', placement: 'hand_r', size: 0.6 }),
    );
  });

  it('validates local paths before reading anything', async () => {
    const dir = tmp();
    const handlers = createToolHandlers({ client: fakeClient(), workspace: dir });
    await expect(handlers.morphora_import_model({ path: 'relative.glb' })).rejects.toThrow(/absolute/);
    await expect(handlers.morphora_import_model({ path: path.join(dir, 'missing.glb') })).rejects.toThrow();
    fs.writeFileSync(path.join(dir, 'notes.txt'), 'hi');
    await expect(handlers.morphora_import_model({ path: path.join(dir, 'notes.txt') })).rejects.toThrow(/\.glb/);
    fs.writeFileSync(path.join(dir, 'fake.png'), 'not really a png');
    await expect(handlers.morphora_set_reference_image({ path: path.join(dir, 'fake.png') })).rejects.toThrow(/not a PNG/);
    fs.writeFileSync(path.join(dir, 'fake.glb'), '{"asset":{"version":"2.0"}}');
    await expect(handlers.morphora_import_model({ path: path.join(dir, 'fake.glb') })).rejects.toThrow(/not a binary glTF/);
    // A real PNG with the wrong extension is uploaded with its real type.
    const client = fakeClient();
    fs.writeFileSync(path.join(dir, 'photo.jpg'), Buffer.from(PNG_1PX, 'base64'));
    await createToolHandlers({ client, workspace: dir }).morphora_set_reference_image({ path: path.join(dir, 'photo.jpg') });
    expect(client.upload.mock.calls[0]![1]).toBe('image/png');
  });

  it('writes GLB exports only to a safe, explicit location', async () => {
    const dir = tmp();
    const glb = Buffer.from(makeTriangleGlb()).toString('base64');
    const handlers = createToolHandlers({ workspace: dir, client: fakeClient({ export_character: { base64: glb } }) });
    const out = path.join(dir, 'hero.glb');
    await handlers.morphora_export_character({ format: 'glb', outputPath: out });
    expect(fs.readFileSync(out).readUInt32LE(0)).toBe(0x46546c67);
    await expect(handlers.morphora_export_character({ format: 'glb', outputPath: out })).rejects.toThrow(/overwrite/);
    await expect(handlers.morphora_export_character({ format: 'glb', outputPath: 'hero.glb' })).rejects.toThrow(/absolute/);
    await expect(
      handlers.morphora_export_character({ format: 'glb', outputPath: path.join(dir, 'nope/hero.glb') }),
    ).rejects.toThrow(/does not exist/);
  });
});
