// Runs local generators for the studio page. Mounted inside the Vite dev and
// preview servers only; the published website never contains or reaches it.
//
// One job runs at a time: these models use most of a computer's memory.
// Requests must come from the studio's own origin (`Sec-Fetch-Site`), which a
// page on another site cannot forge.
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { engines as defaultEngines } from './engines.mjs';

export const GENERATOR_PREFIX = '/__morphora/generate';
const KEEP_JOBS = 6;
/** Pages ask for progress several times a second, or once a minute in a hidden tab. */
const ABANDONED_MS = 10 * 60_000;
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const fail = (status, message) => Object.assign(new Error(message), { status, userMessage: message });

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 16 * 1024) throw fail(413, 'Request is too large.');
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch {
    // Reported below.
  }
  throw fail(400, 'Body must be a JSON object.');
}

async function saveUpload(req, file, limit) {
  let size = 0;
  const chunks = async function* () {
    // Keep the connection open on errors, so the page can read the reason.
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      size += chunk.length;
      if (size > limit) throw fail(413, `File is larger than ${Math.round(limit / 1048576)} MB.`);
      yield chunk;
    }
  };
  try {
    await pipeline(chunks, fs.createWriteStream(file, { flags: 'w', mode: 0o600 }));
    if (!size) throw fail(400, 'The file is empty.');
  } catch (error) {
    req.resume();
    fs.rmSync(file, { force: true });
    throw error;
  }
}

