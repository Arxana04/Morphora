// Browser side of the AI-agent bridge: listens for commands from the local
// MCP server (via the Vite dev/preview server) and runs them one at a time.
import { useCreatorStore } from '../store/useCreatorStore';
import { describeCommand, runCommand } from './commands';

const BRIDGE = '/__morphora/agent';
let started = false;

export async function startAgentClient(): Promise<void> {
  if (started || typeof window === 'undefined' || typeof EventSource === 'undefined') return;
  started = true;
  const { setAgentBridge, logAgent } = useCreatorStore.getState();

  // The bridge lives only on a local dev/preview server; a hosted site (GitHub
  // Pages) has none, so don't send it a request that can only 404.
  if (!/^(localhost|127\.0\.0\.1|\[::1\])$|\.localhost$/.test(window.location.hostname)) {
    setAgentBridge('unavailable', null);
    return;
  }

  let info: { mcpServerPath: string; projectRoot: string };
  try {
    const response = await fetch(`${BRIDGE}/info`, { headers: { Accept: 'application/json' } });
    const type = response.headers.get('content-type') ?? '';
    if (!response.ok || !type.includes('application/json')) throw new Error('no bridge');
    info = await response.json();
  } catch {
    // Static hosting: the bridge only exists on the local dev/preview server.
    setAgentBridge('unavailable', null);
    return;
  }

  setAgentBridge('connecting', { mcpServerPath: info.mcpServerPath, projectRoot: info.projectRoot });

  // Stable per-tab id: reconnects replace this tab's old connection, and the
  // bridge sends agent commands to the tab the user focused most recently.
  const tab = crypto.randomUUID();
  const isActive = () => document.visibilityState === 'visible' && document.hasFocus();
  const reportPresence = () => {
    if (!isActive()) return;
    void fetch(`${BRIDGE}/presence`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tab, active: true }),
    })
      .then((response) => response.arrayBuffer()) // drain, so the request completes
      .catch(() => undefined);
  };
  window.addEventListener('focus', reportPresence);
  document.addEventListener('visibilitychange', reportPresence);

  const source = new EventSource(`${BRIDGE}/events?tab=${tab}&active=${isActive() ? 1 : 0}`);
  source.onopen = () => {
    setAgentBridge('ready');
    reportPresence();
  };
  source.addEventListener('mcp', event => {
    setAgentBridge((event as MessageEvent<string>).data === 'true' ? 'connected' : 'ready');
  });
  source.onerror = () => setAgentBridge('connecting');

  let queue: Promise<void> = Promise.resolve();
  source.addEventListener('command', (event) => {
    let message: { id: string; command: string; args: Record<string, unknown> };
    try {
      message = JSON.parse((event as MessageEvent<string>).data);
    } catch {
      return;
    }
    queue = queue.then(() => execute(message));
  });

  async function execute({ id, command, args }: { id: string; command: string; args: Record<string, unknown> }) {
    const summary = describeCommand(command, args ?? {});
    logAgent({ id, at: Date.now(), command, summary, status: 'running' });
    let body: { id: string; ok: boolean; result?: unknown; error?: string };
    try {
      body = { id, ok: true, result: await runCommand(command, args ?? {}) };
      logAgent({ id, at: Date.now(), command, summary, status: 'ok' });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      body = { id, ok: false, error: message };
      logAgent({ id, at: Date.now(), command, summary, status: 'error', detail: message });
    }
    try {
      const response = await fetch(`${BRIDGE}/result`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      await response.arrayBuffer();
    } catch {
      // The agent request times out on its side; nothing else to do here.
    }
  }
}
