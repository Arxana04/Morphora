import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import test from 'node:test';
import { createMcpServer, createToolHandlers, TOOLS } from '../lib/mcp-server.mjs';
import { createAgentBridge } from '../lib/bridge.mjs';
import { createBridgeClient } from '../lib/bridge-client.mjs';
import { drawWithAntigravity } from '../lib/antigravity.mjs';
import { puppetFormats } from '../lib/live-export.mjs';
import { runCli } from '../lib/subprocess.mjs';
import { decodeImage } from '../lib/boundaries.mjs';
import { STUDIO_COMMANDS } from '../lib/protocol.mjs';

function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const png = Buffer.from('89504e470d0a1a0a', 'hex');
const dataUrl = 'data:image/png;base64,' + png.toString('base64');
const rpc = (method, params) => ({ jsonrpc: '2.0', id: 1, method, params });
const read = ['status', 'capabilities', 'get_character', 'list_assets', 'sheet_status'];
const additive = ['import_model', 'get_reference_image', 'screenshot'];
const remote = ['generate_sheet', 'character_from_image'];
const commands = {
  status: 'health', capabilities: null, get_character: 'get_state', sheet_status: 'sheet_plan',
  generate_sheet: 'sheet_task',
};

test('registry refuses incomplete declarations', () => {
  assert.equal(TOOLS.length, 24);
  assert.deepEqual(Object.keys(createToolHandlers()).sort(), TOOLS.map(t => t.name).sort());
  for (const key of ['readOnlyHint', 'destructiveHint', 'openWorldHint', 'idempotentHint']) {
    const tool = structuredClone(TOOLS[0]);
    delete tool.annotations[key];
    assert.throws(() => createMcpServer({ tools: [tool] }), /Missing/);
  }
  assert.throws(() => createMcpServer({ handlers: {} }), /handler/);
  assert.ok(STUDIO_COMMANDS.includes('sheet_job'));
});

for (const tool of TOOLS) test(tool.name, async t => {
  const name = tool.name.slice('morphora_'.length);
  const readonly = read.includes(name);
  assert.deepEqual(tool.annotations, {
    readOnlyHint: readonly, destructiveHint: !readonly && !additive.includes(name),
    openWorldHint: remote.includes(name), idempotentHint: readonly,
  });
  const dir = temp(t), photo = path.join(dir, 'photo.png'), model = path.join(dir, 'model.glb');
  fs.writeFileSync(photo, png);
  fs.writeFileSync(model, Buffer.concat([Buffer.from('glTF'), Buffer.alloc(8)]));
  const inputs = {
    history: { action: 'undo' }, update_character: { name: 'Mira' }, import_model: { path: model },
    update_prop: { id: 'prop', remove: true }, set_reference_image: { path: photo }, export_character: { format: 'json' },
    sheet_submit: { sheet: 'master', path: photo }, generate_sheet: { sheet: 'master' },
  };
  const calls = [];
  const client = {
    async health() { calls.push('health'); return { browserConnected: false }; },
    async upload() { calls.push('upload'); return 'blob'; },
    async command(command, args) {
      calls.push(command);
      assert.ok(STUDIO_COMMANDS.includes(command));
      if (command === 'sheet_task') throw Error('Generation not authorized');
      if (name === 'sheet_status') assert.deepEqual(args, { brief: true });
      if (name === 'update_character') assert.deepEqual(args, inputs.update_character);
      return { dataUrl, json: '{}' };
    },
  };
  const server = createMcpServer({ handlers: createToolHandlers({ client, tmpDir: dir, workspace: dir }) });
  await server.handleMessage(rpc('initialize'));
  const invoke = args => server.handleMessage(rpc('tools/call', { name: tool.name, arguments: args }));
  assert.equal((await invoke({ unknown: true })).result.isError, true);
  assert.deepEqual(calls, []);
  const result = await invoke(inputs[name] ?? {});
  assert.equal(result.result.isError, name === 'generate_sheet');
  const command = Object.hasOwn(commands, name) ? commands[name] : name;
  assert.equal(calls.at(-1), command ?? undefined);
  if (readonly) {
    assert.deepEqual(await invoke({}), result);
    assert.deepEqual(calls, command ? [command, command] : []);
    assert.deepEqual(fs.readdirSync(dir).sort(), ['model.glb', 'photo.png']);
  }
});

