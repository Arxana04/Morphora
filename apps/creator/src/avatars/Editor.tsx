import { useEffect, useMemo, useRef, useState } from 'react';
import { Color } from 'three';
import { ArrowDownToLine, ChevronDown, CirclePause, CirclePlay, Eye, KeyRound, Redo2, Undo2, X } from 'lucide-react';
import { writeVrma, type MotionKey } from '@character-studio/character-exporter';
import { readLoomPerformance, writeLoomPerformance, type Performance2D } from '@character-studio/puppet';
import { avatarPerformance, puppetPerformance } from './retarget';
import { armOffset, reachArm, thinkingPose } from './reach';
import { poses, poseAngles, relaxArms, opposite, turnJoint, curlHand } from './posing';
import { download } from '../runtime/capture';
import type { Session3D } from './projectStore';
import { FaceCapture } from './FaceCapture';
import { Stage, type Playback } from './Stage';
import { canModify, cleanEdits, loadMotion, motionSkeleton, safeName, saveColors, type Avatar, type AvatarEdits, type Triplet } from './vrm';

const pretty = (id: string) => id.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (s) => s.toUpperCase());
const hex = (rgb: Triplet) => '#' + new Color(...rgb).getHexString();
const emptyPlayback = (): Playback => ({ idle: false, playing: false, speed: 1, clip: null, seek: { position: 0 } });

function Slider({ label, amount, limit, change }: { label: string; amount: number; limit?: number; change: (n: number) => void }) {
  const min = limit ? -limit : 0, max = limit ?? 1, step = limit ? 0.1 : 0.01;
  return <label className="av-slider">
    <span>{label}</span>
    <input aria-label={label} type="range" min={min} max={max} step={step} value={amount} onChange={(e) => change(+e.target.value)} />
    <input aria-label={label + ' exact value'} type="number" min={min} max={max} step={step} value={amount}
      onChange={(e) => { if (Number.isFinite(e.target.valueAsNumber)) change(Math.max(min, Math.min(max, e.target.valueAsNumber))); }} />
  </label>;
}

