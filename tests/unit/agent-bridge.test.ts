// @vitest-environment node
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createAgentBridge, readServers } from '../../packages/morphora-mcp/lib/bridge.mjs';
import { createBridgeClient } from '../../packages/morphora-mcp/lib/bridge-client.mjs';

type Bridge = ReturnType<typeof createAgentBridge>;
const cleanups: Array<() => void | Promise<void>> = [];
afterEach(async () => {
  for (const fn of cleanups.splice(0).reverse()) await fn();
});

async function startBridge(options: Partial<Parameters<typeof createAgentBridge>[0]> = {}) {
  const root = options.root ?? fs.mkdtempSync(path.join(os.tmpdir(), 'morphora-bridge-'));
  const bridge: Bridge = createAgentBridge({ root, mcpServerPath: '/x/morphora-mcp.mjs', ...options });
  const server = http.createServer((req, res) =>
    bridge.middleware(req, res, () => {
      res.statusCode = 200;
      res.end('app');
    }),
  );
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  bridge.publish(url);
  cleanups.push(() => fs.rmSync(root, { recursive: true, force: true }));
  cleanups.push(() => new Promise<void>((resolve) => server.close(() => resolve())));
  cleanups.push(() => server.closeAllConnections());
  cleanups.push(() => bridge.close());
  const client = createBridgeClient({ env: { MORPHORA_BRIDGE_FILE: bridge.stateFile } as NodeJS.ProcessEnv });
  return { root, bridge, url, client };
}

const sameOrigin = { 'Sec-Fetch-Site': 'same-origin' };

/** Minimal stand-in for the studio tab: subscribes to SSE and answers commands. */
function connectFakeStudio(
  url: string,
  answer: ((command: string, args: unknown) => { ok: boolean; result?: unknown; error?: string }) | null,
  query = '',
) {
  return new Promise<{ received: string[]; close: () => void; ended: Promise<void> }>((resolve, reject) => {
    const received: string[] = [];
    let markEnded: () => void = () => undefined;
    const ended = new Promise<void>((r) => (markEnded = r));
    const req = http.get(`${url}/__morphora/agent/events${query}`, { headers: sameOrigin }, (res) => {
      res.on('end', () => markEnded());
      let buffer = '';
      res.setEncoding('utf8');
      res.on('data', (chunk: string) => {
        buffer += chunk;
        let index;
        while ((index = buffer.indexOf('\n\n')) >= 0) {
          const block = buffer.slice(0, index);
          buffer = buffer.slice(index + 2);
          const event = /^event: (.+)$/m.exec(block)?.[1];
          const data = /^data: (.+)$/m.exec(block)?.[1];
          if (event === 'hello') resolve({ received, close: () => req.destroy(), ended });
          if (event === 'command' && data) {
            const message = JSON.parse(data);
            received.push(message.command);
            if (!answer) continue;
            void fetch(`${url}/__morphora/agent/result`, {
              method: 'POST',
              headers: { ...sameOrigin, 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: message.id, ...answer(message.command, message.args) }),
            });
          }
        }
      });
    });
    req.on('error', reject);
  });
}

