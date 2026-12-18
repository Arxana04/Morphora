import type { BridgeClient } from './mcp-server.mjs';
export const DEFAULT_STATE_FILE: string;
export class BridgeUnavailableError extends Error {}
export function discoverBridges(env?: Record<string, string | undefined>): Array<{ url: string; token: string }>;
export function discoverBridge(env?: Record<string, string | undefined>): { url: string; token: string };
export function createBridgeClient(options?: {
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}): BridgeClient;