/** @param {import('./server.d.mts').GeneratorOptions} options */
export function createGenerators(options) {
  const root = path.resolve(options.root);
  const engines = options.engines ?? defaultEngines;
  const abandonedMs = options.abandonedMs ?? ABANDONED_MS;
  /** @type {Map<string, any>} */
  const jobs = new Map();
  /** The job whose process is alive. It may already be cancelled and forgotten. */
  let running = null;

  const view = (job) => ({ id: job.id, engine: job.engine, state: job.state, progress: job.progress, message: job.message });

  function forget(job) {
    stop(job);
    jobs.delete(job.id);
    fs.rmSync(job.dir, { recursive: true, force: true });
  }

  // The generator may have helpers of its own, so signal the whole group.
  function signal({ child }, name) {
    if (!child?.pid) return;
    try {
      if (process.platform === 'win32') child.kill(name);
      else process.kill(-child.pid, name);
    } catch {
      // Already gone.
    }
  }

  function stop(job) {
    if (job.state !== 'running') return;
    job.state = 'cancelled';
    job.message = 'Cancelled';
    signal(job, 'SIGTERM');
    job.killer = setTimeout(() => signal(job, 'SIGKILL'), 4000);
    job.killer.unref?.();
  }

  function create(name) {
    const engine = Object.hasOwn(engines, name) ? engines[name] : undefined;
    if (!engine) throw fail(404, 'Unknown generator.');
    const { ready, missing } = engine.status(root);
    if (!ready) throw fail(409, `This generator is not set up. Missing: ${missing.join(', ')}.`);
    for (const old of [...jobs.values()].filter((j) => j.state !== 'running').slice(0, Math.max(0, jobs.size - KEEP_JOBS + 1))) forget(old);
    const id = randomUUID();
    const job = { id, engine: name, state: 'waiting', progress: 0, message: 'Waiting for files', dir: fs.mkdtempSync(path.join(os.tmpdir(), 'morphora-gen-')) };
    jobs.set(id, job);
    return job;
  }

  async function start(job, params) {
    if (job.state !== 'waiting') throw fail(409, 'This job has already started.');
    if (job.uploads) throw fail(409, 'Files are still being copied.');
    // A cancelled job needs a moment to let go of the memory.
    if (running && running.state !== 'running') await running.exited;
    if (job.state !== 'waiting' || !jobs.has(job.id)) throw fail(409, 'This job was cancelled.');
    if (running) throw fail(409, 'Another generation is running. Wait for it or cancel it.');
    const engine = engines[job.engine];
    const { file, args, cwd } = engine.command(root, job.dir, params);
    const child = spawn(file, args, {
      cwd: cwd ?? job.dir, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32', windowsHide: true,
      env: { ...process.env, PYTHONUNBUFFERED: '1' },
    });
    Object.assign(job, { child, state: 'running', message: 'Starting', log: '', seen: Date.now() });
    let exited;
    job.exited = new Promise((resolve) => { exited = resolve; });
    running = job;
    // Closing the page cannot always say so, for example when the browser crashes.
    const watch = setInterval(() => { if (Date.now() - job.seen > abandonedMs) forget(job); }, Math.min(abandonedMs / 4, 15_000));
    watch.unref?.();
    const timer = setTimeout(() => {
      stop(job);
      job.state = 'failed';
      job.message = 'Generation took too long and was stopped.';
    }, engine.timeoutMs);
    let partial = '';
    child.stdout.setEncoding('utf8').on('data', (text) => {
      const lines = (partial + text).split('\n');
      partial = lines.pop().slice(-4000);
      for (const line of lines) {
        try {
          const { progress, message } = JSON.parse(line);
          if (Number.isFinite(progress)) job.progress = Math.min(1, Math.max(0, progress));
          if (typeof message === 'string' && job.state === 'running') job.message = message.slice(0, 200);
        } catch {
          job.log = (job.log + line + '\n').slice(-4000);
        }
      }
    });
    child.stderr.setEncoding('utf8').on('data', (text) => { job.log = (job.log + text).slice(-4000); });
    const finish = (code, error) => {
      clearTimeout(timer);
      clearTimeout(job.killer);
      clearInterval(watch);
      if (running === job) running = null;
      exited();
      // A generator may write its result while it is being stopped.
      if (!jobs.has(job.id)) fs.rmSync(job.dir, { recursive: true, force: true });
      if (job.state !== 'running') return;
      const made = !error && code === 0 && fs.existsSync(path.join(job.dir, engine.result.file));
      job.state = made ? 'done' : 'failed';
      job.progress = made ? 1 : job.progress;
      if (made) job.message = 'Done';
      else {
        // The last line of a Python traceback names the problem.
        const reason = error?.message ?? (job.log.trim().split('\n').pop() || `The generator stopped with code ${code}.`);
        job.message = reason.slice(0, 300);
        console.error(`[morphora] ${job.engine} failed:\n${job.log || reason}`);
      }
    };
    child.once('error', (error) => finish(null, error));
    child.once('close', (code) => finish(code));
  }

  async function handle(req, res, route) {
    const method = req.method ?? 'GET';
    if (req.headers['sec-fetch-site'] !== 'same-origin') throw fail(403, 'Forbidden');
    // `vite --host` may expose the page to a network. Jobs stay on this computer.
    if (!LOOPBACK.has(req.socket?.remoteAddress ?? '')) throw fail(403, 'Generators only run for the computer that hosts them.');

    if (route === '/status' && method === 'GET')
      return send(res, 200, Object.fromEntries(Object.entries(engines).map(([name, e]) => [name, e.status(root)])));

    if (route === '/jobs' && method === 'POST') {
      const { engine } = await readJson(req);
      return send(res, 201, view(create(String(engine))));
    }
    const match = /^\/jobs\/([a-f0-9-]{36})(?:\/(start|result|files\/([a-z]+)))?$/.exec(route);
    const job = match && jobs.get(match[1]);
    if (!job) throw fail(404, 'Unknown generation job.');
    job.seen = Date.now();
    const action = match[2];
    if (!action && method === 'GET') return send(res, 200, view(job));
    if (!action && method === 'DELETE') {
      forget(job);
      return send(res, 200, { ok: true });
    }
    if (action === 'start' && method === 'POST') {
      await start(job, await readJson(req));
      return send(res, 202, view(job));
    }
    if (match[3] && method === 'PUT') {
      const inputs = engines[job.engine].inputs ?? {};
      if (!Object.hasOwn(inputs, match[3])) throw fail(404, 'This generator does not use that file.');
      if (job.state !== 'waiting') throw fail(409, 'This job has already started.');
      const [name, limit] = inputs[match[3]];
      job.uploads = (job.uploads ?? 0) + 1;
      try {
        await saveUpload(req, path.join(job.dir, name), limit);
      } finally {
        job.uploads--;
      }
      return send(res, 200, { ok: true });
    }
    if (action === 'result' && method === 'GET') {
      if (job.state !== 'done') throw fail(409, 'The result is not ready.');
      const { file, type } = engines[job.engine].result;
      const data = await fs.promises.readFile(path.join(job.dir, file));
      res.statusCode = 200;
      res.setHeader('Content-Type', type);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.end(data);
    }
    throw fail(405, 'Unsupported request.');
  }

  return {
    middleware(req, res, next) {
      const url = (req.url ?? '').split('?')[0] ?? '';
      if (!url.startsWith(GENERATOR_PREFIX + '/')) return next();
      handle(req, res, url.slice(GENERATOR_PREFIX.length)).catch((error) => {
        if (res.headersSent) return res.end();
        // Only messages written for the user leave the server.
        if (error?.status) return send(res, error.status, { error: String(error.userMessage) });
        console.error('[morphora] generator request failed:', error);
        send(res, 500, { error: 'The generator service failed. The studio terminal has details.' });
      });
    },
    close() {
      const last = running;
      if (last) signal(last, 'SIGKILL');
      for (const job of [...jobs.values()]) forget(job);
      if (last) fs.rmSync(last.dir, { recursive: true, force: true });
    },
  };
}
