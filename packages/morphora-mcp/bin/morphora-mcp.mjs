#!/usr/bin/env node
// Morphora MCP server entry point. Register it with your agent, e.g.:
//   claude mcp add morphora -- node /abs/path/to/packages/morphora-mcp/bin/morphora-mcp.mjs
import { runStdioServer } from '../lib/mcp-server.mjs';

const [major] = process.versions.node.split('.').map(Number);
if (major < 18) {
  process.stderr.write(`morphora-mcp needs Node.js 18 or newer (found ${process.versions.node}).\n`);
  process.exit(1);
}

runStdioServer();
process.stderr.write('morphora-mcp ready (stdio). Waiting for an MCP client…\n');
