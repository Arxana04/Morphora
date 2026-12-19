import { useEffect, useRef, useState } from 'react';
import { Video } from 'lucide-react';
import { useMotion } from '../runtime/alexMotion';
import { VIDEO } from './motion';

export function VideoMotion() {
  const request = useRef<AbortController | null>(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const { frames, clip, review } = useMotion();
  useEffect(() => () => request.current?.abort(), []);
  async function load(file: File) {
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setStatus('Opening video…');
    try {
      const { capture } = await import('./capture');
      if (controller.signal.aborted) return;
      const result = await capture(file, controller.signal, setStatus);
      if (controller.signal.aborted) return;
      useMotion.setState({
        frames: result,
        clip: VIDEO,
        fraction: 0,
        seek: 0,
        playing: true,
        review: '',
      });
      setStatus('');
    } catch (e) {
      if (!controller.signal.aborted) setStatus(e instanceof Error ? e.message : 'Video import failed.');
    } finally {
      if (request.current === controller) setBusy(false);
    }
  }
  return (
    <section className="space-y-2 text-xs">
      <strong className="flex items-center gap-2">
        <Video size={16} /> Video motion · Beta
      </strong>
      <p className="text-[11px] leading-relaxed">
        One person, full body, 0.5–10 seconds. Downloads a pose model. Your video stays on this device.
      </p>
      {busy ? (
        <button
          type="button"
          onClick={() => {
            request.current?.abort();
            setStatus('');
          }}
        >
          Cancel
        </button>
      ) : (
        <label className="relative block cursor-pointer rounded-lg border border-violet-400/60 px-3 py-2 text-center focus-within:ring-2">
          {frames ? 'Replace video' : 'Choose video'}
          <input
            type="file"
            aria-label="Video motion"
            accept="video/mp4,video/webm,video/quicktime"
            className="absolute inset-0 w-full cursor-pointer opacity-0"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void load(f);
            }}
          />
        </label>
      )}
      {frames && (
        <div className="flex justify-between gap-2">
          <button
            type="button"
            aria-pressed={clip === VIDEO}
            onClick={() => useMotion.setState({ clip: VIDEO, playing: true, seek: 0, fraction: 0 })}
          >
            Replay preview
          </button>
          <button
            type="button"
            onClick={() =>
              useMotion.setState({
                frames: null,
                review: '',
                clip: '',
                playing: false,
                seek: null,
                fraction: 0,
              })
            }
          >
            Clear
          </button>
        </div>
      )}
      {frames && clip === VIDEO && review && (
        <p>Export GLB includes this motion and garment adjustments.</p>
      )}
      <p role="status" className="text-[11px]">
        {status || review}
      </p>
    </section>
  );
}
