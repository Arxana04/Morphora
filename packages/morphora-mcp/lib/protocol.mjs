// Shared constants for the studio bridge (Vite side), the browser client and the MCP server.
export const BRIDGE_PREFIX = '/__morphora/agent';
export const TOKEN_HEADER = 'x-morphora-token';
export const STATE_DIR = '.morphora';
export const STATE_FILE = 'agent.json';
export const MAX_COMMAND_BYTES = 1024 * 1024;
export const MAX_BLOB_BYTES = 64 * 1024 * 1024;
export const MAX_RESULT_BYTES = 96 * 1024 * 1024;
export const DEFAULT_COMMAND_TIMEOUT_MS = 60_000;
/** Generating motion runs a local AI model. Node's fetch gives up after five minutes, so stay below that. */
/** The first photo downloads 4.8 MB of face models. */
export const COMMAND_TIMEOUTS_MS = { play_motion: 280_000, character_from_image: 280_000, pose: 120_000 };

/** Commands the browser studio understands. The MCP tools map onto these. */
export const STUDIO_COMMANDS = [
  'get_state',
  'list_assets',
  'update_character',
  'history',
  'save',
  'screenshot',
  'set_reference_image',
  'get_reference_image',
  'character_from_image',
  'import_model',
  'update_prop',
  'export_character',
  'design_hair',
  'shape_face',
  'design_outfit',
  'play_motion',
  'pose',
  'tissue_motion',
  'sheet_plan',
  'sheet_submit',
  'sheet_task',
  'sheet_job',
];
