import { describe, expect, it } from 'vitest';
import { isLoopback } from '../../packages/morphora-mcp/lib/bridge-client.mjs';

describe('MCP bridge token scope', () => {
  it('only treats this machine as a studio the session token may go to', () => {
    for (const url of ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://[::1]:5173', 'https://app.localhost'])
      expect(isLoopback(url)).toBe(true);
    for (const url of ['http://127.example.com', 'http://user@localhost', 'http://example.com', 'http://localhost.example.com', 'file:///etc/passwd', 'not a url'])
      expect(isLoopback(url)).toBe(false);
  });
});
