export interface McpTool {
  name: string;
  title?: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: { readOnlyHint: boolean; destructiveHint: boolean; openWorldHint: boolean; idempotentHint: boolean };
}
export type TextContent = { type: 'text'; text: string };
export type ImageContent = { type: 'image'; data: string; mimeType: string };
export type ToolContent = TextContent | ImageContent;
export type ToolName =
  | 'morphora_capabilities'
  | 'morphora_status'
  | 'morphora_get_character'
  | 'morphora_list_assets'
  | 'morphora_update_character'
  | 'morphora_history'
  | 'morphora_save'
  | 'morphora_screenshot'
  | 'morphora_set_reference_image'
  | 'morphora_get_reference_image'
  | 'morphora_character_from_image'
  | 'morphora_import_model'
  | 'morphora_update_prop'
  | 'morphora_design_hair'
  | 'morphora_shape_face'
  | 'morphora_pose'
  | 'morphora_design_outfit'
  | 'morphora_play_motion'
  | 'morphora_export_character'
  | 'morphora_sheet_plan'
  | 'morphora_sheet_submit'
  | 'morphora_generate_sheet'
  | 'morphora_sheet_status'
  | 'morphora_tissue_motion';
/** Content is typed loosely as `any` element-wise so callers can read `.text` / `.data` directly. */
export type ToolHandler = (args: Record<string, any>) => Promise<Array<ToolContent & Record<string, any>>>;
export type ToolHandlers = Record<ToolName, ToolHandler>;
export interface BridgeClient {
  health(): Promise<{ bridge: string; url: string | null; browserConnected: boolean }>;
  command(command: string, args?: Record<string, unknown>): Promise<any>;
  upload(data: Uint8Array, type: string, name: string): Promise<string>;
}
export const SERVER_INFO: { name: string; title: string; version: string };
export const SUPPORTED_PROTOCOL_VERSIONS: string[];
export const SERVER_INSTRUCTIONS: string;
export const TOOLS: McpTool[];
export function createToolHandlers(options?: { client?: BridgeClient; tmpDir?: string; workspace?: string; signal?: AbortSignal }): ToolHandlers;
export function createMcpServer(options?: { onConnected?: () => void; handlers?: Partial<ToolHandlers> & Record<string, ToolHandler>; tools?: McpTool[]; info?: typeof SERVER_INFO; instructions?: string }): {
  handleMessage(message: unknown): Promise<Record<string, any> | null>;
};
export function runStdioServer(options?: {
  input?: NodeJS.ReadableStream & { setEncoding(enc: string): void };
  output?: NodeJS.WritableStream;
  server?: ReturnType<typeof createMcpServer>;
}): void;

export function sniffType(data: Buffer): 'image/png' | 'image/jpeg' | 'image/webp' | 'model/gltf-binary' | 'application/x-npz' | null;
