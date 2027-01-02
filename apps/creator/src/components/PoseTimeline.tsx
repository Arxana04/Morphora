import React, { useLayoutEffect, useRef } from 'react';
import { Diamond, Pause, Play, Repeat2, SkipBack, Trash2 } from 'lucide-react';
import { keyAt, playPoses, removeAnimation, savedPose, seekPose, setClip, setPose, startAnimation, usePosing } from '../runtime/posing';
import { useCreatorStore } from '../store/useCreatorStore';

const icon = 'grid size-7 shrink-0 place-items-center rounded-md border border-[var(--line)] text-[var(--ink)] hover:border-[var(--accent)] aria-pressed:bg-[#7C5CFF]/25 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed';
const STEP = 0.01;
const MIN_GAP = 0.013;
// Module-level counters keep action keys unique across PoseTimeline remounts while useCreatorStore retains lastActionKey.
let nextKbdMoveSeq = 0;
let nextKbdDeleteSeq = 0;

/** Keys of a hand-made animation. Editing the pose sets a key at the playhead. */
export const PoseTimeline: React.FC = () => {
  const clip = useCreatorStore((s) => s.config.poseClip), { time, playing } = usePosing();
  const [durationDraft, setDurationDraft] = React.useState<string | null>(null);
  const durationDraftRef = React.useRef<string | null>(null);
  const durationInputRef = React.useRef<HTMLInputElement>(null);
  const commitDurationRef = React.useRef<(next: string) => void>(() => {});
  const track = useRef<HTMLDivElement>(null), drag = useRef<{ from: number; at: number } | null>(null);
  const updateDurationDraft = (next: string | null) => {
    durationDraftRef.current = next;
    setDurationDraft(next);
  };
  const commitDuration = (next: string) => {
    // Enter is often followed by blur; commit the draft only once.
    if (!clip || durationDraftRef.current === null) return;
    updateDurationDraft(null);
    if (next.trim() === '') return;
    const num = Number(next);
    if (!Number.isFinite(num)) return;
    const duration = Math.min(30, Math.max(0.1, num));
    if (duration !== clip.duration) setClip({ ...clip, duration }, 'duration');
  };
  commitDurationRef.current = commitDuration;
  React.useEffect(() => {
    if (!clip) {
      updateDurationDraft(null);
      return;
    }
    const input = durationInputRef.current;
    if (!input) return;
    // Native change fires immediately for arrows/spinners and on blur for typed text.
    const handleChange = () => commitDurationRef.current(input.value);
    input.addEventListener('change', handleChange);
    return () => input.removeEventListener('change', handleChange);
  }, [Boolean(clip)]);
  // Session-local stable IDs avoid changing persisted PoseKey schema while preventing key remounts during moves.
  const keyIdsRef = useRef<{ time: number; id: number }[]>([]);
  const nextKeyIdRef = useRef(1);
  const keyButtonsRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const pendingFocusIdRef = useRef<number | null>(null);
  const arrowGestureRef = useRef<{ key: 'ArrowLeft' | 'ArrowRight'; seq: number; shifted: boolean } | null>(null);
  useLayoutEffect(() => {
    const target = pendingFocusIdRef.current;
    if (target === null) return;
    pendingFocusIdRef.current = null;
    const button = keyButtonsRef.current.get(target);
    if (button) button.focus();
    else track.current?.focus();
  }, [clip?.keys]);
  if (!clip) {
    keyIdsRef.current = [];
    return (
      <div className="flex items-center gap-2 text-[11px] text-[var(--muted)]">
        <button type="button" data-testid="pose-animate" onClick={startAnimation} className="flex h-7 items-center gap-1.5 rounded-md border border-[var(--line)] px-2.5 text-[var(--ink)] hover:border-[var(--accent)] cursor-pointer"><Diamond className="size-3" /> Animate this pose</button>
        Makes the current pose the first key of an animation.
      </div>
    );
  }
  const pool = [...keyIdsRef.current];
  const keyIds: Array<number | undefined> = new Array(clip.keys.length);
  clip.keys.forEach((k, i) => {
    const match = pool.findIndex((entry) => entry.time === k.time);
    if (match >= 0) keyIds[i] = pool.splice(match, 1)[0]!.id;
  });
  clip.keys.forEach((k, i) => {
    if (keyIds[i] !== undefined) return;
    if (pool.length) {
      let best = 0;
      for (let j = 1; j < pool.length; j++) if (Math.abs(pool[j]!.time - k.time) < Math.abs(pool[best]!.time - k.time)) best = j;
      keyIds[i] = pool.splice(best, 1)[0]!.id;
    } else {
      keyIds[i] = nextKeyIdRef.current++;
    }
  });
  keyIdsRef.current = clip.keys.map((k, i) => ({ time: k.time, id: keyIds[i]! }));
  const here = keyAt(clip, time);
  const share = (e: React.PointerEvent) => {
    const box = track.current!.getBoundingClientRect();
    return Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
  };
  const place = (from: number, to: number, actionKey = 'key:move', coalesceMs?: number) => {
    const moved = clip.keys.find((k) => k.time === from);
    if (!moved) return from;
    const at = Math.round(Math.min(1, Math.max(0, to)) * 200) / 200;
    if (at === from) return from;
    if (clip.keys.some((k) => k !== moved && Math.abs(k.time - at) < MIN_GAP)) return from;
    setClip({ ...clip, keys: clip.keys.map((k) => (k === moved ? { ...k, time: at } : k)) }, actionKey, coalesceMs);
    const entry = keyIdsRef.current.find((item) => item.time === from);
    if (entry) entry.time = at;
    usePosing.setState({ time: at, playing: false });
    return at;
  };
  const onKeyKeyDown = (e: React.KeyboardEvent<HTMLDivElement>, keyTime: number, keyId: number, idx: number) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (!e.shiftKey && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      e.stopPropagation();
      seekPose(keyTime);
      return;
    }
    let target: number | null = null;
    let actionKey: string | undefined;
    let coalesceMs: number | undefined;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      if (!e.shiftKey) {
        if (!e.repeat || arrowGestureRef.current?.key !== e.key || arrowGestureRef.current.shifted) {
          arrowGestureRef.current = { key: e.key, seq: ++nextKbdMoveSeq, shifted: false };
        }
        return;
      }
      if (!e.repeat || arrowGestureRef.current?.key !== e.key || !arrowGestureRef.current.shifted) {
        arrowGestureRef.current = { key: e.key, seq: ++nextKbdMoveSeq, shifted: true };
      }
      target = e.key === 'ArrowLeft' ? keyTime - STEP : keyTime + STEP;
      actionKey = `key:move:kbd:${arrowGestureRef.current.seq}`;
      coalesceMs = Infinity;
    } else if (!e.shiftKey && (e.key === 'Home' || e.key === 'End')) {
      arrowGestureRef.current = null;
      target = e.key === 'Home' ? 0 : 1;
      actionKey = `key:move:kbd:${++nextKbdMoveSeq}`;
    }
    if (target !== null) {
      e.preventDefault();
      e.stopPropagation();
      const movedTo = place(keyTime, target, actionKey, coalesceMs);
      if (movedTo !== keyTime) pendingFocusIdRef.current = keyId;
      return;
    }
    if (!e.shiftKey && e.key === 'Delete') {
      e.preventDefault();
      e.stopPropagation();
      arrowGestureRef.current = null;
      if (clip.keys.length < 2) return;
      const nextKeys = clip.keys.filter((_, i) => i !== idx);
      const neighborIdx = idx < nextKeys.length ? idx : nextKeys.length - 1;
      const neighborOldIdx = idx < nextKeys.length ? idx + 1 : idx - 1;
      const neighbor = nextKeys[neighborIdx]!;
      pendingFocusIdRef.current = keyIds[neighborOldIdx] ?? null;
      setClip({ ...clip, keys: nextKeys }, `key:delete:${++nextKbdDeleteSeq}`);
      seekPose(neighbor.time);
    }
  };
  return (
    <div data-testid="pose-timeline" className="flex items-center max-md:flex-wrap gap-2 text-[11px] text-[var(--muted)]">
      <button type="button" aria-label="Back to the start" className={icon} onClick={() => seekPose(0)}><SkipBack className="size-3.5" /></button>
      <button type="button" data-testid="pose-play" aria-label={playing ? 'Pause' : 'Play'} title="Space" className={icon} onClick={() => playPoses()}>{playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}</button>
      <span className="w-20 shrink-0 tabular-nums" data-testid="pose-time">{(time * clip.duration).toFixed(2)} / {clip.duration.toFixed(1)} s</span>
      <div ref={track} data-testid="pose-track" role="slider" aria-label="Animation time" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(time * 100)} tabIndex={0}
        onKeyDown={(e) => { const step = e.key === 'ArrowRight' ? STEP : e.key === 'ArrowLeft' ? -STEP : 0; if (step) { e.preventDefault(); seekPose(time + step); } }}
        onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); seekPose(share(e)); }}
        onPointerMove={(e) => { if (drag.current) drag.current.at = place(drag.current.at, share(e)); else if (e.buttons & 1) seekPose(share(e)); }}
        onPointerUp={() => { drag.current = null; }}
        className="relative mx-1.5 h-7 min-w-24 flex-1 max-md:order-first max-md:basis-full cursor-pointer rounded-md border border-[var(--line)] bg-[var(--paper)] touch-none">
        <span aria-hidden className="absolute inset-y-0 w-px bg-[#ffb638]" style={{ left: `${time * 100}%` }} />
        {clip.keys.map((key, idx) => {
          const keyId = keyIds[idx]!;
          const timeText = `${(key.time * clip.duration).toFixed(2)} seconds`;
          return (
            <div key={keyId} ref={(el) => { if (el) keyButtonsRef.current.set(keyId, el); else keyButtonsRef.current.delete(keyId); }}
              role="slider" tabIndex={0} aria-valuemin={0} aria-valuemax={Number(clip.duration.toFixed(2))} aria-valuenow={Number((key.time * clip.duration).toFixed(2))}
              data-testid="pose-key" aria-label={`Key at ${timeText}`} aria-valuetext={timeText}
              title="Drag to change its time · Shift+←/→ to move · Home/End for start/end · Delete to remove"
              onPointerDown={(e) => { e.stopPropagation(); track.current!.setPointerCapture(e.pointerId); drag.current = { from: key.time, at: key.time }; seekPose(key.time); }}
              onClick={() => seekPose(key.time)}
              onKeyDown={(e) => onKeyKeyDown(e, key.time, keyId, idx)}
              onKeyUp={(e) => { if (arrowGestureRef.current?.key === e.key) arrowGestureRef.current = null; }}
              onBlur={() => { arrowGestureRef.current = null; }}
              className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 cursor-grab rounded-sm p-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b4a2ff]" style={{ left: `${key.time * 100}%` }}>
              <span className={`block size-2.5 rotate-45 rounded-[2px] ${Math.abs(key.time - time) < MIN_GAP ? 'bg-[#ffb638]' : 'bg-[var(--accent)]'}`} />
            </div>
          );
        })}
      </div>
      <button type="button" data-testid="pose-add-key" disabled={here >= 0} title="Set a key here (K)" className={icon + ' w-auto! px-2 flex! items-center gap-1.5'} onClick={() => setPose(savedPose(), 'key:add' + Date.now())}><Diamond className="size-3" /> Key</button>
      <button type="button" data-testid="pose-delete-key" disabled={here < 0 || clip.keys.length < 2} aria-label="Delete this key" title="Delete this key" className={icon} onClick={() => setClip({ ...clip, keys: clip.keys.filter((_, i) => i !== here) }, 'key:delete' + Date.now())}><Trash2 className="size-3.5" /></button>
      <button type="button" data-testid="pose-loop" aria-pressed={clip.loop} aria-label="Loop" title="Loop" className={icon} onClick={() => setClip({ ...clip, loop: !clip.loop }, 'loop')}><Repeat2 className="size-3.5" /></button>
      <label className="flex shrink-0 items-center gap-1">Length
        <input ref={durationInputRef} type="number" data-testid="pose-duration" min={0.1} max={30} step={0.1}
          value={durationDraft ?? clip.duration}
          onChange={(e) => updateDurationDraft(e.target.value)}
          onBlur={(e) => commitDuration(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || e.keyCode === 229) return;
            if (e.key === 'Enter') {
              e.preventDefault();
              commitDuration(e.currentTarget.value);
            } else if (e.key === 'Escape') {
              e.stopPropagation();
              updateDurationDraft(null);
            }
          }}
          className="w-14 rounded-md border border-[var(--line)] bg-[var(--paper)] px-1.5 py-1 text-[var(--ink)]" /> s
      </label>
      <button type="button" data-testid="pose-remove-animation" onClick={removeAnimation} className="shrink-0 text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer">Remove</button>
    </div>
  );
};
