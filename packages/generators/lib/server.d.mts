import type { IncomingMessage, ServerResponse } from 'node:http';

export interface GeneratorEngine {
  status(root: string): { ready: boolean; missing: string[] };
  /** Upload name → [file name in the job folder, size limit in bytes]. */
  inputs?: Record<string, [string, number]>;
  result: { file: string; type: string };
  timeoutMs: number;
  command(root: string, dir: string, params: Record<string, unknown>): { file: string; args: string[]; cwd?: string };
}
export interface GeneratorOptions {
  root: string;
  /** Replaces the built-in engines. Used by tests. */
  engines?: Record<string, GeneratorEngine>;
  /** Stops a job when its page has not asked about it for this long. */
  abandonedMs?: number;
}
export declare const GENERATOR_PREFIX: string;
export declare function createGenerators(options: GeneratorOptions): {
  middleware(req: IncomingMessage, res: ServerResponse, next: () => void): void;
  close(): void;
};