describe('agent bridge', () => {
  it('publishes a private session file and removes it on close', async () => {
    const { bridge, root } = await startBridge();
    const state = JSON.parse(fs.readFileSync(bridge.stateFile, 'utf8'));
    expect(state.token).toBe(bridge.token);
    expect(state.token).toMatch(/^[a-f0-9]{48}$/);
    expect(fs.statSync(bridge.stateFile).mode & 0o777).toBe(0o600);
    expect(fs.readFileSync(path.join(root, '.morphora/.gitignore'), 'utf8')).toBe('*\n');
    bridge.close();
    expect(fs.existsSync(bridge.stateFile)).toBe(false);
  });

  it('keeps sibling servers listed and lets the agent reach the one with a studio tab', async () => {
    const dev = await startBridge();
    const preview = await startBridge({ root: dev.root });
    expect(readServers(dev.bridge.stateFile).map((s) => s.url)).toEqual([preview.url, dev.url]);

    // The studio tab is open on the older (dev) server, not the newest one.
    const studio = await connectFakeStudio(dev.url, () => ({ ok: true, result: 'from dev' }));
    cleanups.push(studio.close);
    expect(await dev.client.command('get_state')).toBe('from dev');

    // Shutting the preview server down must not strand the dev server.
    preview.bridge.close();
    expect(readServers(dev.bridge.stateFile).map((s) => s.url)).toEqual([dev.url]);
    expect(await dev.client.command('get_state')).toBe('from dev');
  });

  it('sends commands to the most recently focused tab and replaces reconnecting tabs', async () => {
    const { url, client } = await startBridge();
    const tabA = 'tab-aaaaaaaa';
    const a = await connectFakeStudio(url, () => ({ ok: true, result: 'A' }), `?tab=${tabA}&active=1`);
    const b = await connectFakeStudio(url, () => ({ ok: true, result: 'B' }), '?tab=tab-bbbbbbbb&active=0');
    cleanups.push(a.close, b.close);
    // B connected later but in the background: A keeps the commands.
    expect(await client.command('get_state')).toBe('A');
    const focus = (tab: string) =>
      fetch(`${url}/__morphora/agent/presence`, {
        method: 'POST',
        headers: { ...sameOrigin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ tab, active: true }),
      });
    expect((await focus('tab-bbbbbbbb')).status).toBe(204);
    expect(await client.command('get_state')).toBe('B');
    expect((await focus('tab-unknown1')).status).toBe(404);

    // Tab A reconnects (e.g. after a network blip): its old stream is closed, not duplicated.
    const a2 = await connectFakeStudio(url, () => ({ ok: true, result: 'A2' }), `?tab=${tabA}&active=1`);
    cleanups.push(a2.close);
    await a.ended;
    expect(await client.health()).toMatchObject({ studioTabs: 2 });
    expect(await client.command('get_state')).toBe('A2');
  });

  it('ignores entries left behind by servers that were killed', async () => {
    const { bridge, root } = await startBridge();
    const stale = { url: 'http://localhost:1', token: 'dead', pid: 2 ** 22 + 12345, startedAt: '' };
    const state = JSON.parse(fs.readFileSync(bridge.stateFile, 'utf8'));
    fs.writeFileSync(bridge.stateFile, JSON.stringify({ ...stale, servers: [stale, ...state.servers] }));
    expect(readServers(bridge.stateFile).map((s) => s.token)).toEqual([bridge.token]);
    const client = createBridgeClient({ env: { MORPHORA_BRIDGE_FILE: path.join(root, '.morphora/agent.json') } as NodeJS.ProcessEnv });
    expect(await client.health()).toMatchObject({ bridge: 'ready' });
  });

  it('passes other requests through to the app', async () => {
    const { url } = await startBridge();
    expect(await (await fetch(`${url}/index.html`)).text()).toBe('app');
  });

  it('requires the token for agent endpoints and same-origin for browser endpoints', async () => {
    const { url, bridge } = await startBridge();
    expect((await fetch(`${url}/__morphora/agent/health`)).status).toBe(401);
    expect((await fetch(`${url}/__morphora/agent/health`, { headers: { 'x-morphora-token': 'nope' } })).status).toBe(401);
    expect((await fetch(`${url}/__morphora/agent/health`, { headers: { 'x-morphora-token': bridge.token } })).status).toBe(200);
    expect((await fetch(`${url}/__morphora/agent/info`)).status).toBe(403);
    expect((await fetch(`${url}/__morphora/agent/info`, { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status).toBe(403);
    expect((await fetch(`${url}/__morphora/agent/events`, { headers: { 'Sec-Fetch-Site': 'same-site' } })).status).toBe(403);
    const info = await (await fetch(`${url}/__morphora/agent/info`, { headers: sameOrigin })).json();
    expect(info).toMatchObject({ bridge: 'ready', mcpServerPath: '/x/morphora-mcp.mjs', browserConnected: false });
    expect(JSON.stringify(info)).not.toContain(bridge.token);
    // A same-origin page still cannot use the agent endpoints without the token.
    expect((await fetch(`${url}/__morphora/agent/command`, { method: 'POST', headers: sameOrigin, body: '{}' })).status).toBe(401);
  });

  it('round-trips commands between the agent client and the studio tab', async () => {
    const { url, client } = await startBridge();
    await expect(client.command('get_state')).rejects.toThrow(/not open/);
    const studio = await connectFakeStudio(url, (command, args) =>
      command === 'history' ? { ok: false, error: 'Nothing to undo.' } : { ok: true, result: { echo: command, args } },
    );
    cleanups.push(studio.close);
    expect(await client.health()).toMatchObject({ browserConnected: true });
    expect(await client.command('update_character', { height: 1.8 })).toEqual({ echo: 'update_character', args: { height: 1.8 } });
    await expect(client.command('history', { action: 'undo' })).rejects.toThrow('Nothing to undo.');
    await expect(client.command('delete_everything')).rejects.toThrow(/Unknown studio command/);
    expect(studio.received).toEqual(['update_character', 'history']);
  });

  it('times out when the studio never answers and rejects stale results', async () => {
    const { url, client } = await startBridge({ commandTimeoutMs: 150 });
    const silent = await connectFakeStudio(url, null);
    cleanups.push(silent.close);
    await expect(client.command('get_state')).rejects.toThrow(/did not answer/);
    const late = await fetch(`${url}/__morphora/agent/result`, {
      method: 'POST',
      headers: { ...sameOrigin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'stale', ok: true }),
    });
    expect(late.status).toBe(404);
  });

  it('stores uploads for the studio and validates their type', async () => {
    const { url, client, bridge } = await startBridge();
    const id = await client.upload(new Uint8Array([1, 2, 3]), 'model/gltf-binary', 'sword model');
    expect(id).toMatch(/^[a-f0-9-]{36}$/);
    const blob = await fetch(`${url}/__morphora/agent/blobs/${id}`, { headers: sameOrigin });
    expect(blob.headers.get('content-type')).toBe('model/gltf-binary');
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
    expect((await fetch(`${url}/__morphora/agent/blobs/${id}`)).status).toBe(403);
    expect((await fetch(`${url}/__morphora/agent/blobs/not-a-uuid`, { headers: sameOrigin })).status).toBe(404);
    await expect(client.upload(new Uint8Array([1]), 'text/html', 'x.html')).rejects.toThrow(/Unsupported upload type/);
    await expect(client.upload(new Uint8Array([]), 'image/png', 'empty.png')).rejects.toThrow(/Empty upload/);
    for (let i = 0; i < 13; i++) await client.upload(new Uint8Array([i + 1]), 'image/png', `${i}.png`);
    expect(bridge.status().blobs).toBeLessThanOrEqual(12);
  });

  it('gives a helpful error when the studio is not running', async () => {
    const client = createBridgeClient({ env: { MORPHORA_BRIDGE_FILE: '/nonexistent/agent.json' } as NodeJS.ProcessEnv });
    await expect(client.health()).rejects.toThrow(/pnpm dev:creator/);
  });
});

describe('drawing from the studio page', () => {
  const PNG = Buffer.from('89504e470d0a1a0a00000000', 'hex'), reference = `data:image/png;base64,${PNG.toString('base64')}`;
  const ask = (url: string, body: unknown, headers: Record<string, string> = sameOrigin, signal?: AbortSignal) => fetch(`${url}/__morphora/agent/draw`, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body), ...(signal && { signal }) });

  it('hands over the prompt and references, returns the picture and leaves nothing behind', async () => {
    let folder = '', seen: unknown;
    const { url } = await startBridge({ canDraw: () => true, draw: async (o) => { folder = o.folder; seen = [o.prompt, o.references!.map((f) => fs.readFileSync(f).equals(PNG))]; const file = path.join(o.folder, 'sheet.png'); fs.writeFileSync(file, PNG); return { file, seconds: 1 }; } });
    const answer = await ask(url, { prompt: 'A character', references: [reference] });
    expect(answer.status).toBe(200); expect(answer.headers.get('content-type')).toBe('image/png'); expect(Buffer.from(await answer.arrayBuffer()).equals(PNG)).toBe(true);
    expect(seen).toEqual(['A character', [true]]);
    await expect.poll(() => fs.existsSync(folder)).toBe(false);
    expect((await (await fetch(`${url}/__morphora/agent/info`, { headers: sameOrigin })).json()).antigravity).toBe(true);
  });

  it('refuses other sites, empty prompts and references that are not pictures', async () => {
    let drawn = 0; const { url } = await startBridge({ draw: async () => { drawn++; throw new Error('no'); } });
    expect((await ask(url, { prompt: 'x' }, { 'Sec-Fetch-Site': 'cross-site' })).status).toBe(403);
    expect((await ask(url, { prompt: ' ' })).status).toBe(400);
    expect((await ask(url, { prompt: 'x', references: ['data:text/html;base64,AAAA'] })).status).toBe(400);
    expect((await ask(url, { prompt: 'x', references: Array(5).fill(reference) })).status).toBe(400);
    expect(drawn).toBe(0);
  });

  it('passes on the reason of a failure, and stops when the page goes away', async () => {
    const failing = await startBridge({ draw: async () => { throw new Error('Antigravity is signed out.'); } }), answer = await ask(failing.url, { prompt: 'x' });
    expect(answer.status).toBe(422); expect((await answer.json()).error).toBe('Antigravity is signed out.');
    let stopped = false, started = () => {}; const begun = new Promise<void>((r) => (started = r));
    const slow = await startBridge({ draw: ({ signal }) => new Promise((_, reject) => { started(); signal!.addEventListener('abort', () => { stopped = true; reject(new Error('stopped')); }); }) });
    const halt = new AbortController(), request = ask(slow.url, { prompt: 'x' }, sameOrigin, halt.signal).catch(() => null);
    await begun; halt.abort(); await request; await expect.poll(() => stopped).toBe(true);
  });
});

