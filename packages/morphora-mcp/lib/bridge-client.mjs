// HTTP client the MCP server uses to reach the studio bridge.
import fs from 'node:fs';
import { isIPv4 } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BRIDGE_PREFIX, STATE_DIR, STATE_FILE, TOKEN_HEADER } from './protocol.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_STATE_FILE = path.resolve(here, '../../..', STATE_DIR, STATE_FILE);

export class BridgeUnavailableError extends Error {}

function isAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return true; // unknown: let the request decide
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === 'EPERM';
  }
}

/**
 * Lists the running studio servers, newest first. Env overrides:
 * MORPHORA_URL + MORPHORA_TOKEN, or MORPHORA_BRIDGE_FILE. Re-read on every
 * call so restarted dev servers are picked up.
 */
/** True for http(s) URLs on this machine (localhost, 127.x, ::1). */
export function isLoopback(url) {
  try {
    const { protocol, hostname, username, password } = new URL(url);
    if (username || password) return false;
    if (protocol !== 'http:' && protocol !== 'https:') return false;
    return hostname === 'localhost' || hostname.endsWith('.localhost') || (isIPv4(hostname) && hostname.startsWith('127.')) || hostname === '[::1]';
  } catch {
    return false;
  }
}

// Reconstruct the destination from fixed local hosts. Never use the file's
// URL, credentials, path or query as a request target.
function bridgeEndpoint(url, route) {
  if (!isLoopback(url)) throw new BridgeUnavailableError('A local studio address is required.');
  const source = new URL(url);
  const target = new URL('http://localhost');
  if (source.hostname === '[::1]') target.hostname = '[::1]';
  else if (source.hostname === '127.0.0.1') target.hostname = '127.0.0.1';
  else if (source.hostname !== 'localhost') throw new BridgeUnavailableError('Unsupported local studio host.');
  if (source.protocol === 'https:') target.protocol = 'https:';
  target.port = source.port;
  target.pathname = BRIDGE_PREFIX + route;
  return target;
}

export function discoverBridges(env = process.env) {
  if (env.MORPHORA_URL && env.MORPHORA_TOKEN) {
    return [{ url: env.MORPHORA_URL.replace(/\/$/, ''), token: env.MORPHORA_TOKEN }];
  }
  const file = env.MORPHORA_BRIDGE_FILE || DEFAULT_STATE_FILE;
  let state;
  try {
    state = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    throw new BridgeUnavailableError(
      `The Morphora studio server is not running (no session file at ${file}). ` +
        'Start it with `pnpm dev:creator` in the Morphora repo, open http://localhost:5173, then retry.',
    );
  }
  const list = (Array.isArray(state?.servers) ? state.servers : [state])
    // The session token is a local secret: only ever send it to a loopback studio.
    .filter((s) => typeof s?.url === 'string' && typeof s?.token === 'string' && isLoopback(s.url) && isAlive(s.pid))
    .map((s) => ({ url: s.url.replace(/\/$/, ''), token: s.token }));
  if (list.length === 0) {
    throw new BridgeUnavailableError(
      `The Morphora studio server is not running (${file} lists no live server). ` +
        'Start it with `pnpm dev:creator`, open http://localhost:5173, then retry.',
    );
  }
  return list;
}

/** The newest running studio server. */
export function discoverBridge(env = process.env) {
  return discoverBridges(env)[0];
}

export function createBridgeClient({ env = process.env, fetchImpl = globalThis.fetch } = {}) {
  /** @type {{ url: string; token: string } | null} */
  let preferred = null;

  /**
   * Picks the server to talk to: the last one that worked if it is still
   * listed, otherwise the first that has a studio tab connected, otherwise the newest.
   */
  async function pickServer() {
    const servers = discoverBridges(env);
    if (servers.length === 1) return servers[0];
    if (preferred) {
      const again = servers.find((s) => s.url === preferred.url && s.token === preferred.token);
      if (again) return again;
    }
    for (const server of servers) {
      try {
        const res = await fetchImpl(bridgeEndpoint(server.url, '/health'), { redirect: 'error', headers: { [TOKEN_HEADER]: server.token } });
        if (res.ok && (await res.json())?.browserConnected) return server;
      } catch {
        // Not reachable: try the next one.
      }
    }
    return servers[0];
  }

  async function request(route, init = {}) {
    const { url, token } = await pickServer();
    let response;
    try {
      response = await fetchImpl(bridgeEndpoint(url, route), {
        ...init,
        redirect: 'error',
        headers: { ...(init.headers ?? {}), [TOKEN_HEADER]: token },
      });
    } catch (error) {
      preferred = null;
      throw new BridgeUnavailableError(
        `Cannot reach the Morphora studio at ${url} (${error instanceof Error ? error.message : String(error)}). ` +
          'Is `pnpm dev:creator` still running?',
      );
    }
    const text = await response.text();
    let body;
    try {
      body = text ? JSON.parse(text) : {};
    } catch {
      body = { error: text.slice(0, 300) };
    }
    if (!response.ok) {
      preferred = null;
      throw new Error(body?.error ?? `Studio bridge returned HTTP ${response.status}.`);
    }
    if (route === '/health' ? body?.browserConnected : true) preferred = { url, token };
    return body;
  }

  return {
    health: () => request('/health'),
    async maintainSession(signal) {
      while (!signal.aborted) {
        try {
          const { url, token } = await pickServer();
          const session = bridgeEndpoint(url, '/session');
          const response = await fetchImpl(session, {
            signal, headers: { [TOKEN_HEADER]: token }, redirect: 'error',
          });
          // Consume keep-alives without buffering a long-running session.
          if (response.ok && response.body) {
            await response.body.pipeTo(new WritableStream(), { signal });
          }
        } catch {
          // The studio can start after the MCP client or restart during editing.
        }
        if (!signal.aborted) await new Promise(resolve => setTimeout(resolve, 3000).unref());
      }
    },
    async command(command, args = {}) {
      const body = await request('/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command, args }),
      });
      return body.result;
    },
    async upload(data, type, name) {
      const body = await request('/blobs', {
        method: 'POST',
        headers: { 'Content-Type': type, 'x-morphora-name': encodeURIComponent(name).slice(0, 120) },
        body: data,
      });
      return body.id;
    },
  };
}
