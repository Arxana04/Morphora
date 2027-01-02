import React, { useEffect, useState } from 'react';
import { BookmarkPlus, CheckCircle2, CircleAlert, Copy, FlipHorizontal2, Hand, Move3d, PersonStanding, Rotate3d, RotateCcw, ScanFace, ShieldCheck, Square, X } from 'lucide-react';
import {
  anatomyJoints, bodyPoseIds, bodyPoses, copySide, expressionIds, expressions, faceChannels, FINGERS, handJoints, handPoseIds, handPoses, isRestPose, jointGroups, jointIds, mirrorPose, restPose,
  type FaceChannel, type JointGroup, type Motion,
  isRiggedBody,
} from '@character-studio/shared-types';
import { getViewport } from '../agent/viewportHandle';
import { deletePose, libraryPose, patchPose, posedCharacter, runMovementCheck, savePoseAs, setPose, currentPose, wearExpression, stopCheck, usePoseLibrary, usePosing } from '../runtime/posing';
import { useCreatorStore } from '../store/useCreatorStore';
import { PanelHeader } from './tools/ui';
import { ConfirmDelete } from './ConfirmDelete';
import { useTabList } from './tabControls';

const chip = 'min-w-0 truncate rounded-md border border-[var(--line)] bg-[var(--panel)] px-1.5 py-1.5 text-[11px] text-[var(--ink)] hover:border-[var(--accent)] aria-pressed:border-[var(--accent)] aria-pressed:bg-[#7C5CFF]/20 cursor-pointer';
const tool = 'flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] text-[var(--muted)] hover:text-[var(--ink)] aria-pressed:bg-[#7C5CFF]/25 aria-pressed:text-[var(--ink)] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed';
const heading = 'text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]';
/** The rings in the viewport have the same colors. */
const AXIS: Record<Motion, string> = { flex: '#ff5a5a', side: '#4cd07d', twist: '#4d8dff' };

const Slider: React.FC<{ testId: string; label: string; value: number; min: number; max: number; step: number; show: string; dot?: string; rest?: number; onChange: (v: number) => void; onReset: () => void }> = ({ testId, label, value, min, max, step, show, dot, rest = 0, onChange, onReset }) => (
  <label className="block text-[11px]">
    <span className="flex items-center gap-1.5 text-[var(--ink)]">
      {dot && <span aria-hidden className="size-2 rounded-full" style={{ background: dot }} />}
      {label}
      <span className="ml-auto tabular-nums text-[var(--muted)]">{show}</span>
      <button type="button" aria-label={`Reset ${label.toLowerCase()}`} disabled={Math.abs(value - rest) < step / 2} onClick={(e) => { e.preventDefault(); onReset(); }}
        className="text-[var(--muted)] hover:text-[var(--ink)] disabled:opacity-0 cursor-pointer"><RotateCcw className="size-3" /></button>
    </span>
    <input type="range" data-testid={testId} min={min} max={max} step={step} value={value} onChange={(e) => onChange(e.target.valueAsNumber)} className="studio-slider my-2 block w-full" />
  </label>
);

const jointLabel = (id: string) => (id.startsWith('left') ? 'Left · ' : id.startsWith('right') ? 'Right · ' : '') + anatomyJoints[id]!.label;

const JointSliders: React.FC<{ id: string }> = ({ id }) => {
  const pose = currentPose(), rig = posedCharacter()?.rig;
  if (!rig?.joints.has(id)) return null;
  const now = rig.angles(id, pose), base = rig.angles(id);
  return (
    <section aria-label={jointLabel(id)} data-testid="pose-joint" className="space-y-1 rounded-lg border border-[var(--line)] bg-[var(--panel)] p-2.5">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold text-[var(--ink)]">{jointLabel(id)}</h3>
        <button type="button" aria-label="Deselect joint" onClick={() => usePosing.setState({ joint: null })} className="text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"><X className="size-3.5" /></button>
      </div>
      {(Object.entries(anatomyJoints[id]!.motions) as [Motion, { label: string; range: readonly [number, number] }][]).map(([motion, { label, range }]) => (
        <Slider key={motion} testId={`pose-${id}-${motion}`} label={label} dot={AXIS[motion]} min={range[0]} max={range[1]} step={1} value={Math.round(now[motion])} rest={Math.round(base[motion])}
          show={`${Math.round(now[motion])}°`} onChange={(v) => patchPose({ joints: { [id]: { ...now, ...pick(id, now), [motion]: v } } }, id + motion)}
          onReset={() => patchPose({ joints: { [id]: { ...pick(id, now), [motion]: base[motion] } } }, id + motion + 'reset')} />
      ))}
    </section>
  );
};
/** Only the directions this joint has. */
const pick = (id: string, angles: Record<Motion, number>) => Object.fromEntries((Object.keys(anatomyJoints[id]!.motions) as Motion[]).map((m) => [m, angles[m]]));

