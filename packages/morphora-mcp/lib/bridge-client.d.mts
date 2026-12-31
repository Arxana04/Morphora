import type { BridgeClient } from './mcp-server.mjs';
export const DEFAULT_STATE_FILE: string;
export class BridgeUnavailableError extends Error {}
/** True for http(s) URLs on this machine (localhost, 127.x, ::1). */
export function isLoopback(url: string): boolean;
export function discoverBridges(env?: Record<string, string | undefined>): Array<{ url: string; token: string }>;
export function discoverBridge(env?: Record<string, string | undefined>): { url: string; token: string };
export function createBridgeClient(options?: {
  env?: Record<string, string | undefined>;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}): BridgeClient & { maintainSession(signal: AbortSignal): Promise<void> };
