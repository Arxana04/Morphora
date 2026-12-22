import { readSomaMotion } from '@character-studio/motion-retarget';
import { GENERATED, useMotion } from './alexMotion';

const PREFIX = '/__morphora/generate';
export type GeneratorName = 'motion' | 'video4d';
export type GeneratorStatus = Record<GeneratorName, { ready: boolean; missing: string[] }>;
interface Job {
  id: string;
  state: 'waiting' | 'running' | 'done' | 'failed' | 'cancelled';
  progress: number;
  message: string;
}
export type Progress = (progress: number, message: string) => void;

async function call(path: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(PREFIX + path, { cache: 'no-store', ...init });
  if (res.ok) return res;
  const body = (await res.json().catch(() => null)) as { error?: string } | null;
  throw new Error(body?.error ?? 'The local generator is not available.');
}
const json = (method: string, body: unknown): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/** Null on the published website, where no local server exists. */
export async function generatorStatus(signal?: AbortSignal): Promise<GeneratorStatus | null> {
  try {
    const res = await fetch(PREFIX + '/status', { cache: 'no-store', signal });
    if (!res.ok || !res.headers.get('content-type')?.includes('json')) return null;
    return (await res.json()) as GeneratorStatus;
  } catch {
    return null;
  }
}

/** Runs one generation from upload to result. Aborting stops the process too. */
export async function generate(
  engine: GeneratorName,
  params: Record<string, unknown>,
  { files = {}, signal, onProgress }: { files?: Record<string, Blob>; signal?: AbortSignal; onProgress?: Progress } = {},
): Promise<ArrayBuffer> {
  let job = (await (await call('/jobs', json('POST', { engine }))).json()) as Job;
  const path = `/jobs/${job.id}`;
  // `keepalive` lets the request finish after a reload or a closed tab.
  const discard = () => void call(path, { method: 'DELETE', keepalive: true }).catch(() => {});
  window.addEventListener('pagehide', discard);
  try {
    for (const [name, file] of Object.entries(files)) {
      onProgress?.(0, 'Copying files');
      await call(`${path}/files/${name}`, { method: 'PUT', body: file, signal });
    }
    signal?.throwIfAborted();
    job = (await (await call(path + '/start', json('POST', params))).json()) as Job;
    while (job.state === 'running') {
      onProgress?.(job.progress, job.message);
      await new Promise((resolve) => setTimeout(resolve, 400));
      signal?.throwIfAborted();
      job = (await (await call(path, { signal })).json()) as Job;
    }
    if (job.state !== 'done') throw new Error(job.message);
    return await (await call(path + '/result', { signal })).arrayBuffer();
  } finally {
    window.removeEventListener('pagehide', discard);
    discard();
  }
}

/** Plays a Kimodo clip on the current character. */
export async function playSomaMotion(bytes: ArrayBuffer, label: string, options: { inPlace: boolean; loop: boolean }) {
  const motion = await readSomaMotion(bytes);
  useMotion.setState({ generated: { motion, label, ...options }, clip: GENERATED, playing: true, fraction: 0, seek: 0 });
  return { frames: motion.frames, seconds: (motion.frames - 1) / motion.fps };
}