test('workspace escape, links, malformed images and remote endpoints fail closed', async t => {
  const root = temp(t), outside = temp(t);
  const photo = path.join(outside, 'a.png');
  fs.writeFileSync(photo, png);
  fs.symlinkSync(outside, path.join(root, 'link'));
  fs.symlinkSync(photo, path.join(root, 'a.png'));
  const handlers = createToolHandlers({ workspace: root });
  for (const file of [photo, root + '/../a.png', root + '/link/a.png', root + '/a.png'])
    await assert.rejects(handlers.morphora_set_reference_image({ path: file }), /workspace|link/);
  await assert.rejects(handlers.morphora_export_character({ format: 'glb', outputPath: root + '/link/model.glb' }), /link/);
  assert.throws(() => decodeImage('data:image/webp;base64,AAAA'));
  assert.throws(() => decodeImage(dataUrl, 1));
  await assert.rejects(createBridgeClient({ env: { MORPHORA_URL: 'https://example.org', MORPHORA_TOKEN: 'test' } }).health(), /local/);
});

test('private package launches with only Node, negotiates, discovers, connects and exits', { timeout: 15000 }, async t => {
  const dir = temp(t);
  for (const file of ['bin', 'lib', 'package.json'])
    fs.cpSync(new URL('../' + file, import.meta.url), path.join(dir, file), { recursive: true });
  const bridge = createAgentBridge({ root: dir, mcpServerPath: '' });
  const httpServer = http.createServer(bridge.middleware);
  t.after(() => { bridge.close(); httpServer.close(); httpServer.closeAllConnections(); });
  httpServer.listen(0, '127.0.0.1');
  await once(httpServer, 'listening');
  const url = 'http://127.0.0.1:' + httpServer.address().port;
  bridge.publish(url);
  const health = url + '/__morphora/agent/health';
  assert.equal((await fetch(health)).status, 401);
  const child = spawn(process.execPath, [path.join(dir, 'bin/morphora-mcp.mjs')], {
    cwd: os.tmpdir(), env: { MORPHORA_BRIDGE_FILE: bridge.stateFile },
  });
  t.after(() => child.kill());
  const exit = once(child, 'exit');
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const send = message => child.stdin.write(JSON.stringify(message) + '\n');
  async function request(method, params) {
    send(rpc(method, params));
    return JSON.parse((await lines.next()).value).result;
  }
  assert.equal((await request('initialize', { protocolVersion: '2025-06-18' })).protocolVersion, '2025-06-18');
  send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  assert.deepEqual((await request('tools/list')).tools, TOOLS);
  const result = await request('tools/call', { name: 'morphora_status' });
  assert.match(result.content[0].text, /no browser tab/);
  child.stdin.end();
  assert.deepEqual(await exit, [0, null]);
  const headers = { 'x-morphora-token': bridge.token };
  let status;
  for (let i = 0; i < 600 && status !== 429; i++) status = (await fetch(health, { headers })).status;
  assert.equal(status, 429);
});

test('CLI rejects unsafe paths, strips secrets and times out', async t => {
  assert.equal(puppetFormats('relative.js').puppetloom, false);
  if (process.getuid) {
    const cli = path.join(temp(t), 'untrusted.js');
    fs.writeFileSync(cli, '');
    fs.chmodSync(cli, 0o777);
    assert.equal(puppetFormats(cli).puppetloom, false);
    assert.throws(() => runCli(cli, [], { timeout: 1000 }), /Invalid/);
  }
  await assert.rejects(drawWithAntigravity({ folder: temp(t), prompt: 'Test', command: 'relative' }), /Invalid/);
  const old = process.env.MORPHORA_TOKEN;
  process.env.MORPHORA_TOKEN = 'test';
  try {
    const result = await runCli(process.execPath, ['-e', 'console.log(Boolean(process.env.MORPHORA_TOKEN))'], { timeout: 3000 });
    assert.equal(result.stdout.trim(), 'false');
  } finally {
    if (old === undefined) delete process.env.MORPHORA_TOKEN;
    else process.env.MORPHORA_TOKEN = old;
  }
  await assert.rejects(runCli(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { timeout: 100 }), /timed out/);
});

