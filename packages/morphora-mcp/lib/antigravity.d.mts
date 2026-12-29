export type DrawOptions = ({ prompt: string; liveJob?: never } | { liveJob: string; prompt?: never }) & {
  /** Approved pictures, already inside `folder`. */
  references?: string[];
  folder: string;
  command?: string;
  /** Where Antigravity keeps its conversations. */
  brain?: string;
  timeoutMs?: number;
  /** Ends the command when the user presses Stop. */
  signal?: AbortSignal;
}

export function findAgy(env?: NodeJS.ProcessEnv, home?: string): string | null;
export function isPicture(file: string): boolean;
export function findPicture(folder: string, conversation: string | null | undefined, since: number, brain: string): string | null;
export function drawWithAntigravity(options: DrawOptions): Promise<{ file: string; seconds: number }>;
