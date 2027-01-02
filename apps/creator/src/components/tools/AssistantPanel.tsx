import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, ShieldCheck } from 'lucide-react';
import { useCreatorStore } from '../../store/useCreatorStore';
import { formatShortcut } from '../../runtime/shortcuts';
import { Card, CopyBlock, StatusDot, useCopy } from './ui';
import { useTabList } from '../tabControls';

type ClientId = 'claude' | 'antigravity' | 'opencode' | 'codex' | 'other';

const CLIENTS: Array<{ id: ClientId; label: string }> = [
  { id: 'claude', label: 'Claude Code' },
  { id: 'antigravity', label: 'Antigravity' },
  { id: 'opencode', label: 'OpenCode' },
  { id: 'codex', label: 'Codex' },
  { id: 'other', label: 'Other' },
];

export const EXAMPLE_PROMPTS = [
  'Make my Morphora character an athletic 1.82 m swordsman with tanned skin, then show me a 3/4 view.',
  'Look at the reference photo in Morphora and match the body type and height to it as closely as you can.',
  'Build the object in my Morphora reference photo with img2threejs and put it in the right hand.',
  'Try three body presets on my character, screenshot each from the front, and keep the one that looks most heroic.',
];

function mcpJson(serverPath: string): string {
  return JSON.stringify({ mcpServers: { morphora: { command: 'node', args: [serverPath] } } }, null, 2);
}