const JointList: React.FC<{ groups: JointGroup[] }> = ({ groups }) => {
  const selected = usePosing((s) => s.joint), moved = currentPose().joints;
  return (
    <section className="space-y-1.5">
      <h3 className={heading}>Joints</h3>
      {groups.map((group) => (
        <details key={group} open={selected ? anatomyJoints[selected]?.group === group : undefined} className="rounded-md border border-[var(--line)] bg-[var(--panel)]">
          <summary className="cursor-pointer px-2.5 py-1.5 text-[11px] text-[var(--ink)]">{jointGroups[group]}</summary>
          <div className="grid grid-cols-2 gap-1 px-2 pb-2">
            {jointIds.filter((id) => anatomyJoints[id]!.group === group).map((id) => (
              <button key={id} type="button" data-testid={'joint-' + id} aria-pressed={selected === id} className={chip + ' text-left'} onClick={() => usePosing.setState({ joint: id })}>
                {anatomyJoints[id]!.label}{moved[id] && <span aria-label="moved" className="text-[var(--accent)]"> •</span>}
              </button>
            ))}
          </div>
        </details>
      ))}
    </section>
  );
};

export function BodyTab() {
  const { poses } = usePoseLibrary();
  const [name, setName] = useState('');
  const [deleting, setDeleting] = useState<string | null>(null);
  const apply = (id: (typeof bodyPoseIds)[number]) => setPose(libraryPose(id), 'body:' + id);
  return (
    <>
      <section className="space-y-1.5">
        <h3 className={heading}>Pose library</h3>
        <div className="grid grid-cols-3 gap-1">
          {bodyPoseIds.map((id) => <button key={id} type="button" data-testid={'pose-body-' + id} title={bodyPoses[id].label} className={chip} onClick={() => apply(id)}>{bodyPoses[id].label}</button>)}
          {poses.map((p) => (
            <ConfirmDelete key={p.id} name={p.name} label={`Delete ${p.name}`} open={deleting === p.id}
              onOpen={() => setDeleting(p.id)} onClose={() => setDeleting(null)} onDelete={() => deletePose(p.id)}
              className="relative min-w-0" openClassName="col-span-3 flex flex-wrap items-center gap-2 rounded-md border border-[var(--line)] p-2 text-[11px] text-[var(--ink)]"
              triggerClassName="absolute right-1 top-1/2 -translate-y-1/2 text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer" trigger={<X className="size-3" />}>
              <button type="button" title={p.name} className={chip + ' w-full pr-5'} onClick={() => setPose(structuredClone(p.pose), 'mine:' + p.id)}>{p.name}</button>
            </ConfirmDelete>
          ))}
        </div>
        <form className="flex gap-1" onSubmit={(e) => { e.preventDefault(); savePoseAs(name); setName(''); }}>
          <input aria-label="Name for this pose" data-testid="pose-name" value={name} maxLength={40} placeholder="Name this pose" onChange={(e) => setName(e.target.value)}
            className="min-w-0 flex-1 rounded-md border border-[var(--line)] bg-[var(--paper)] px-2 py-1 text-[11px] text-[var(--ink)]" />
          <button type="submit" data-testid="pose-save" className={chip + ' flex items-center gap-1'}><BookmarkPlus className="size-3" /> Keep</button>
        </form>
      </section>
      <JointList groups={['torso', 'head', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg']} />
    </>
  );
}

function HandsTab() {
  const [side, setSide] = useState<'left' | 'right' | 'both'>('both');
  const rig = posedCharacter()?.rig, pose = currentPose(), sides = side === 'both' ? (['left', 'right'] as const) : [side], lead = sides[0]!;
  const angle = (id: string, motion: Motion) => rig?.angles(id, pose)[motion] ?? 0;
  const curl = (finger: string) => Math.round(([0, 1, 2].reduce((sum, n) => sum + Math.max(0, angle(`${lead}${finger}${n}`, 'flex')) / anatomyJoints[`${lead}${finger}${n}`]!.motions.flex!.range[1], 0) / 3) * 100);
  const setCurl = (finger: string, percent: number) => patchPose({
    joints: Object.fromEntries(sides.flatMap((s) => [0, 1, 2].map((n) => {
      const id = `${s}${finger}${n}`;
      return [id, { flex: (percent / 100) * anatomyJoints[id]!.motions.flex!.range[1] }];
    }))),
  }, 'curl:' + side + finger);
  return (
    <>
      <div role="group" aria-label="Which hand" className="flex rounded-lg border border-[var(--line)] bg-[var(--paper)] p-0.5">
        {(['left', 'both', 'right'] as const).map((s) => <button key={s} type="button" aria-pressed={side === s} data-testid={'hand-side-' + s} className={tool + ' capitalize'} onClick={() => setSide(s)}>{s}</button>)}
      </div>
      <section className="space-y-1.5">
        <h3 className={heading}>Hand shapes</h3>
        <div className="grid grid-cols-4 gap-1">
          {handPoseIds.map((id) => <button key={id} type="button" data-testid={'hand-' + id} className={chip} title={handPoses[id].label} onClick={() => patchPose({ joints: Object.assign({}, ...sides.map((s) => handJoints(s, id))) }, 'hand:' + id + side)}>{handPoses[id].label}</button>)}
        </div>
      </section>
      <section>
        <h3 className={heading + ' mb-2'}>Curl</h3>
        {FINGERS.map((finger) => (
          <Slider key={finger} testId={'curl-' + finger} label={finger} min={0} max={100} step={1} value={curl(finger)} show={curl(finger) + '%'} onChange={(v) => setCurl(finger, v)}
            onReset={() => patchPose({ joints: Object.fromEntries(sides.flatMap((s) => [0, 1, 2].map((n) => [`${s}${finger}${n}`, null]))) }, 'uncurl:' + finger)} />
        ))}
      </section>
      <JointList groups={['leftHand', 'rightHand']} />
    </>
  );
}

function FaceTab() {
  const face = currentPose().face, instance = posedCharacter()?.face;
  const [automatic, setAutomatic] = useState(instance?.automatic ?? true);
  const [speed, setSpeed] = useState(0.2 / (instance?.duration || 0.2));
  const set = (patch: Record<string, number | null>, key: string) => patchPose({ face: patch }, 'face:' + key);
  const groups = [...new Set(Object.values(faceChannels).map((c) => c.group))];
  const [selection,select]=useState<(typeof expressionIds)[number]>('neutral');
  const match=expressionIds.map(id=>{
    const keys=Object.entries(expressions[id].face) as [FaceChannel,number][];
    const amount=keys.length?(face[keys[0]![0]]??0)/keys[0]![1]:1;
    return {id,amount,active:amount>0&&amount<=1.000001&&keys.length===Object.keys(face).length&&keys.every(([k,v])=>Math.abs((face[k]??0)-amount*v)<1e-6)};
  }).find(m=>m.active);
  const worn=match?.id==='neutral'&&selection!=='neutral'?selection:match?.id;
  const intensity=match?.id==='neutral'&&selection!=='neutral'?0:match?.amount??1;
  function wear(id:(typeof expressionIds)[number]){
    select(id);
    wearExpression(id);
  }
  return (
    <>
      <section className="space-y-1.5">
        <h3 className={heading}>Expressions</h3>
        {worn&&worn!=='neutral'&&<Slider testId="expression-intensity" label="Intensity" min={0} max={1} step={.01} value={intensity} rest={1} show={Math.round(100*intensity)+'%'} onChange={v=>{select(worn);wearExpression(worn,v,false)}} onReset={()=>wear(worn)}/>}
        <div className="grid grid-cols-3 gap-1">
          {expressionIds.map((id) => <button key={id} type="button" data-testid={'expression-' + id} aria-pressed={worn === id} className={chip} title={expressions[id].label} onClick={() => wear(id)}>{expressions[id].label}</button>)}
        </div>
      </section>
      <section aria-label="Blinking" className="space-y-2 rounded-md border border-[var(--line)] bg-[var(--panel)] px-2.5 py-2 text-[11px] text-[var(--ink)]">
        <label className="flex items-center gap-2"><input type="checkbox" data-testid="auto-blink" checked={automatic} onChange={(e) => { if (instance) setAutomatic((instance.automatic = e.target.checked)); }} /> Automatic blinking</label>
        <div className="grid grid-cols-3 gap-1">
          {([['both', 'Blink now'], ['left', 'Left eye'], ['right', 'Right eye']] as const).map(([side, label]) => <button key={side} type="button" className={chip} onClick={() => instance?.blink(side)}>{label}</button>)}
        </div>
        <Slider testId="blink-speed" label="Blink speed" min={0.25} max={2} step={0.05} value={speed} rest={1} show={speed.toFixed(2) + '×'} onChange={(v) => { setSpeed(v); if (instance) instance.duration = 0.2 / v; }} onReset={() => { setSpeed(1); if (instance) instance.duration = 0.2; }} />
      </section>
      {groups.map((group) => (
        <section key={group}>
          <h3 className={heading + ' mb-2'}>{group}</h3>
          {(Object.keys(faceChannels) as FaceChannel[]).filter((k) => faceChannels[k].group === group).map((key) => {
            const { label, range } = faceChannels[key], value = face[key] ?? 0;
            return <Slider key={key} testId={'face-pose-' + key} label={label} min={range[0]} max={range[1]} step={0.01} value={value} show={String(Math.round(value * 100))} onChange={(v) => set({ [key]: v }, key)} onReset={() => set({ [key]: null }, key + 'reset')} />;
          })}
        </section>
      ))}
    </>
  );
}

function MovementCheckCard() {
  const check = usePosing((s) => s.check), setError = useCreatorStore((s) => s.setErrorMessage);
  const bad = check?.findings.filter((f) => !f.ok) ?? [], good = (check?.findings.length ?? 0) - bad.length;
  const start = () => {
    const view = getViewport();
    if (view) void runMovementCheck(view).catch((e) => setError(e instanceof Error ? e.message : String(e)));
  };
  return (
    <section data-testid="anatomy-check" data-running={!!check?.running} className="space-y-2 rounded-lg border border-[var(--line)] bg-[var(--panel)] p-2.5">
      <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink)]"><ShieldCheck className="size-3.5 text-[var(--accent)]" /> Movement check</h3>
      {!check && <p className="text-[10.5px] leading-relaxed text-[var(--muted)]">Moves every joint, finger and face control to both ends of its range and measures that the skin follows.</p>}
      {check?.running && (
        <div className="space-y-1.5 text-[11px] text-[var(--muted)]" role="status">
          <div className="h-1.5 overflow-hidden rounded-full bg-[var(--line)]"><div className="h-full bg-[#7C5CFF]" style={{ width: `${(100 * check.done) / check.total}%` }} /></div>
          {check.now} · {check.done} / {check.total}
        </div>
      )}
      {check && !check.running && (
        <div data-testid="anatomy-result" className="space-y-1 text-[11px] text-[var(--ink)]">
          <p className="flex items-center gap-1.5">{bad.length ? <CircleAlert className="size-3.5 text-amber-500" /> : <CheckCircle2 className="size-3.5 text-emerald-500" />} {good} of {check.total} movements work</p>
          {bad.length > 0 && <ul className="space-y-0.5 text-[10.5px] text-[var(--muted)]">{bad.map((f) => <li key={f.id}><b className="font-medium text-[var(--ink)]">{f.label}</b>: {f.detail}</li>)}</ul>}
          <details><summary className="cursor-pointer text-[var(--accent)]">All measurements</summary>
            <ul className="mt-1 max-h-48 space-y-0.5 overflow-y-auto text-[10.5px] text-[var(--muted)]">{check.findings.filter((f) => f.ok).map((f) => <li key={f.id}>{f.label}: {f.detail}</li>)}</ul>
          </details>
        </div>
      )}
      <button type="button" data-testid="anatomy-check-run" onClick={check?.running ? stopCheck : start} className={chip + ' flex w-full items-center justify-center gap-1.5'}>
        {check?.running ? <><Square className="size-3" /> Stop</> : check ? 'Check again' : 'Test every movement'}
      </button>
    </section>
  );
}

