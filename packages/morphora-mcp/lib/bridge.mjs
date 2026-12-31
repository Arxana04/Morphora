// Studio bridge: runs inside the Vite dev/preview server.
//
//   MCP server ──(token, HTTP)──▶ bridge ──(SSE)──▶ browser studio
//   MCP server ◀──(HTTP response)── bridge ◀──(POST result)── browser studio
//
// Agent-facing endpoints require the per-session token written to
// `<root>/.morphora/agent.json` (mode 0600). Browser-facing endpoints only
// accept same-origin fetches (`Sec-Fetch-Site: same-origin`), which a page on
// another site cannot forge.
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import { decodeImage } from './boundaries.mjs';
import { readLiveFile } from './read-live-file.mjs';
import os from 'node:os';
import path from 'node:path';
import { exportKit, puppetFormats } from './live-export.mjs';
import { livePicture, liveStatus } from './live-job.mjs';
import { drawWithAntigravity, findAgy } from './antigravity.mjs';
import {
  BRIDGE_PREFIX,
  COMMAND_TIMEOUTS_MS,
  DEFAULT_COMMAND_TIMEOUT_MS,
  MAX_BLOB_BYTES,
  MAX_COMMAND_BYTES,
  MAX_RESULT_BYTES,
  STATE_DIR,
  STATE_FILE,
  STUDIO_COMMANDS,
  TOKEN_HEADER,
} from './protocol.mjs';

const MAX_BLOBS = 12, MAX_PROMPT = 8000;
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const BLOB_ID = /^[a-f0-9-]{36}$/;
const TAB_ID = /^[A-Za-z0-9_-]{8,64}$/;
const ALLOWED_BLOB_TYPES = new Set(['application/x-npz', 'model/gltf-binary', 'image/png', 'image/jpeg', 'image/webp']);

function isAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === 'EPERM';
  }
}

/**
 * Session file: every studio server running from this checkout (dev and
 * preview can run side by side). Entries of dead processes are dropped.
 */
export function readServers(stateFile) {
  try {
    const state = JSON.parse(readLiveFile(stateFile, 1024 * 1024).toString('utf8'));
    const list = Array.isArray(state.servers) ? state.servers : [state];
    return list.filter((s) => typeof s?.url === 'string' && typeof s?.token === 'string' && isAlive(s.pid));
  } catch {
    return [];
  }
}

function writeServers(stateFile, servers) {
  if (servers.length === 0) {
    fs.rmSync(stateFile, { force: true });
    return;
  }
  const [newest] = servers;
  // Top-level url/token mirror the newest server for simple consumers.
  const body = JSON.stringify({ url: newest.url, token: newest.token, servers }, null, 2);
  const tmp = `${stateFile}.${randomUUID()}.tmp`;
  fs.writeFileSync(tmp, body, { mode: 0o600, flag: 'wx' });
  fs.chmodSync(tmp, 0o600);
  fs.renameSync(tmp, stateFile);
}

function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error(`Request body exceeds ${limit} bytes.`), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJson(req, limit) {
  const raw = await readBody(req, limit);
  try {
    return JSON.parse(raw.toString('utf8') || '{}');
  } catch {
    throw Object.assign(new Error('Body must be JSON.'), { status: 400 });
  }
}

/**
 * @param {import('./bridge.d.mts').AgentBridgeOptions} options
 * @returns {import('./bridge.d.mts').AgentBridge}
 */