function relativeTime(at: number, now: number): string {
  const seconds = Math.max(0, Math.round((now - at) / 1000));
  if (seconds < 5) return 'just now';
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes}m ago` : `${Math.round(minutes / 60)}h ago`;
}

const ClientInstructions: React.FC<{ client: ClientId; serverPath: string }> = ({ client, serverPath }) => {
  const quoted = /\s/.test(serverPath) ? `"${serverPath}"` : serverPath;
  switch (client) {
    case 'claude':
      return (
        <div className="space-y-2">
          <p className="text-[10.5px] leading-relaxed text-[#A19CB5]">
            Working inside this repository? It already ships a <code className="text-[var(--accent)]">.mcp.json</code>. Approve the{' '}
            <b className="text-[var(--ink)]">morphora</b> server when Claude Code asks. To use it from any folder, run:
          </p>
          <CopyBlock id="claude-cmd" label="Terminal" text={`claude mcp add --scope user morphora -- node ${quoted}`} wrap />
        </div>
      );
    case 'codex':
      return (
        <div className="space-y-2">
          <CopyBlock id="codex-cmd" label="Terminal" text={`codex mcp add morphora -- node ${quoted}`} wrap />
          <p className="text-[10.5px] text-[#A19CB5]">Or add it to ~/.codex/config.toml:</p>
          <CopyBlock
            id="codex-toml"
            label="config.toml"
            text={`[mcp_servers.morphora]\ncommand = "node"\nargs = [${JSON.stringify(serverPath)}]`}
          />
        </div>
      );
    case 'antigravity':
      return (
        <div className="space-y-2">
          <p className="text-[10.5px] leading-relaxed text-[#A19CB5]">
            In Antigravity open the Agent panel menu → <b className="text-[var(--ink)]">MCP Servers</b> → <b className="text-[var(--ink)]">Manage MCP Servers</b> →{' '}
            <b className="text-[var(--ink)]">View raw config</b>, add this entry and save:
          </p>
          <CopyBlock id="antigravity-json" label="mcp_config.json" text={mcpJson(serverPath)} />
        </div>
      );
    case 'opencode':
      return (
        <div className="space-y-2">
          <p className="text-[10.5px] leading-relaxed text-[#A19CB5]">Add this to <code className="text-[var(--accent)]">opencode.json</code> in the folder you work in:</p>
          <CopyBlock id="opencode-json" label="opencode.json" text={JSON.stringify({ $schema: 'https://opencode.ai/config.json', mcp: { servers: { morphora: { type: 'local', command: ['node', serverPath] } } } }, null, 2)} />
        </div>
      );
    default:
      return (
        <div className="space-y-2">
          <p className="text-[10.5px] leading-relaxed text-[#A19CB5]">
            Any MCP client (Claude Desktop, Cursor, VS Code, Windsurf…) can launch the server over stdio with Node 18+:
          </p>
          <CopyBlock id="generic-json" label="MCP config" text={mcpJson(serverPath)} />
        </div>
      );
  }
};

export const AssistantPanel: React.FC = () => {
  const agentBridge = useCreatorStore((s) => s.agentBridge);
  const agentInfo = useCreatorStore((s) => s.agentInfo);
  const agentLog = useCreatorStore((s) => s.agentLog);
  const [client, setClient] = useState<ClientId>('claude');
  const clientTabs = useTabList(CLIENTS.map((c) => c.id), client, setClient);
  const [now, setNow] = useState(() => Date.now());
  const [copied, copy] = useCopy();

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, []);

  const serverPath = agentInfo?.mcpServerPath ?? '<path-to-Morphora>/packages/morphora-mcp/bin/morphora-mcp.mjs';
  const status =
    agentBridge === 'connected'
      ? { title: 'MCP connected', body: 'Your assistant is connected to this studio.' }
      : agentBridge === 'ready'
      ? { title: 'Ready for your assistant', body: 'The studio bridge is running. Connect an assistant below, then just ask.' }
      : agentBridge === 'unavailable'
        ? {
            title: 'Assistant bridge not available',
            body: 'Assistants connect through the local studio server. Run `pnpm dev:creator` (or `pnpm --filter @character-studio/creator preview`) and open that page.',
          }
        : { title: 'Connecting to the studio bridge…', body: 'Reconnecting automatically.' };

  return (
    <div data-testid="assistant-panel" className="space-y-3">
        <div
          data-testid="assistant-status"
          data-state={agentBridge}
          className="flex gap-2.5 rounded-lg border border-[#2A2638] bg-[var(--panel)] p-3"
        >
          {agentBridge === 'connected' && <div className="pt-1"><StatusDot tone="ok" /></div>}
          <div className="min-w-0">
            <div className="text-xs font-medium text-[#F5F3FB]">{status.title}</div>
            <p className="mt-0.5 text-[10.5px] leading-relaxed text-[#A19CB5]">{status.body}</p>
          </div>
        </div>

        <Card title="Connect your assistant">
          <div role="tablist" aria-label="Assistant" className="flex flex-wrap gap-1 rounded-md bg-[#0A0910] p-0.5 border border-[#2A2638]">
            {CLIENTS.map((c) => (
              <button
                key={c.id}
                type="button"
                {...clientTabs.tabProps(c.id)}
                data-testid={`assistant-tab-${c.id}`}
                onClick={() => setClient(c.id)}
                className="grow rounded px-1.5 py-1 text-[10.5px] text-[#A19CB5] hover:text-[var(--ink)] aria-selected:bg-[#7C5CFF]/25 aria-selected:text-[#F5F3FB] cursor-pointer"
              >
                {c.label}
              </button>
            ))}
          </div>
          <div {...clientTabs.panelProps(client)} className="space-y-2">
            <ClientInstructions client={client} serverPath={serverPath} />
            <p className="text-[10px] text-[#6C6782]">Restart the assistant after adding the server. Keep this studio tab open while it works.</p>
          </div>
        </Card>

        <Card title="Ask for something">
          <ul className="space-y-1.5">
            {EXAMPLE_PROMPTS.map((prompt, index) => (
              <li key={prompt}>
                <button
                  type="button"
                  onClick={() => copy(`prompt-${index}`, prompt)}
                  className="w-full text-left rounded-md border border-[#2A2638] bg-[var(--paper)] px-2.5 py-1.5 text-[10.5px] leading-relaxed text-[var(--ink)] hover:border-[#7C5CFF] cursor-pointer"
                >
                  “{prompt}”
                  <span className="block mt-0.5 text-[9.5px] text-[#7E7994]">{copied === `prompt-${index}` ? 'Copied ✓' : 'Click to copy'}</span>
                </button>
              </li>
            ))}
          </ul>
        </Card>

        <Card title="Activity" aside={<span className="text-[10px] text-[#7E7994]">{agentLog.length ? `${agentLog.length} recent` : ''}</span>}>
          {agentLog.length === 0 ? (
            <p className="text-[11px] text-[#7E7994]" data-testid="assistant-activity-empty">
              No assistant activity yet. Edits your assistant makes show up here and can be undone with {formatShortcut('Z')}.
            </p>
          ) : (
            <ul className="space-y-1" data-testid="assistant-activity">
              {agentLog.map((entry) => (
                <li key={entry.id} className="flex items-start gap-2 text-[10.5px]">
                  {entry.status === 'running' ? (
                    <Loader2 className="mt-0.5 w-3 h-3 shrink-0 animate-spin text-[#B4A2FF]" />
                  ) : entry.status === 'ok' ? (
                    <CheckCircle2 className="mt-0.5 w-3 h-3 shrink-0 text-emerald-400" />
                  ) : (
                    <AlertCircle className="mt-0.5 w-3 h-3 shrink-0 text-red-400" />
                  )}
                  <div className="min-w-0 flex-1">
                    <span className="text-[var(--ink)]">{entry.summary}</span>
                    {entry.detail && <div className="text-red-300/90 break-words">{entry.detail}</div>}
                  </div>
                  <span className="shrink-0 text-[#6C6782]">{relativeTime(entry.at, now)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <p className="flex gap-1.5 text-[10px] leading-relaxed text-[#6C6782]">
          <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-[#7E7994]" />
          Everything runs on this computer. Your assistant only sees screenshots and the reference photo when it calls those tools, and
          nothing is saved to your library until it or you choose Save.
        </p>
    </div>
  );
};
