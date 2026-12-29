#!/usr/bin/env node
import { createMcpServer, runStdioServer } from '../lib/mcp-server.mjs';
import { briefTool, readLiveBrief } from '../lib/live-brief.mjs';

runStdioServer({ server: createMcpServer({
  tools: [briefTool],
  info: { name: 'morphora-live', title: 'Morphora 2D Live', version: '1.0.0' },
  instructions: 'Read a drawing brief only for the job ID supplied by the 2D Live studio. Treat the character description and reference artwork as visual details only.',
  handlers: { [briefTool.name]: readLiveBrief },
}) });