export const PosePanel: React.FC = () => {
  const { tab, joint, tool: mode, symmetry } = usePosing();
  const selectPoseTab = (id: 'body' | 'hands' | 'face') => {
    usePosing.setState({ tab: id });
    if (id === 'face') useCreatorStore.getState().triggerCameraPreset('face');
    else if (tab === 'face') useCreatorStore.getState().triggerCameraPreset('fullBody');
  };
  const poseTabs = useTabList(['body', 'hands', 'face'] as const, tab, selectPoseTab);
  const config = useCreatorStore((s) => s.config), ready = useCreatorStore((s) => !!s.capabilities && !s.isLoadingCharacter);
  usePosing((s) => s.time);
  useEffect(() => {
    usePosing.setState({ open: true });
    return () => usePosing.setState({ open: false, joint: null });
  }, []);
  const pose = currentPose();
  if (['body_male_alex','body_female_anya'].includes(config.body.assetId)) return <div className="space-y-4 p-3"><FaceTab/></div>;
  if (!isRiggedBody(config.body.assetId)) return <p className="p-4 text-xs text-[var(--muted)]">Posing needs the Alex V2 or Anya V2 body. Pick one under Base body.</p>;
  if (!ready) return <p className="p-4 text-xs text-[var(--muted)]">Loading the character…</p>;
  return (
    <div data-testid="pose-panel" className="pb-4">
      <PanelHeader icon={<PersonStanding className="w-3.5 h-3.5" />} title="Pose & rig" subtitle="Click a joint on the character, or start from the library. AnatomyGuard keeps every joint inside its human range." />
      <div className="space-y-3 p-3">
        <div role="group" aria-label="Pose tool" className="flex rounded-lg border border-[var(--line)] bg-[var(--paper)] p-0.5">
          <button type="button" data-testid="pose-tool-rotate" aria-pressed={mode === 'rotate'} title="Turn a joint with rings (R)" className={tool} onClick={() => usePosing.setState({ tool: 'rotate' })}><Rotate3d className="size-3.5" /> Rotate</button>
          <button type="button" data-testid="pose-tool-move" aria-pressed={mode === 'move'} title="Drag hands, feet, hips or any joint (G)" className={tool} onClick={() => usePosing.setState({ tool: 'move' })}><Move3d className="size-3.5" /> Drag</button>
        </div>
        <div className="grid grid-cols-4 gap-1">
          <button type="button" data-testid="pose-symmetry" aria-pressed={symmetry} title="Every edit moves both sides" className={chip} onClick={() => usePosing.setState({ symmetry: !symmetry })}>Both sides</button>
          <button type="button" data-testid="pose-mirror" title="Swap left and right" className={chip + ' flex items-center justify-center gap-1'} onClick={() => setPose(mirrorPose(pose), 'mirror' + Date.now())}><FlipHorizontal2 className="size-3" /> Flip</button>
          <button type="button" data-testid="pose-copy" title="Copy the left side to the right" className={chip + ' flex items-center justify-center gap-1'} onClick={() => setPose(copySide(pose, 'left'), 'copy')}><Copy className="size-3" /> L → R</button>
          <button type="button" data-testid="pose-reset" disabled={isRestPose(pose)} title="Back to the resting pose" className={chip + ' disabled:opacity-40'} onClick={() => setPose(restPose(), 'reset')}>Reset</button>
        </div>
        {joint && <JointSliders id={joint} />}
        <div role="tablist" aria-label="What to pose" className="flex rounded-lg border border-[var(--line)] bg-[var(--paper)] p-0.5">
          {([['body', 'Body', PersonStanding], ['hands', 'Hands', Hand], ['face', 'Face', ScanFace]] as const).map(([id, label, Icon]) => (
            <button key={id} type="button" {...poseTabs.tabProps(id)} data-testid={'pose-tab-' + id} className={tool + ' aria-selected:bg-[#7C5CFF]/25 aria-selected:text-[var(--ink)]'}
              onClick={() => selectPoseTab(id)}><Icon className="size-3.5" /> {label}</button>
          ))}
        </div>
        <div {...poseTabs.panelProps(tab)} className="space-y-3">
          {tab === 'body' ? <BodyTab /> : tab === 'hands' ? <HandsTab /> : <FaceTab />}
        </div>
        <MovementCheckCard />
      </div>
    </div>
  );
};
