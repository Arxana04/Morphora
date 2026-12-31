import type { DrawOptions } from './antigravity.mjs';
export function pictureType(bytes: Buffer): string;
export function liveStatus(entry: string, command?: string | null): Promise<{ state: string; message: string }>;
export function ensureLive(entry: string, command?: string | null, signal?: AbortSignal): Promise<void>;
export function livePicture(body: unknown, options: {
  entry: string; command?: string | null; signal?: AbortSignal;
  draw?: (options: DrawOptions) => Promise<{ file: string; seconds: number }>; connect?: typeof ensureLive;
}): Promise<{ bytes: Buffer; type: string; seconds: number }>;
