import { useEffect, useRef, useState } from 'react';
import { durationOf, emptyPerformance, readLoomPerformance, writeLoomPerformance, type Performance2D } from '@character-studio/puppet';
import { CirclePause, CirclePlay, X } from 'lucide-react';
import { download } from '../runtime/capture';
import { FaceCapture } from '../avatars/FaceCapture';
import { puppetFace, posePuppet, currentValues, inspectPose, playTime, usePuppet } from './session';

const button = 'cursor-pointer rounded border border-white/10 bg-white/5 px-2 py-1.5 text-[11px] hover:bg-white/10 disabled:opacity-40 aria-pressed:bg-[#573f99]';
const field = 'min-w-0 rounded border border-white/10 bg-[#1c1628] px-2 py-1.5 text-[11px] text-white';
const playing = (offset: number, run: boolean) => usePuppet.setState({ playhead: { offset, rate:usePuppet.getState().playhead?.rate, started: run ? performance.now() : null }, microphone: false, gesture: null });

// Keep the running clock separate from the editor. A captured take can
// contain hundreds of editable poses and the stage has its own frame loop.
function TakeTransport() {
  const state = usePuppet(), { take, playhead } = state;
  const [time, seek] = useState(0);
  const length = durationOf(take), run = playhead?.started != null;
  useEffect(() => {
    if (!run) { seek(playhead?.offset ?? 0); return; }
    const timer = setInterval(() => seek(playTime(usePuppet.getState())), 60);
    return () => clearInterval(timer);
  }, [run, playhead]);
  return (
    <div className="flex flex-wrap items-center gap-1">
      <button aria-label={run ? 'Pause take' : 'Play take'} className={button} disabled={!length} onClick={() => playing(playTime(state), !run)}>{run ? <CirclePause size={15}/> : <CirclePlay size={15}/>}</button>
      <input aria-label="Take position" type="range" disabled={!length} className="min-w-12 flex-1 accent-[#a185ff]" min={0} max={length || 1} step={0.001} value={time} onChange={(e) => { seek(+e.target.value); playing(+e.target.value, false); }}/>
      <span className="tabular-nums">{time.toFixed(2)} / {length.toFixed(2)} s</span>
    </div>
  );
}