test('standalone discovery needs no environment, workspace, studio or optional tools', async t => {
  const dir = temp(t);
  for (const file of ['bin', 'lib', 'package.json'])
    fs.cpSync(new URL('../' + file, import.meta.url), path.join(dir, file), { recursive: true });
  const child = spawn(process.execPath, ['bin/morphora-mcp.mjs'], { cwd: dir, env: {} });
  t.after(() => child.kill());
  const exit = once(child, 'exit');
  const replies = [];
  const lines = createInterface({ input: child.stdout });
  lines.on('line', line => replies.push(JSON.parse(line)));
  const requests = [
    rpc('initialize', { protocolVersion: '2025-11-25' }), rpc('tools/list'),
    rpc('tools/call', { name: 'morphora_capabilities' }), rpc('tools/call', { name: 'morphora_status' }),
  ];
  child.stdin.end(requests.map((msg, id) => JSON.stringify({ ...msg, id })).join('\n') + '\n');
  assert.deepEqual(await exit, [0, null]);
  const results = replies.sort((a, b) => a.id - b.id).map(r => r.result);
  assert.equal(results[0].protocolVersion, '2025-11-25');
  assert.equal(results[1].tools.length, 24);
  assert.deepEqual(JSON.parse(results[2].content[0].text).tools, TOOLS.map(t => t.name));
  assert.equal(results[3].isError, true);
});

test('invalid nested input and notifications cannot dispatch mutations', async () => {
  let edits = 0;
  const server = createMcpServer({ handlers: createToolHandlers({ client: { async command() { edits++; } } }) });
  await server.handleMessage(rpc('initialize'));
  const call = rpc('tools/call', { name: 'morphora_design_hair', arguments: { locks: [{ points: [[1, 2]] }] } });
  assert.equal((await server.handleMessage(call)).result.isError, true);
  delete call.id;
  call.params.arguments = { remove: true };
  assert.equal(await server.handleMessage(call), null);
  assert.equal(edits, 0);
});

test('a failed write is not replayed and the bridge token is redacted', async () => {
  let attempts = 0;
  const token = 'test-only-placeholder';
  const client = createBridgeClient({
    env: { MORPHORA_URL: 'http://localhost:5173', MORPHORA_TOKEN: token },
    fetchImpl: async () => {
      attempts++;
      return new Response(JSON.stringify({ error: token }), { status: 503 });
    },
  });
  await assert.rejects(client.command('save'), /redacted/);
  assert.equal(attempts, 1);
});

test('shutdown aborts pending bridge commands', async () => {
  const session = new AbortController();
  const client = createBridgeClient({
    env: { MORPHORA_URL: 'http://localhost:5173', MORPHORA_TOKEN: 'test' },
    signal: session.signal,
    fetchImpl: async (_, { signal }) => {
      session.abort();
      signal.throwIfAborted();
      throw Error('Request did not stop');
    },
  });
  await assert.rejects(client.command('get_state'), { name: 'AbortError' });
});

test('invalid JSON clears the preferred studio without replaying the command', async t => {
  const file = path.join(temp(t), 'agent.json');
  fs.writeFileSync(file, JSON.stringify({ servers: [5173, 5174].map(port => ({ url: 'http://localhost:' + port, token: 'test' })) }));
  let failed = false;
  const client = createBridgeClient({
    env: { MORPHORA_BRIDGE_FILE: file },
    fetchImpl: async url => failed && url.port === '5173' ? new Response('bad gateway', { status: 502 })
      : Response.json({ browserConnected: true, result: url.port }),
  });
  assert.equal(await client.command('get_state'), '5173');
  failed = true;
  await assert.rejects(client.command('save'), /Invalid studio/);
  assert.equal(await client.command('get_state'), '5174');
});

test('split UTF-8 output survives subprocess streaming', async () => {
  const code = 'process.stdout.write(Buffer.from([195])); setTimeout(()=>process.stdout.write(Buffer.from([169])), 50)';
  const result = await runCli(process.execPath, ['-e', code], { timeout: 3000 });
  assert.equal(result.stdout, 'é');
});

test('session cancellation during sheet upload prevents submission', async t => {
  const { sheetHandlers } = await import('../lib/sheet-tools.mjs');
  const session = new AbortController(), calls = [];
  const tools = sheetHandlers({
    signal: session.signal, tmpDir: temp(t), text: String,
    client: { async command(name, args) { calls.push([name, args]); return { references: [] }; } },
    draw: async () => ({ file: 'test.png' }),
    uploadImage: async () => { session.abort(); return { blobId: 'unused' }; },
  });
  await assert.rejects(tools.morphora_generate_sheet({ sheet: 'master' }), { name: 'AbortError' });
  assert.equal(calls.some(([name]) => name === 'sheet_submit'), false);
  assert.deepEqual(calls.at(-1), ['sheet_job', { sheet: 'master', done: true }]);
});