export function createAgentBridge(options) {
  const root = path.resolve(options.root);
  const stateFile = options.stateFile ?? path.join(root, STATE_DIR, STATE_FILE);
  const draw = options.draw ?? drawWithAntigravity, canDraw = options.canDraw ?? (() => !!findAgy());
  const commandTimeoutMs = options.commandTimeoutMs ?? DEFAULT_COMMAND_TIMEOUT_MS;
  const token = options.token ?? randomBytes(24).toString('hex');
  const tokenBuffer = Buffer.from(token);

  /** @type {Array<{ id: string; tab: string; res: import('node:http').ServerResponse; activeAt: number }>} */
  const browsers = [];
  /** @type {Map<string, { resolve: (v: unknown) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }>} */
  const pending = new Map();
  /** @type {Map<string, { type: string; name: string; data: Buffer }>} */
  const blobs = new Map();
  let publishedUrl = null;
  let windowStart = performance.now(), requests = 0;
  function limited() {
    const now = performance.now();
    if (now - windowStart >= 60000) { windowStart = now; requests = 0; }
    return ++requests > 600;
  }
  let lastAgentAt = 0;
  let wroteState = false;

  // Keep authenticated MCP sessions separate from browser tabs.
  const sessions = new Set();
  const sendSession = res => res.write(`event: mcp\ndata: ${sessions.size > 0}\n\n`);
  const broadcastSession = () => browsers.forEach(browser => sendSession(browser.res));

  const keepAlive = setInterval(() => {
    for (const session of sessions) session.write(': keep-alive\n\n');
    for (const browser of browsers) browser.res.write(': keep-alive\n\n');
  }, 15_000);
  keepAlive.unref?.();

  function hasToken(req) {
    const supplied = req.headers[TOKEN_HEADER];
    if (typeof supplied !== 'string') return false;
    const buf = Buffer.from(supplied);
    return buf.length === tokenBuffer.length && timingSafeEqual(buf, tokenBuffer);
  }

  function isSameOriginBrowser(req) {
    return req.headers['sec-fetch-site'] === 'same-origin' || hasToken(req);
  }

  /** The tab the user touched last (focus / visibility), newest connection on ties. */
  function activeBrowser() {
    let best = null;
    for (const browser of browsers) if (!best || browser.activeAt >= best.activeAt) best = browser;
    return best;
  }

  function dispatch(command, args) {
    const browser = activeBrowser();
    if (!browser) {
      return Promise.reject(
        Object.assign(
          new Error(
            'The Morphora studio is not open. Open it in a browser (pnpm dev:creator, then http://localhost:5173) and retry.',
          ),
          { status: 409 },
        ),
      );
    }
    const id = randomUUID();
    const limit = options.commandTimeoutMs ?? COMMAND_TIMEOUTS_MS[command] ?? commandTimeoutMs;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(Object.assign(new Error(`The studio did not answer "${command}" within ${limit / 1000}s.`), { status: 504 }));
      }, limit);
      pending.set(id, { resolve, reject, timer });
      browser.res.write(`event: command\ndata: ${JSON.stringify({ id, command, args: args ?? {} })}\n\n`);
    });
  }

  function storeBlob(data, type, name) {
    while (blobs.size >= MAX_BLOBS) blobs.delete(blobs.keys().next().value);
    const id = randomUUID();
    blobs.set(id, { data, type, name });
    return id;
  }

  async function handle(req, res, route) {
    const method = req.method ?? 'GET';

    // ── Browser-facing ──────────────────────────────────────────────
    if (route === '/info' && method === 'GET') {
      if (!isSameOriginBrowser(req)) return sendJson(res, 403, { error: 'Forbidden' });
      return sendJson(res, 200, {
        bridge: 'ready',
        mcpServerPath: options.mcpServerPath,
        projectRoot: root,
        browserConnected: browsers.length > 0,
        lastAgentAt: lastAgentAt || null,
        antigravity: canDraw(),
      });
    }

    if (route === '/events' && method === 'GET') {
      if (!isSameOriginBrowser(req)) return sendJson(res, 403, { error: 'Forbidden' });
      const query = new URL(req.url ?? '', 'http://bridge').searchParams;
      const tab = TAB_ID.test(query.get('tab') ?? '') ? String(query.get('tab')) : randomUUID();
      // A reconnecting tab replaces its previous connection instead of adding a duplicate.
      for (const old of browsers.filter((b) => b.tab === tab)) {
        browsers.splice(browsers.indexOf(old), 1);
        old.res.end();
      }
      const browser = { id: randomUUID(), tab, res, activeAt: query.get('active') === '1' ? Date.now() : 0 };
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-store',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.write(`event: hello\ndata: ${JSON.stringify({ id: browser.id })}\n\n`);
      browsers.push(browser);
      sendSession(res);
      req.on('close', () => {
        const index = browsers.indexOf(browser);
        if (index >= 0) browsers.splice(index, 1);
      });
      return;
    }

    if (route === '/presence' && method === 'POST') {
      if (!isSameOriginBrowser(req)) return sendJson(res, 403, { error: 'Forbidden' });
      const body = await readJson(req, 4096);
      const browser = browsers.find((b) => b.tab === body.tab);
      if (!browser) return sendJson(res, 404, { error: 'Unknown tab.' });
      if (body.active === true) browser.activeAt = Date.now();
      res.statusCode = 204;
      res.end();
      return;
    }

    if (route === '/result' && method === 'POST') {
      if (!isSameOriginBrowser(req)) return sendJson(res, 403, { error: 'Forbidden' });
      const body = await readJson(req, MAX_RESULT_BYTES);
      const entry = typeof body.id === 'string' ? pending.get(body.id) : undefined;
      if (!entry) return sendJson(res, 404, { error: 'Unknown or expired command id.' });
      pending.delete(body.id);
      clearTimeout(entry.timer);
      if (body.ok) entry.resolve(body.result ?? null);
      else entry.reject(Object.assign(new Error(String(body.error ?? 'Studio command failed.')), { status: 422 }));
      return sendJson(res, 200, { ok: true });
    }

    // Only an explicit request from the local studio can create a Live job.
    // Holding an agent bridge token does not grant access to generation.
    if (route === '/live' || route === '/live/export') {
      const address = req.socket?.remoteAddress ?? '', host = req.headers.host ?? '';
      if (req.headers['sec-fetch-site'] !== 'same-origin' || !LOOPBACK.has(address) ||
          !/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host)) return sendJson(res, 403, { error: 'Forbidden' });
      if (route === '/live/export') {
        if (method === 'GET') return sendJson(res,200,puppetFormats());
        if (method !== 'POST' || req.headers['content-type'] !== 'application/zip') return sendJson(res,415,{error:'Expected a local kit.'});
        const input = await readBody(req,96*1024*1024);
        const halt = new AbortController();
        res.on('close', () => { if (!res.writableEnded) halt.abort(); });
        try {
          const file = await exportKit(input,{root,signal:halt.signal});
          res.writeHead(200,{'Content-Type':'application/zip','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
          res.end(file);
        } catch(error) {
          if (!halt.signal.aborted) sendJson(res,422,{error:error?.code?'PuppetLoom could not open this project.':String(error.message).slice(0,320)});
        }
        return;
      }
      const entry = path.join(path.dirname(options.mcpServerPath), 'morphora-live.mjs');
      if (method === 'GET') return sendJson(res, 200, await liveStatus(entry));
      if (method !== 'POST' || req.headers['content-type']?.split(';')[0] !== 'application/json')
        return sendJson(res, 415, { error: 'Expected a JSON drawing brief.' });
      const body = await readJson(req, 17 * 1024 * 1024);
      const halt = new AbortController();
      res.on('close', () => { if (!res.writableEnded) halt.abort(); });
      try {
        const { type, bytes } = await livePicture(body, { entry, signal: halt.signal, draw, connect: options.connectLive });
        res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
        res.end(bytes);
      } catch (error) {
        if (!halt.signal.aborted) throw error?.code ? error : Object.assign(error, { status: error?.status ?? 422 });
      }
      return;
    }

    // Draws one picture with the user's own Antigravity command. The page asks only after the user allowed it there.
    if (route === '/draw' && method === 'POST') {
      if (!isSameOriginBrowser(req) || !LOOPBACK.has(req.socket?.remoteAddress ?? '')) return sendJson(res, 403, { error: 'Forbidden' });
      const { prompt, references = [] } = await readJson(req, MAX_BLOB_BYTES);
      if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > MAX_PROMPT) return sendJson(res, 400, { error: 'The description is empty or too long.' });
      if (!Array.isArray(references) || references.length > 4) return sendJson(res, 400, { error: 'Send at most four reference pictures.' });
      const halt = new AbortController();
      // Closing the request, by Stop or by closing the page, ends the drawing too.
      res.on('close', () => { if (!res.writableEnded) halt.abort(); });
      const folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'morphora-sheet-')));
      try {
        const files = references.map((url, i) => {
          let image;
          try { image = decodeImage(url); }
          catch { throw Object.assign(Error('Invalid reference picture.'), { status: 400 }); }
          const type = image.mimeType.slice(6);
          const file = path.join(folder, `reference-${i + 1}.${type === 'jpeg' ? 'jpg' : type}`);
          fs.writeFileSync(file, image.bytes, { mode: 0o600, flag: 'wx' });
          return file;
        });
        const { file } = await draw({ prompt, references: files, folder, signal: halt.signal });
        const picture = readLiveFile(file, 24 * 1024 * 1024);
        res.statusCode = 200;
        res.setHeader('Content-Type', /png$/i.test(file) ? 'image/png' : /webp$/i.test(file) ? 'image/webp' : 'image/jpeg');
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.end(picture);
      } catch (error) {
        throw error?.code ? error : Object.assign(error, { status: error?.status ?? 422 });
      } finally { fs.rmSync(folder, { recursive: true, force: true }); }
      return;
    }

    const blobMatch = /^\/blobs\/([^/]+)$/.exec(route);
    if (blobMatch && method === 'GET') {
      if (!isSameOriginBrowser(req)) return sendJson(res, 403, { error: 'Forbidden' });
      const blob = BLOB_ID.test(blobMatch[1]) ? blobs.get(blobMatch[1]) : undefined;
      if (!blob) return sendJson(res, 404, { error: 'Unknown blob.' });
      res.statusCode = 200;
      res.setHeader('Content-Type', blob.type);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.end(blob.data);
      return;
    }

    // ── Agent-facing (token required) ───────────────────────────────
    if (!hasToken(req)) return sendJson(res, 401, { error: 'Missing or invalid Morphora bridge token.' });
    if (limited()) return sendJson(res, 429, { error: 'Studio request limit reached. Wait up to a minute.' });
    lastAgentAt = Date.now();

    if (route === '/session' && method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
      res.write(': connected\n\n');
      sessions.add(res);
      if (sessions.size === 1) broadcastSession();
      res.on('close', () => {
        if (sessions.delete(res) && sessions.size === 0) broadcastSession();
      });
      return;
    }

    if (route === '/health' && method === 'GET') {
      return sendJson(res, 200, { bridge: 'ready', url: publishedUrl, browserConnected: browsers.length > 0, studioTabs: browsers.length });
    }

    if (route === '/command' && method === 'POST') {
      const body = await readJson(req, MAX_COMMAND_BYTES);
      if (!STUDIO_COMMANDS.includes(body.command)) {
        return sendJson(res, 400, { error: `Unknown studio command "${String(body.command)}".` });
      }
      const result = await dispatch(body.command, body.args);
      return sendJson(res, 200, { ok: true, result });
    }

    if (route === '/blobs' && method === 'POST') {
      const type = String(req.headers['content-type'] ?? '').split(';')[0].trim();
      if (!ALLOWED_BLOB_TYPES.has(type)) {
        return sendJson(res, 415, { error: `Unsupported upload type "${type}".` });
      }
      const data = await readBody(req, MAX_BLOB_BYTES);
      if (data.length === 0) return sendJson(res, 400, { error: 'Empty upload.' });
      const name = String(req.headers['x-morphora-name'] ?? 'upload').slice(0, 120);
      return sendJson(res, 200, { id: storeBlob(data, type, name) });
    }

    return sendJson(res, 404, { error: 'Unknown bridge endpoint.' });
  }

  return {
    token,
    stateFile,
    middleware(req, res, next) {
      const url = (req.url ?? '').split('?')[0] ?? '';
      if (!url.startsWith(BRIDGE_PREFIX + '/')) return next();
      handle(req, res, url.slice(BRIDGE_PREFIX.length)).catch((error) => {
        if (res.headersSent) {
          res.end();
          return;
        }
        // Only errors written for the caller carry a status. Anything else may name files, so it stays in this terminal.
        const told = Number.isInteger(error?.status);
        if (!told) console.error('[morphora] Bridge request failed.');
        sendJson(res, told ? error.status : 500, { error: told ? `${error.message}` : 'The studio server could not do this.' });
      });
    },
    publish(url) {
      publishedUrl = url;
      fs.mkdirSync(path.dirname(stateFile), { recursive: true, mode: 0o700 });
      if (!fs.lstatSync(path.dirname(stateFile)).isDirectory()) throw Error('Invalid session directory.');
      const gitignore = path.join(path.dirname(stateFile), '.gitignore');
      // 'wx' creates it only if absent, in one step (no exists-then-write gap).
      try {
        fs.writeFileSync(gitignore, '*\n', { flag: 'wx' });
      } catch (error) {
        if (error?.code !== 'EEXIST') throw error;
      }
      const others = readServers(stateFile).filter((s) => s.token !== token && s.url !== url);
      writeServers(stateFile, [{ url, token, pid: process.pid, startedAt: new Date().toISOString() }, ...others]);
      wroteState = true;
    },
    status() {
      return { url: publishedUrl, browserConnected: browsers.length > 0, pendingCommands: pending.size, blobs: blobs.size };
    },
    close() {
      clearInterval(keepAlive);
      for (const session of sessions) session.end();
      for (const [id, entry] of pending) {
        clearTimeout(entry.timer);
        entry.reject(Object.assign(new Error('The studio server shut down.'), { status: 503 }));
        pending.delete(id);
      }
      for (const browser of browsers.splice(0)) browser.res.end();
      if (wroteState) {
        try {
          writeServers(stateFile, readServers(stateFile).filter((s) => s.token !== token));
        } catch {
          // Best effort: the client also skips servers whose process is gone.
        }
        wroteState = false;
      }
    },
  };
}
