import React, { useRef } from 'react';
import { Diamond, Pause, Play, Repeat2, SkipBack, Trash2 } from 'lucide-react';
import { keyAt, playPoses, removeAnimation, savedPose, seekPose, setClip, setPose, startAnimation, usePosing } from '../runtime/posing';
import { useCreatorStore } from '../store/useCreatorStore';

const icon = 'grid size-7 shrink-0 place-items-center rounded-md border border-[var(--line)] text-[var(--ink)] hover:border-[var(--accent)] aria-pressed:bg-[#7C5CFF]/25 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed';

/** Keys of a hand-made animation. Editing the pose sets a key at the playhead. */
export const PoseTimeline: React.FC = () => {
  const clip = useCreatorStore((s) => s.config.poseClip), { time, playing } = usePosing();
  const track = useRef<HTMLDivElement>(null), drag = useRef<{ from: number; at: number } | null>(null);
  if (!clip)
    return (
      <div className="flex items-center gap-2 text-[11px] text-[var(--muted)]">
        <button type="button" data-testid="pose-animate" onClick={startAnimation} className="flex h-7 items-center gap-1.5 rounded-md border border-[var(--line)] px-2.5 text-[var(--ink)] hover:border-[var(--accent)] cursor-pointer"><Diamond className="size-3" /> Animate this pose</button>
        Makes the current pose the first key of an animation.
      </div>
    );
  const here = keyAt(clip, time);
  const share = (e: React.PointerEvent) => {
    const box = track.current!.getBoundingClientRect();
    return Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
  };
  const place = (from: number, to: number) => {
    const moved = clip.keys.find((k) => k.time === from);
    if (!moved) return from;
    const at = Math.round(to * 200) / 200;
    if (clip.keys.some((k) => k !== moved && Math.abs(k.time - at) < 0.013)) return from;
    setClip({ ...clip, keys: clip.keys.map((k) => (k === moved ? { ...k, time: at } : k)) }, 'key:move');
    usePosing.setState({ time: at, playing: false });
    return at;
  };
  return (
    <div data-testid="pose-timeline" className="flex items-center max-md:flex-wrap gap-2 text-[11px] text-[var(--muted)]">
      <button type="button" aria-label="Back to the start" className={icon} onClick={() => seekPose(0)}><SkipBack className="size-3.5" /></button>
      <button type="button" data-testid="pose-play" aria-label={playing ? 'Pause' : 'Play'} title="Space" className={icon} onClick={() => playPoses()}>{playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}</button>
      <span className="w-20 shrink-0 tabular-nums" data-testid="pose-time">{(time * clip.duration).toFixed(2)} / {clip.duration.toFixed(1)} s</span>
      <div ref={track} data-testid="pose-track" role="slider" aria-label="Animation time" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(time * 100)} tabIndex={0}
        onKeyDown={(e) => { const step = e.key === 'ArrowRight' ? 0.01 : e.key === 'ArrowLeft' ? -0.01 : 0; if (step) { e.preventDefault(); seekPose(time + step); } }}
        onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); seekPose(share(e)); }}
        onPointerMove={(e) => { if (drag.current) drag.current.at = place(drag.current.at, share(e)); else if (e.buttons & 1) seekPose(share(e)); }}
        onPointerUp={() => { drag.current = null; }}
        className="relative mx-1.5 h-7 min-w-24 flex-1 max-md:order-first max-md:basis-full cursor-pointer rounded-md border border-[var(--line)] bg-[var(--paper)] touch-none">
        <span aria-hidden className="absolute inset-y-0 w-px bg-[#ffb638]" style={{ left: `${time * 100}%` }} />
        {clip.keys.map((key) => (
          <button key={key.time} type="button" data-testid="pose-key" aria-label={`Key at ${(key.time * clip.duration).toFixed(2)} seconds`} title="Drag to change its time"
            onPointerDown={(e) => { e.stopPropagation(); track.current!.setPointerCapture(e.pointerId); drag.current = { from: key.time, at: key.time }; seekPose(key.time); }}
            onClick={() => seekPose(key.time)}
            className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 cursor-grab p-1" style={{ left: `${key.time * 100}%` }}>
            <span className={`block size-2.5 rotate-45 rounded-[2px] ${Math.abs(key.time - time) < 0.013 ? 'bg-[#ffb638]' : 'bg-[var(--accent)]'}`} />
          </button>
        ))}
      </div>
      <button type="button" data-testid="pose-add-key" disabled={here >= 0} title="Set a key here (K)" className={icon + ' w-auto! px-2 flex! items-center gap-1.5'} onClick={() => setPose(savedPose(), 'key:add' + Date.now())}><Diamond className="size-3" /> Key</button>
      <button type="button" data-testid="pose-delete-key" disabled={here < 0 || clip.keys.length < 2} aria-label="Delete this key" title="Delete this key" className={icon} onClick={() => setClip({ ...clip, keys: clip.keys.filter((_, i) => i !== here) }, 'key:delete' + Date.now())}><Trash2 className="size-3.5" /></button>
      <button type="button" data-testid="pose-loop" aria-pressed={clip.loop} aria-label="Loop" title="Loop" className={icon} onClick={() => setClip({ ...clip, loop: !clip.loop }, 'loop')}><Repeat2 className="size-3.5" /></button>
      <label className="flex shrink-0 items-center gap-1">Length
        <input type="number" data-testid="pose-duration" min={0.1} max={30} step={0.1} value={clip.duration} onChange={(e) => { const v = e.target.valueAsNumber; if (v >= 0.1 && v <= 30) setClip({ ...clip, duration: v }, 'duration'); }}
          className="w-14 rounded-md border border-[var(--line)] bg-[var(--paper)] px-1.5 py-1 text-[var(--ink)]" /> s
      </label>
      <button type="button" data-testid="pose-remove-animation" onClick={removeAnimation} className="shrink-0 text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer">Remove</button>
    </div>
  );
};
