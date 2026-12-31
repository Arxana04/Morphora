import type { DrawOptions } from './antigravity.mjs';

export const SHEET_COMMANDS: string[];
export const SHEET_TOOLS: { name: string; description: string; inputSchema: Record<string, unknown> }[];

type Content = { type: string; text?: string; data?: string; mimeType?: string };
type SheetHandler = (args: { sheet?: string; path?: string }) => Promise<Content[]>;

export function sheetHandlers(options: {
  client: { command(name: string, args?: unknown): Promise<any> };
  uploadImage(file: string): Promise<{ blobId: string }>;
  text(value: unknown): Content;
  tmpDir: string;
  signal?: AbortSignal;
  /** How often to ask the studio whether to go on, in milliseconds. */
  every?: number;
  draw?: (options: DrawOptions) => Promise<{ file: string; seconds: number }>;
}): Record<'morphora_sheet_plan' | 'morphora_sheet_status' | 'morphora_sheet_submit' | 'morphora_generate_sheet', SheetHandler>;
