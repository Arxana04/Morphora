import type { McpTool, TextContent } from './mcp-server.mjs';
export const briefTool: McpTool;
export function createLiveJob(): { job: string; folder: string; publish(data: unknown): void; read(): boolean; dispose(): void };
export function readLiveBrief(args: { job: string }): Promise<TextContent[]>;