describe('2D Live generation', () => {
  it('requires the local studio even for a holder of the regular bridge token', async () => {
    let started = 0;
    const {url,bridge} = await startBridge({connectLive:async()=>{started++;}});
    const endpoint = url+'/__morphora/agent/live';
    for (const suffix of ['', '/export']) {
      for (const site of ['same-site','cross-site','none']) {
        const response = await fetch(endpoint+suffix,{method:'POST',
          headers:{'Sec-Fetch-Site':site, 'Content-Type':'application/json',Authorization:'Bearer '+bridge.token},
          body: JSON.stringify({prompt:'Mira'})});
        expect(response.status).toBe(403);
      }
    }
    expect((await fetch(endpoint,{method:'POST',headers:sameOrigin,body:'{}'})).status).toBe(415);
    expect((await fetch(endpoint,{method:'POST',headers:{...sameOrigin,'Content-Type':'application/json'},body:'{}'})).status).toBe(400);
    expect(started).toBe(0);
  });

  it('runs a scoped drawing and deletes its folder before delivering the picture',async()=>{
    const {readLiveBrief}=await import('../../packages/morphora-mcp/lib/live-brief.mjs');
    let directory='';
    const {url}=await startBridge({connectLive:async()=>{},draw:async({folder,liveJob})=>{
      const brief=await readLiveBrief({job:liveJob!});
      expect(JSON.parse(brief[0]!.text).description).toBe('Mira');
      directory=folder;
      const file=path.join(folder,'mira.png');
      fs.writeFileSync(file,Buffer.from('89504e470d0a1a0a','hex'));
      return {file,seconds:1};
    }});
    const r=await fetch(url+'/__morphora/agent/live',{method:'POST',
      headers:{...sameOrigin,'Content-Type':'application/json'},body:JSON.stringify({prompt:'Mira'})});
    expect(r.status).toBe(200);
    expect(r.headers.get('Content-Type')).toBe('image/png');
    expect(fs.existsSync(directory)).toBe(false);
  });
});
