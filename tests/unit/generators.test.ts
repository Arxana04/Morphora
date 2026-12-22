// @vitest-environment node
import { createServer, request, type Server } from 'node:http';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
    // Ignores a polite stop, like a model in the middle of a long GPU step.
    stubborn: script(`process.on('SIGTERM',()=>{});require('fs').writeFileSync(process.argv[1],String(process.pid));setInterval(()=>{},1000)`),
    // Saves its result late and makes its own folder, as motion.py does.
    late: script(`const f=require('fs'),d=process.cwd();process.on('SIGTERM',()=>{setTimeout(()=>{f.mkdirSync(d,{recursive:true});f.writeFileSync(d+'/out.bin','late');process.exit(0)},150)});console.log('{"progress":0.5}');setInterval(()=>{},1000)`),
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

describe('interrupted generations', () => {
  const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
  const until = async (test: () => boolean, ms = 3000) => {
    for (const end = Date.now() + ms; Date.now() < end && !test();) await new Promise((r) => setTimeout(r, 20));
    return test();
  };
  it('leaves no process behind when the studio closes right after a cancel', async () => {
    const note = path.join(mkdtempSync(path.join(tmpdir(), 'gen-pid-')), 'pid');
    const id = await make('stubborn');
    await call('POST', `/jobs/${id}/start`, { prompt: note });
    expect(await until(() => existsSync(note) && !!readFileSync(note, 'utf8'))).toBe(true);
    const pid = Number(readFileSync(note, 'utf8'));
    try {
      await call('DELETE', `/jobs/${id}`);
      expect(alive(pid)).toBe(true);
      generators.close();
      expect(await until(() => !alive(pid), 1500)).toBe(true);
    } finally {
      if (alive(pid)) process.kill(pid, 'SIGKILL');
      rmSync(path.dirname(note), { recursive: true });
    }
  });
  it('removes files that a cancelled generator saves on its way out', async () => {
    const id = await make('late');
    await call('POST', `/jobs/${id}/start`, {});
    for (let i = 0; i < 100 && (await call('GET', `/jobs/${id}`)).json.progress !== 0.5; i++) await new Promise((r) => setTimeout(r, 20));
    await call('DELETE', `/jobs/${id}`);
    await new Promise((r) => setTimeout(r, 600));
    expect(existsSync(folder)).toBe(false);
  });
  it('starts the next job straight after a cancel', async () => {
    const first = await make('late'), second = await make('good');
    await call('POST', `/jobs/${first}/start`, {});
    for (let i = 0; i < 100 && (await call('GET', `/jobs/${first}`)).json.progress !== 0.5; i++) await new Promise((r) => setTimeout(r, 20));
    await call('DELETE', `/jobs/${first}`);
    expect((await call('POST', `/jobs/${second}/start`, { prompt: 'ok' })).status).toBe(202);
    expect(await settle(second)).toMatchObject({ state: 'done' });
  });
  it('waits for the upload before a job may start', async () => {
    const id = await make('copy');
    const req = request({ host: '127.0.0.1', port, method: 'PUT', path: `${GENERATOR_PREFIX}/jobs/${id}/files/video`, headers: { 'sec-fetch-site': 'same-origin' } });
    const sent = new Promise((resolve, reject) => req.on('response', (r) => { r.resume(); resolve(r.statusCode); }).on('error', reject));
    req.write('first ');
    await new Promise((r) => setTimeout(r, 80));
    expect((await call('POST', `/jobs/${id}/start`, {})).status).toBe(409);
    req.end('second');
    expect(await sent).toBe(200);
    await call('POST', `/jobs/${id}/start`, {});
    await settle(id);
    expect((await call('GET', `/jobs/${id}/result`)).body.toString()).toBe('first second');
  });
  it('reports an upload that cannot be saved instead of crashing', async () => {
    const id = await make('good');
    await call('POST', `/jobs/${id}/start`, {});
    await settle(id);
    const next = await make('copy');
    generators.close();
    expect((await call('PUT', `/jobs/${next}/files/video`, 'x')).status).toBe(404);
    const broken = createGenerators({ root: '/nowhere', engines: { odd: { ...script(''), inputs: { video: ['no/such/folder.bin', 1000] } } } });
    server.removeAllListeners('request');
    server.on('request', (req, res) => broken.middleware(req, res, () => res.end()));
    const odd = await make('odd');
    expect((await call('PUT', `/jobs/${odd}/files/video`, 'x')).status).toBe(500);
    broken.close();
  });
  it('stops a job whose page went away', async () => {
    generators.close();
    generators = createGenerators({ root: '/nowhere', abandonedMs: 200, engines: { slow: script(`setInterval(()=>{},1000)`) } });
    const id = await make('slow');
    await call('POST', `/jobs/${id}/start`, {});
    for (let i = 0; i < 6; i++) {
      await new Promise((r) => setTimeout(r, 80));
      expect((await call('GET', `/jobs/${id}`)).json.state).toBe('running');
    }
    expect(await until(() => !existsSync(folder), 2000)).toBe(true);
    expect((await call('GET', `/jobs/${id}`)).status).toBe(404);
  });
});

describe('built-in engines', () => {
  it('builds a safe motion command', () => {
    const { args } = engines.motion.command('/repo', '/job', { prompt: '--out=/elsewhere', seconds: 4 });
    expect(args).toContain('--prompt=--out=/elsewhere');
    expect(args.slice(-2)).toEqual(['--out', path.join('/job', 'motion.npz')]);
    expect(() => engines.motion.command('/repo', '/job', { prompt: 'x' })).toThrow('3 to 400');
    expect(() => engines.motion.command('/repo', '/job', { prompt: 'walk\0 on' })).toThrow('plain text');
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