interface Props {
  avatar: Avatar;
  initial?: Session3D;
  onError: (message: string) => void;
  onChange: (state: Session3D) => void;
  active: boolean;
  converting: boolean;
  convert: () => void;
}
export function Editor({ avatar, onError, initial, onChange, convert, converting, active }: Props) {
  const [edits, setEdits] = useState(initial?.edits ?? cleanEdits), [undo, previous] = useState<Session3D[]>([]), [redo, next] = useState<Session3D[]>([]);
  const [bone, selectBone] = useState<Avatar['bones'][number]>('head');
  const [playback, play] = useState(emptyPlayback), [time, seek] = useState(0), [wait, busy] = useState(false);
  const [keys, setKeys] = useState<MotionKey[]>(initial?.keys ?? []), [at, setAt] = useState(0);
  const [compare, setCompare] = useState(false), [saved, setSaved] = useState('');
  const file = useRef<HTMLInputElement>(null), mounted = useRef(true);
  const { meta, materials } = avatar;
  const expressions = avatar.expressions.filter((channel) => !avatar.vrm.lookAt || !/^look(Left|Right|Up|Down)$/.test(channel));
  const [mirror, setMirror] = useState(false);
  const skeleton = useMemo(() => motionSkeleton(avatar), [avatar]);
  const [hand, setHand] = useState<'left' | 'right'>('right'), [swivel, setSwivel] = useState(0), [miss, setMiss] = useState(0);
  const offset = armOffset(skeleton,edits.rotation,hand);
  const jointPanel = useRef<HTMLDetailsElement>(null);
  const live = useRef<import('@character-studio/puppet').Values | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [candidate, setCandidate] = useState<{ take: Performance2D; notes: string[] }>();
  const [motionNote, notify] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const gesture = useRef<'begin' | 'editing' | null>(null);
  const pose = edits.rotation[bone] ?? [0, 0, 0], { clip, playing } = playback;
  useEffect(() => { onChange({ edits, keys }); }, [edits, keys, onChange]);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const transaction = async (work: () => Promise<void>) => {
    onError(''); busy(true);
    try { await work(); } catch (e) { if (mounted.current) onError(e instanceof Error ? e.message : String(e)); }
    finally { if (mounted.current) busy(false); }
  };
  const commit = (session: Session3D) => {
    if (gesture.current !== 'editing') previous([...undo.slice(-99), { edits, keys }]);
    if (gesture.current) gesture.current = 'editing';
    next([]); setSaved(''); setEdits(session.edits); setKeys(session.keys);
  };
  const change = (patch: Partial<AvatarEdits>) => {
    commit({ edits: { ...edits, ...patch }, keys });
    if (patch.expression || patch.rotation || patch.gaze) play(emptyPlayback());
  };
  const timeline = (sequence: MotionKey[]) => {
    commit({ edits, keys: sequence });
    play(emptyPlayback()); notify('');
  };
  const history = (back: boolean) => {
    const state = (back ? undo : redo).at(-1);
    if (!state) return;
    const current = { edits, keys };
    previous(back ? undo.slice(0, -1) : [...undo, current]);
    next(back ? [...redo, current] : redo.slice(0, -1));
    setEdits(state.edits); setKeys(state.keys); setSaved(''); play(emptyPlayback()); setCompare(false); notify('');
  };
  const adjust = (i: number, n: number) => {
    const angles = [...pose] as Triplet;
    angles[i] = n;
    change({ rotation: turnJoint(edits.rotation, bone, angles, mirror, avatar.bones) });
  };
  const reach = (side: typeof hand, position: Triplet, pole = swivel) => {
    try {
      const result = reachArm(skeleton, edits.rotation, side, position, pole, mirror);
      setMiss(result.error); change({ rotation: result.rotation });
    } catch (e) { onError(String(e)); }
  };
  const preview = async (motion: File) => {
    const animation = await loadMotion(avatar, motion);
    if (mounted.current) { seek(0); play({ ...emptyPlayback(), playing: true, clip: animation }); }
  };
  const motion = () => new File([writeVrma(motionSkeleton(avatar), keys)], safeName(meta.name) + '.vrma', { type: 'model/gltf-binary' });
  const saveMotion = () => transaction(async () => {
    const result = motion();
    await loadMotion(avatar, result);
    if (mounted.current) download(result, result.name);
  });
  const setKey = () => {
    const key = { time: at, rotation: edits.rotation, expression: edits.expression, gaze: edits.gaze };
    timeline([...keys.filter((k) => k.time !== at), key].sort((a, b) => a.time - b.time));
    setAt(Math.min(120, +(at + 1).toFixed(2)));
  };
  const selectTake = (take: Performance2D, notes: string[]) => {
    const result = avatarPerformance(take, expressions, !!avatar.vrm.lookAt);
    timeline(result.keys); setCandidate(undefined); setAt(0);
    notify([result.compact ? 'Resampled to ' + result.keys.length + ' keys.' : '', 'Converted shared channels to linearly interpolated VRMA keys.', ...notes].join(' '));
  };
  const readTake = async (source: File) => {
    if (source.size > 8 * 1024 * 1024) throw Error('Choose a PuppetLoom input session up to 8 MB.');
    const { performance, notes } = readLoomPerformance(JSON.parse(await source.text()));
    if (keys.length) setCandidate({ take: performance, notes }); else selectTake(performance, notes);
  };
  const saveTake = () => transaction(async () => {
    const data = writeLoomPerformance(puppetPerformance(keys), meta.name);
    download(new Blob([JSON.stringify(data)], { type: 'application/json' }), safeName(meta.name) + '.input.json');
  });
  return <>
    <section className="av-stage">
      <Stage live={live} avatar={avatar} selected={bone} locked={compare || converting || !!clip || playback.idle}
        select={(name) => { selectBone(name); if (jointPanel.current) { jointPanel.current.open = true; jointPanel.current.scrollIntoView({ block: 'center' }); } }}
        reach={(side, target) => { setHand(side); reach(side, target); }}
        gesture={(active) => { gesture.current = active ? 'begin' : null; }}
        edits={compare ? cleanEdits() : edits} playback={compare ? emptyPlayback() : playback} onProgress={seek} onError={onError} />
    </section>
    <aside className="av-controls" aria-label="Avatar controls"
      onPointerDown={(e) => { if ((e.target as HTMLInputElement).type === 'range') gesture.current = 'begin'; }}
      onPointerUp={() => { gesture.current = null; }} onPointerCancel={() => { gesture.current = null; }}
      onBlur={() => { gesture.current = null; }}>
      <div className="av-credit">
        <span>VRM 1.0</span>
        <h2>{meta.name}</h2>
        <p>{meta.authors.join(' · ')}</p>
        <div className="av-stat">{avatar.bones.length} bones · {avatar.triangleCount.toLocaleString('en')} tris · {avatar.vrm.springBoneManager?.joints.size ?? 0} spring joints</div>
      </div>
      <div className="av-line">
        <button aria-label="Undo avatar edit" disabled={!undo.length} onClick={() => history(true)}><Undo2 size={14}/></button>
        <button aria-label="Redo avatar edit" disabled={!redo.length} onClick={() => history(false)}><Redo2 size={14}/></button>
        <button aria-pressed={compare} onClick={() => setCompare(!compare)}><Eye size={14}/>{compare ? 'Show edits' : 'Original'}</button>
        <button onClick={() => { change({ ...cleanEdits(), gaze: undefined }); setCompare(false); }}>Reset</button>
      </div>
      <fieldset disabled={compare || converting}>
        <details open>
          <summary>Motion <ChevronDown size={14}/></summary>
          <div className="av-line">
            <button aria-pressed={!clip && !playback.idle} onClick={() => play(emptyPlayback())}>Pose</button>
            <button aria-pressed={playback.idle} onClick={() => play({ ...emptyPlayback(), idle: true })}>Idle</button>
            <button disabled={wait} onClick={() => file.current?.click()}>Open VRMA</button>
            <input type="file" ref={file} data-testid="avatar-vrma" hidden accept=".vrma" onChange={(e) => {
              const f = e.target.files?.[0]; e.target.value = ''; if (f) void transaction(() => preview(f));
            }}/>
          </div>
          {clip && <>
            <p>{clip.name} · {time.toFixed(2)} / {clip.duration.toFixed(2)} s</p>
            <div className="av-line">
              <button aria-label={playing ? 'Pause' : 'Play'} onClick={() => play({ ...playback, playing: !playing })}>{playing ? <CirclePause size={15}/> : <CirclePlay size={15}/>}</button>
              <input aria-label="Motion position" type="range" min={0} max={clip.duration} value={time} step={0.01} onChange={(e) => { seek(+e.target.value); play({ ...playback, playing: false, seek: { position: +e.target.value } }); }} />
              <select aria-label="Playback speed" value={playback.speed} onChange={(e) => play({ ...playback, speed: +e.target.value })}>{[0.25, 0.5, 1, 1.5, 2].map((speed) => <option key={speed} value={speed}>{speed}×</option>)}</select>
            </div>
          </>}
        </details>
        <details onToggle={(e) => setCameraOpen(e.currentTarget.open)}>
          <summary>Face tracking<ChevronDown size={14}/></summary>
          <FaceCapture active={active && cameraOpen && !compare && !converting && !clip && !playback.idle} live={live}
            start={() => play(emptyPlayback())} take={(take) => {
              if (keys.length) setCandidate({ take, notes: [] }); else selectTake(take,[]);
            }}/>
          {(clip || playback.idle) && <p>Switch to Pose to enable camera tracking.</p>}
        </details>
        {candidate && <div className="av-line">
          <button onClick={() => setCandidate(undefined)}>Cancel</button>
          <button onClick={() => void transaction(async () => selectTake(candidate.take,candidate.notes))}>Replace keyframes</button>
        </div>}
        <details open>
          <summary>Expressions · {expressions.length}<ChevronDown size={14}/></summary>
          {expressions.length ? expressions.map((id) => <Slider key={id} label={pretty(id)} amount={edits.expression[id] ?? 0} change={(n) => change({ expression: { ...edits.expression, [id]: n } })} />)
            : <p>This avatar has no bound expression shapes.</p>}
        </details>
        {avatar.vrm.lookAt && <details>
          <summary>Gaze · °<ChevronDown size={14}/></summary>
          {['Look sideways','Look down'].map((label, i) => <Slider key={label} label={label} limit={i ? 35 : 45} amount={edits.gaze?.[i] ?? 0}
            change={(n) => { const gaze: [number, number] = [...(edits.gaze ?? [0,0])]; gaze[i] = n; change({ gaze }); }}/>)}
        </details>}
        <details open ref={jointPanel}>
          <summary>Joint angles · °<ChevronDown size={14}/></summary>
          <select aria-label="Joint" className="av-wide" value={bone} onChange={(e) => selectBone(e.target.value as typeof bone)}>
            {avatar.bones.filter((name) => !name.endsWith('Eye')).map((id) => <option key={id} value={id}>{pretty(id)}</option>)}
          </select>
          {['Pitch', 'Yaw', 'Roll'].map((label, i) => <Slider key={label} label={label} limit={180} amount={pose[i]!} change={(n) => adjust(i, n)} />)}
          <div className="av-line">
            <button onClick={() => change({ rotation: turnJoint(edits.rotation, bone, [0,0,0], mirror, avatar.bones) })}>Reset joint</button>
            {opposite(bone) && <button aria-pressed={mirror} onClick={() => setMirror(!mirror)}>Mirror sides</button>}
            <button onClick={() => change({ rotation: relaxArms(edits.rotation) })}>Relax arms</button>
          </div>
          <div className="av-line">
            {(Object.keys(poses) as (keyof typeof poses)[]).slice(1).map((id) => <button key={id} onClick={() => change({ rotation: id === 'Thinking' ? thinkingPose(skeleton, avatar.bones) : poseAngles(id) })}>{id}</button>)}
          </div>
          {(['left','right'] as const).map((side) => {
            const joint = (side + 'IndexProximal') as typeof bone;
            if (!avatar.bones.includes(joint)) return null;
            const amount = Math.min(1,Math.abs((edits.rotation[joint]?.[2] ?? 0) / 64));
            return <Slider key={side} label={pretty(side) + ' curl'} amount={+amount.toFixed(2)} change={(n) => {
              const rotation = curlHand(edits.rotation, side, n, avatar.bones);
              change({ rotation: mirror ? curlHand(rotation, side === 'left' ? 'right' : 'left', n, avatar.bones) : rotation });
            }}/>;
          })}
        </details>
        <details>
          <summary>Wrist target · cm<ChevronDown size={14}/></summary>
          <div className="av-line">
            {(['right','left'] as const).map((id) => <button key={id} aria-pressed={hand === id} onClick={() => { setHand(id); setMiss(0); }}>{pretty(id)} hand</button>)}
            <button aria-pressed={mirror} onClick={() => setMirror(!mirror)}>Mirror</button>
          </div>
          <p>Offsets from the shoulder in world space. Arm lengths stay fixed.</p>
          {['Across','Up','Forward'].map((name,i) => <Slider key={name} label={name} limit={Math.max(100, Math.ceil(Math.abs(offset[i]!) * 100))}
            amount={+(offset[i]! * 100).toFixed(1)} change={(value) => { const position: Triplet = [...offset]; position[i] = value / 100; reach(hand,position); }}/>)}
          <Slider label="Swivel °" limit={180} amount={swivel} change={(value) => { setSwivel(value); reach(hand,offset,value); }}/>
          {miss > 0.0005 && <p role="status">The arm stops {(miss * 1000).toFixed(1)} mm short of this target.</p>}
        </details>
        <details open>
          <summary>Keyframes · {keys.length}<ChevronDown size={14}/></summary>
          <p>Set poses in seconds. VRMA saves joint angles and expression weights.</p>
          <div className="av-line">
            <input aria-label="Key time" type="number" min={0} max={120} step={0.01} value={at}
              onChange={(e) => setAt(Math.max(0, Math.min(120, +(+e.target.value).toFixed(2))))}/>
            <button disabled={!!clip || playback.idle || (keys.length >= 512 && !keys.some((k) => k.time === at))} onClick={setKey}><KeyRound size={13}/>{keys.some((k) => k.time === at) ? 'Replace key' : 'Add key'}</button>
          </div>
          <div className="av-keys">{keys.map((k) => <span key={k.time}>
            <button onClick={() => { setAt(k.time); change({ rotation: k.rotation, expression: k.expression, gaze: k.gaze }); }}>{k.time.toFixed(2)} s</button>
            <button aria-label={'Remove key at ' + k.time} onClick={() => timeline(keys.filter((item) => item !== k))}><X size={12}/></button>
          </span>)}</div>
          <div className="av-line">
            <button disabled={wait || keys.length < 2} onClick={() => void transaction(() => preview(motion()))}>Preview keys</button>
            <button disabled={wait || keys.length < 2} onClick={() => void saveMotion()}><ArrowDownToLine size={14}/>Save VRMA</button>
          </div>
        </details>
        <details>
          <summary>PuppetLoom motion<ChevronDown size={14}/></summary>
          <p>Transfer head, arm, gaze and face controls via .input.json. Movement depends on the receiving rig.</p>
          <input type="file" data-testid="avatar-loom-take" ref={input} hidden accept=".json" onChange={(e) => {
            const source = e.target.files?.[0]; e.target.value = ''; if (source) void transaction(() => readTake(source));
          }}/>
          <div className="av-line">
            <button disabled={wait} onClick={() => input.current?.click()}>Open take</button>
            <button disabled={wait || keys.length < 2} onClick={() => void saveTake()}>Save for PuppetLoom</button>
          </div>
          {motionNote && <p>{motionNote}</p>}
        </details>
        <details open>
          <summary>Materials · {materials.size}<ChevronDown size={14}/></summary>
          {Array.from(materials, ([id, mat]) => {
            const color = hex(edits.palette[id] ?? mat.base);
            return <label className="av-swatch" key={id}><input type="color" disabled={!canModify(avatar)} aria-label={mat.name} value={color}
              onChange={(e) => { setSaved(''); change({ palette: { ...edits.palette, [id]: new Color(e.target.value).toArray() as Triplet } }); }} />
              <span>{mat.name}</span><code>{color}</code></label>;
          })}
          <p>Color multiplies the original texture. The VRM copy keeps the rest pose, rig, textures and credit.</p>
          {!canModify(avatar) ? <p>This model’s metadata prohibits saving modifications.</p> :
            <button className="av-action" disabled={wait || !Object.keys(edits.palette).length} onClick={() => void transaction(async () => {
              await saveColors(avatar, edits.palette); setSaved('Palette VRM checked and downloaded.');
            })}><ArrowDownToLine size={14}/> Save colored VRM</button>}
          {saved && <p role="status">{saved}</p>}
        </details>
        <details open>
          <summary>2D cutout<ChevronDown size={14}/></summary>
          {canModify(avatar) ? <>
            <p>Use this pose and palette to create a separate puppet. Facial motion uses available shapes. Painted eyes stay painted.</p>
            {keys.length >= 2 && <p>The 2D take will include the shared channels from {keys.length} keyframes. The head and torso start neutral.</p>}
            <button data-testid="avatar-puppet" disabled={converting || !!clip || playback.idle || wait} onClick={convert}>Make 2D cutout</button>
            {(clip || playback.idle) && <p>Switch to Pose before making a cutout.</p>}
          </> : <p>This model’s terms do not permit conversion.</p>}
        </details>
        <details>
          <summary>Model permissions<ChevronDown size={14}/></summary>
          <p>Avatar use · {pretty(meta.avatarPermission ?? 'onlyAuthor')}</p>
          <p>Commercial use · {pretty(meta.commercialUsage ?? 'personalNonProfit')}</p>
          <p>Redistribution · {meta.allowRedistribution ? 'Allowed' : 'Restricted'}</p>
          <p>Modification · {pretty(meta.modification ?? 'prohibited')}</p>
          <p>{meta.copyrightInformation} {meta.otherLicenseUrl || meta.licenseUrl}</p>
        </details>
      </fieldset>
    </aside>
  </>;
}
