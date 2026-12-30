import type { Stats } from 'node:fs';
export function readLiveFile(file: string, limit: number, validate?: (info: Stats) => void): Buffer;
