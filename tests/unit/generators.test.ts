// @vitest-environment node
import { createServer, request, type Server } from 'node:http';
import { existsSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createGenerators, GENERATOR_PREFIX, type GeneratorEngine } from '../../packages/generators/lib/server.mjs';
import { engines } from '../../packages/generators/lib/engines.mjs';

let server: Server, port = 0, generators: ReturnType<typeof createGenerators>, folder = '';
const script = (code: string): GeneratorEngine => ({
  status: () => ({ ready: true, missing: [] }), inputs: { video: ['in.bin', 1000] }, result: { file: 'out.bin', type: 'application/octet-stream' }, timeoutMs: 5000,
  command: (_root, dir, params) => { folder = dir; return { file: process.execPath, args: ['-e', code, String(params.prompt ?? '')] }; },
});
beforeEach(async () => {
  generators = createGenerators({ root: '/nowhere', engines: {
    good: script(`console.log(JSON.stringify({progress:.5,message:'Half'}));require('fs').writeFileSync('out.bin',process.argv[1])`),
    bad: script(`console.error('Traceback');console.error('ValueError: no such pose');process.exit(1)`),
    slow: script(`setInterval(()=>{},1000)`),
    copy: script(`require('fs').copyFileSync('in.bin','out.bin')`),
    missing: { ...script(''), status: () => ({ ready: false, missing: ['weights'] }) },
  } });
  server = createServer((req, res) => generators.middleware(req, res, () => { res.statusCode = 418; res.end(); }));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = (server.address() as { port: number }).port;
});
afterEach(async () => {
  generators.close();
  await new Promise((resolve) => server.close(resolve));
});
function call(method: string, route: string, body?: string | Buffer | object, site = 'same-origin') {
  return new Promise<{ status: number; body: Buffer; json: any }>((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, method, path: GENERATOR_PREFIX + route, headers: site ? { 'sec-fetch-site': site } : {} }, (res) => {
      const parts: Buffer[] = [];
      res.on('data', (c) => parts.push(c)).on('end', () => {
        const data = Buffer.concat(parts);
        let json;
        try { json = JSON.parse(data.toString()); } catch { json = undefined; }
        resolve({ status: res.statusCode!, body: data, json });
      });
    });
    req.on('error', reject);
    req.end(body === undefined ? undefined : Buffer.isBuffer(body) || typeof body === 'string' ? body : JSON.stringify(body));
  });
}
async function settle(id: string) {
  for (let i = 0; i < 100; i++) {
    const { json } = await call('GET', `/jobs/${id}`);
    if (json.state !== 'running') return json;
    await new Promise((r) => setTimeout(r, 30));
  }
  throw new Error('Job never settled');
}
const make = async (engine: string) => (await call('POST', '/jobs', { engine })).json.id as string;

describe('local generators', () => {
  it('runs a job, passes text through untouched and deletes its folder', async () => {
    const id = await make('good');
    const prompt = '"; echo injected $(whoami) `id` && true';
    expect((await call('POST', `/jobs/${id}/start`, { prompt })).status).toBe(202);
    expect(await settle(id)).toMatchObject({ state: 'done', progress: 1 });
    expect((await call('GET', `/jobs/${id}/result`)).body.toString()).toBe(prompt);
    expect(existsSync(folder)).toBe(true);
    await call('DELETE', `/jobs/${id}`);
    expect(existsSync(folder)).toBe(false);
    expect((await call('GET', `/jobs/${id}`)).status).toBe(404);
  });
  it('refuses other sites, other pages and direct tools', async () => {
    for (const site of ['cross-site', 'same-site', 'none', '']) expect((await call('GET', '/status', undefined, site)).status).toBe(403);
  });
  it('reports the real reason for a failure', async () => {
    const id = await make('bad');
    await call('POST', `/jobs/${id}/start`, {});
    expect(await settle(id)).toMatchObject({ state: 'failed', message: 'ValueError: no such pose' });
    expect((await call('GET', `/jobs/${id}/result`)).status).toBe(409);
  });
  it('runs one job at a time and frees the slot on cancel', async () => {
    const first = await make('slow'), second = await make('good');
    await call('POST', `/jobs/${first}/start`, {});
    expect((await call('POST', `/jobs/${second}/start`, {})).status).toBe(409);
    await call('DELETE', `/jobs/${first}`);
    let status = 409;
    for (let i = 0; i < 60 && status === 409; i++) {
      await new Promise((r) => setTimeout(r, 30));
      ({ status } = await call('POST', `/jobs/${second}/start`, {}));
    }
    expect(status).toBe(202);
  });
  it('takes only known files, within their size limit', async () => {
    const id = await make('copy');
    expect((await call('PUT', `/jobs/${id}/files/video`, Buffer.alloc(1001))).status).toBe(413);
    expect((await call('PUT', `/jobs/${id}/files/other`, 'x')).status).toBe(404);
    expect((await call('PUT', `/jobs/${id}/files/constructor`, 'x')).status).toBe(404);
    expect((await call('PUT', `/jobs/${id}/files/video`, 'clip')).status).toBe(200);
    await call('POST', `/jobs/${id}/start`, {});
    await settle(id);
    expect((await call('GET', `/jobs/${id}/result`)).body.toString()).toBe('clip');
  });
  it('explains missing setup and rejects unknown engines and bodies', async () => {
    expect((await call('POST', '/jobs', { engine: 'missing' })).json.error).toContain('weights');
    expect((await call('POST', '/jobs', { engine: '__proto__' })).status).toBe(404);
    expect((await call('POST', '/jobs', '[]')).status).toBe(400);
    expect((await call('POST', '/jobs', 'x'.repeat(20_000))).status).toBe(413);
  });
});

describe('built-in engines', () => {
  it('builds a safe motion command', () => {
    const { args } = engines.motion.command('/repo', '/job', { prompt: '--out=/elsewhere', seconds: 4 });
    expect(args).toContain('--prompt=--out=/elsewhere');
    expect(args.slice(-2)).toEqual(['--out', path.join('/job', 'motion.npz')]);
    expect(() => engines.motion.command('/repo', '/job', { prompt: 'x' })).toThrow('3 to 400');
    expect(() => engines.motion.command('/repo', '/job', { prompt: 'walk', seconds: 99 })).toThrow('Length');
    expect(engines.motion.status('/repo').ready).toBe(false);
  });
  it('needs noncommercial consent before ActionMeshV2 runs', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'amv2-'));
    const before = process.env.MORPHORA_ACTIONMESH_HOME;
    try {
      delete process.env.MORPHORA_ACTIONMESH_HOME;
      expect(engines.video4d.status('/repo').ready).toBe(false);
      mkdirSync(path.join(dir, 'inference'));
      writeFileSync(path.join(dir, 'inference', 'video_to_4d.py'), '');
      writeFileSync(path.join(dir, 'video.mp4'), 'v');
      process.env.MORPHORA_ACTIONMESH_HOME = dir;
      expect(engines.video4d.status('/repo').ready).toBe(true);
      expect(() => engines.video4d.command('/repo', dir, {})).toThrow('noncommercial');
      const { args, cwd } = engines.video4d.command('/repo', dir, { noncommercial: true });
      expect(cwd).toBe(dir);
      expect(args).toEqual(expect.arrayContaining(['--input', path.join(dir, 'video.mp4'), '--glb_format', 'skinned', '--low_vram']));
      expect(args).not.toContain('--asset');
    } finally {
      if (before === undefined) delete process.env.MORPHORA_ACTIONMESH_HOME;
      else process.env.MORPHORA_ACTIONMESH_HOME = before;
      rmSync(dir, { recursive: true });
    }
  });
});
