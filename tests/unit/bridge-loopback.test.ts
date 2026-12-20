import { describe, expect, it } from 'vitest';
import { createBridgeClient, isLoopback } from '../../packages/morphora-mcp/lib/bridge-client.mjs';

describe('MCP bridge token scope', () => {
  it('only treats this machine as a studio the session token may go to', () => {
    for (const url of ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://[::1]:5173', 'https://app.localhost'])
      expect(isLoopback(url)).toBe(true);
    for (const url of ['http://127.example.com', 'http://user@localhost', 'http://example.com', 'http://localhost.example.com', 'file:///etc/passwd', 'not a url'])
      expect(isLoopback(url)).toBe(false);
  });
});

it('keeps bridge requests on fixed local endpoints and refuses remote overrides', async () => {
  const targets: string[] = [];
  const client = (url:string) => createBridgeClient({
    env: { MORPHORA_URL: url, MORPHORA_TOKEN: 'test' } as NodeJS.ProcessEnv,
    fetchImpl: async (target: RequestInfo | URL, init?: RequestInit) => {
      targets.push(String(target));
      expect(init?.redirect).toBe('error');
      return new Response('{}');
    },
  });
  await expect(client('https://example.com').health()).rejects.toThrow();
  await client('http://127.0.0.1:5173/other?q=1').health();
  expect(targets).toEqual(['http://127.0.0.1:5173/__morphora/agent/health']);
});