export function PerformancePanel({ active }: { active: boolean }) {
  const [cameraOpen, setCameraOpen] = useState(false);
  const state = usePuppet(), { take, playhead, puppet, takeNotes } = state;
  const [at, setAt] = useState(0);
  const [pending, confirm] = useState<(() => void) | null>(null);
  const [past, setPast] = useState<Performance2D[]>([]), [future, setFuture] = useState<Performance2D[]>([]);
  const file = useRef<HTMLInputElement>(null);
  const length = durationOf(take), run = playhead?.started != null;
  useEffect(() => () => {
    const s = usePuppet.getState();
    if (s.playhead?.started != null) playing(playTime(s), false);
  }, []);
  if (!puppet) return null;
  const replace = (next: Performance2D, notes = takeNotes) => {
    setPast([...past.slice(-31), take]); setFuture([]);
    usePuppet.setState({ take: next, takeNotes: notes, playhead: null, error: '' });
  };
  const setKey = () => {
    const values = currentValues();
    replace({ ...take, keys: [...take.keys.filter((key) => key.time !== at), { time: at, values }].sort((a,b) => a.time - b.time) });
    setAt(Math.min(120, +(at + 1).toFixed(2)));
  };
  const fail = (e: unknown) => usePuppet.setState({ error: e instanceof Error ? e.message : String(e) });
  const read = async (source: File) => {
    try {
      if (source.size > 8 * 1024 * 1024) throw Error('Choose an input session up to 8 MB.');
      const { performance, notes } = readLoomPerformance(JSON.parse(await source.text()));
      if (usePuppet.getState().puppet !== puppet) return;
      guard(() => { replace(performance, notes); setAt(0); playing(0, false); });
    } catch (e) { fail(e); }
  };
  const save = () => {
    try {
      const output = writeLoomPerformance(take, puppet.header.name);
      download(new Blob([JSON.stringify(output)], { type: 'application/json' }), 'morphora.input.json');
    } catch (e) { fail(e); }
  };
  const guard = (work: () => void) => { if (take.keys.length) confirm(() => work); else work(); };
  const editable = take.keys.length <= 512;
  return <div data-testid="puppet-timeline" className="space-y-2 text-[11px] text-[#ded9ef]">
    <TakeTransport/>
    <div className="flex flex-wrap gap-1">
      <button className={button} aria-pressed={!playhead} onClick={() => usePuppet.setState({ playhead: null })}>Edit pose</button>
      <button className={button} disabled={!playhead} onClick={() => { setAt(+playTime(state).toFixed(3)); inspectPose(currentValues()); }}>Use this frame</button>
      <select aria-label="Take interpolation" className={field} value={take.mode} onChange={(e) => replace({ ...take, mode: e.target.value as Performance2D['mode'] })}>
        <option value="linear">Linear</option><option value="hold">Hold</option>
      </select>
    </div>
    {editable && <>
      <div className="flex items-center gap-1">
        <input aria-label="Puppet key time" className={field + ' w-20'} type="number" value={at} min={0} max={120} step={0.01} onChange={(e) => setAt(Math.min(120, Math.max(0, +Number(e.target.value).toFixed(3))))}/>
        <span>s</span>
        <button className={button} disabled={!!playhead || (take.keys.length >= 512 && !take.keys.some((k) => k.time === at))} onClick={setKey}>{take.keys.some((k) => k.time === at) ? 'Replace pose' : 'Add pose'}</button>
      </div>
      <details open={take.keys.length <= 16}>
        <summary className="cursor-pointer py-1">{take.keys.length} timed {take.keys.length === 1 ? 'pose' : 'poses'}</summary>
      <div className="flex max-h-36 flex-wrap gap-1 overflow-auto">{take.keys.map((k) => <span key={k.time} className="inline-flex">
        <button className={button} onClick={() => { setAt(k.time); inspectPose(k.values); }}>{k.time.toFixed(3)} s</button>
        <button className={button} aria-label={'Remove pose at ' + k.time} onClick={() => replace({ ...take, keys: take.keys.filter((key) => k !== key) })}><X size={11}/></button>
      </span>)}</div>
      </details>
    </>}
    <div className="flex flex-wrap gap-1">
      <button className={button} disabled={!past.length} onClick={() => { setPast(past.slice(0,-1)); setFuture([...future,take]); usePuppet.setState({ take: past.at(-1)!, playhead: null }); }}>Undo take</button>
      <button className={button} disabled={!future.length} onClick={() => { setFuture(future.slice(0,-1)); setPast([...past,take]); usePuppet.setState({ take: future.at(-1)!, playhead: null }); }}>Redo take</button>
      <button className={button} disabled={!take.keys.length} onClick={() => guard(() => { replace(emptyPerformance(), []); setAt(0); })}>Clear</button>
    </div>
    <input type="file" hidden ref={file} data-testid="loom-take" accept=".json" onChange={(e) => {
      const input = e.target.files?.[0]; e.target.value = ''; if (input) void read(input);
    }}/>
    <div className="flex flex-wrap gap-1">
      <button className={button} onClick={() => file.current?.click()}>Open input session</button>
      <button className={button} disabled={!length || take.keys.length < 2} onClick={save}>Save for PuppetLoom</button>
    </div>
    <details onToggle={(e) => setCameraOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer py-1">Face tracking</summary>
      <FaceCapture active={cameraOpen && active && !run} live={puppetFace}
        start={() => posePuppet({ microphone: false, drive: 'sliders', gesture: null })}
        take={(take) => guard(() => { replace(take, []); setAt(0); playing(0, false); })}/>
    </details>
    {pending && <div role="alert" className="space-x-1 rounded bg-[#3e3152] p-2"><p>Replace the current take?</p>
      <button className={button} onClick={() => confirm(null)}>Cancel</button><button className={button} onClick={() => { confirm(null); pending(); }}>Replace take</button></div>}
    <p className="text-[#b5adc9]">{editable ? 'Add timed poses from the movement and expression controls.' : take.keys.length + ' recorded samples. Scrub to copy a frame.'} PuppetLoom .input.json uses shared motion channels. Timing and motion may vary by rig.</p>
    {takeNotes.map((note) => <p key={note} className="text-[#ffd59a]">{note}</p>)}
  </div>;
}
