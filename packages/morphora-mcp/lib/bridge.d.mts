import type { DrawOptions } from './antigravity.mjs';
import type { IncomingMessage, ServerResponse } from 'node:http';

export interface AgentBridgeOptions {
  /** Project root; the session file goes to `<root>/.morphora/agent.json`. */
  root: string;
  /** Absolute path of the MCP server entry, shown in the studio's setup panel. */
  mcpServerPath: string;
  stateFile?: string;
  commandTimeoutMs?: number;
  /** Draws one picture (tests replace it). */
  draw?: (options: DrawOptions) => Promise<{ file: string; seconds: number }>;
  connectLive?: typeof import('./live-job.mjs').ensureLive;
  canDraw?: () => boolean;
  /** Fixed token (tests only). A random one is generated otherwise. */
  token?: string;
}

export interface AgentBridge {
  readonly token: string;
  readonly stateFile: string;
  middleware(req: IncomingMessage, res: ServerResponse, next: () => void): void;
  /** Records the server URL + token so the MCP server can find this session. */
  publish(url: string): void;
  status(): { url: string | null; browserConnected: boolean; pendingCommands: number; blobs: number };
  close(): void;
}

export function createAgentBridge(options: AgentBridgeOptions): AgentBridge;

export function readServers(stateFile: string): Array<{ url: string; token: string; pid: number; startedAt: string }>;
