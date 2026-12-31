import React, { useEffect, useRef, useState } from 'react';
import { MessageSquareText } from 'lucide-react';
import { GENERATED, useMotion } from '../runtime/alexMotion';
import { generate, generatorStatus, playSomaMotion, type GeneratorStatus } from '../runtime/generators';

const field = 'w-full rounded-lg border border-[#39334b] bg-[#191622] px-2.5 py-2 text-xs text-[#F5F3FB] focus-visible:outline-2 focus-visible:outline-[#B4A2FF]';
const button = 'rounded-lg border border-violet-400/60 px-3 py-2 text-xs text-[#F5F3FB] cursor-pointer hover:bg-violet-500/20 disabled:cursor-default disabled:opacity-40';

/** Text to motion with a local Kimodo install, plus import of finished .npz clips. */
export const TextMotion: React.FC = () => {
  const { generated, clip } = useMotion();
  const [status, setStatus] = useState<GeneratorStatus | null | undefined>();
  const [prompt, setPrompt] = useState('');
  const [seconds, setSeconds] = useState(5);
  const [seed, setSeed] = useState(42);
  const [inPlace, setInPlace] = useState(true);
  const [loop, setLoop] = useState(false);
  const [busy, setBusy] = useState<{ progress: number; message: string } | null>(null);
  const [note, setNote] = useState('');
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void generatorStatus(controller.signal).then((s) => !controller.signal.aborted && setStatus(s));
    return () => {
      controller.abort();
      request.current?.abort();
    };
  }, []);

  async function run(work: (signal: AbortSignal) => Promise<string>) {
    const controller = new AbortController();
    request.current = controller;
    setNote('');
    setBusy({ progress: 0, message: 'Starting' });
    try {
      const done = await work(controller.signal);
      if (!controller.signal.aborted) setNote(done);
    } catch (e) {
      if (!controller.signal.aborted) setNote(e instanceof Error ? e.message : 'Motion failed.');
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(null);
      }
    }
  }
  const create = () =>
    run(async (signal) => {
      const bytes = await generate('motion', { prompt, seconds, seed }, {
        signal, onProgress: (progress, message) => setBusy({ progress, message }),
      });
      signal.throwIfAborted();
      const { seconds: length } = await playSomaMotion(bytes, prompt.trim(), { inPlace, loop });
      return `Ready: ${length.toFixed(1)} s. Export GLB includes this motion.`;
    });
  const open = (file: File) =>
    run(async () => {
      if (file.size > 64 * 1024 * 1024) throw new Error('Motion files can be up to 64 MB.');
      const { seconds: length } = await playSomaMotion(await file.arrayBuffer(), file.name.replace(/\.npz$/i, ''), { inPlace, loop });
      return `Loaded ${length.toFixed(1)} s of motion.`;
    });
  const option = (patch: { inPlace?: boolean; loop?: boolean }) => {
    if (patch.inPlace !== undefined) setInPlace(patch.inPlace);
    if (patch.loop !== undefined) setLoop(patch.loop);
    if (generated) useMotion.setState({ generated: { ...generated, ...patch } });
  };
  const ready = status?.motion.ready;

  return (
    <section aria-label="Text to motion" className="space-y-2 border-b border-[#2A2638] pb-3 text-xs text-[#E7E2F6]">
      <strong className="flex items-center gap-2"><MessageSquareText size={16} /> Text to motion</strong>
      {ready && (
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void create(); }}>
          <textarea aria-label="Describe the motion" data-testid="motion-prompt" rows={2} maxLength={400} value={prompt} disabled={!!busy}
            onChange={(e) => setPrompt(e.target.value)} placeholder="A person bows, then draws a sword and takes a guard stance." className={field} />
          <div className="flex gap-2">
            <label className="flex-1 text-[11px]">Length
              <select className={field} value={seconds} disabled={!!busy} onChange={(e) => setSeconds(Number(e.target.value))}>
                {[2, 3, 4, 5, 6, 8, 10].map((s) => <option key={s} value={s}>{s} s</option>)}
              </select>
            </label>
            <label className="flex-1 text-[11px]">Variation
              <input type="number" min={0} max={99999} className={field} value={seed} disabled={!!busy}
                onChange={(e) => setSeed(Math.min(99999, Math.max(0, Math.round(e.target.valueAsNumber || 0))))} />
            </label>
          </div>
          {!busy && <button type="submit" data-testid="motion-generate" className={button + ' w-full'} disabled={prompt.trim().length < 3}>Generate motion</button>}
        </form>
      )}
      {status && !ready && (
        <p className="text-[11px] leading-relaxed text-[#BDB9CC]">
          Runs on this computer. Set it up once with <code className="text-violet-200">pnpm motion:setup</code> (about 6 GB), then reload.
        </p>
      )}
      {status === null && (
        <p className="text-[11px] leading-relaxed text-[#BDB9CC]">Generating needs the studio running on your computer. You can still open a finished clip here.</p>
      )}
      {busy && (
        <div className="space-y-1.5">
          <progress className="block h-1.5 w-full accent-violet-400" max={1} value={busy.progress} aria-label="Motion progress" />
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span>{busy.message}</span>
            <button type="button" className="underline cursor-pointer" onClick={() => request.current?.abort()}>Cancel</button>
          </div>
        </div>
      )}
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
        <label className="flex items-center gap-1.5"><input type="checkbox" data-testid="motion-in-place" checked={inPlace} onChange={(e) => option({ inPlace: e.target.checked })} /> Stay in place</label>
        <label className="flex items-center gap-1.5"><input type="checkbox" data-testid="motion-loop" checked={loop} onChange={(e) => option({ loop: e.target.checked })} /> Smooth loop</label>
      </div>
      {!busy && (
        <label className={'relative block text-center focus-within:ring-2 ' + button}>
          Open motion clip (.npz)
          <input type="file" accept=".npz" aria-label="Kimodo motion clip" data-testid="motion-file" className="absolute inset-0 w-full cursor-pointer opacity-0"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void open(file);
            }} />
        </label>
      )}
      {generated && (
        <button type="button" data-testid="motion-replay" aria-pressed={clip === GENERATED} className={button + ' w-full truncate aria-pressed:bg-violet-500/20'}
          onClick={() => useMotion.setState({ clip: GENERATED, playing: true, fraction: 0, seek: 0 })}>
          {generated.label}
        </button>
      )}
      <p role="status" className="text-[11px]">{note}</p>
    </section>
  );
};
