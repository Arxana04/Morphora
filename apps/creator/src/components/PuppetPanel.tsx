import React from 'react';
import { ExportModel } from '../puppet/live/ExportModel';
import { LayerImport } from '../puppet/LayerImport';
import { LayerEditor } from '../puppet/LayerEditor';
import { PerformancePanel } from '../puppet/PerformancePanel';
import { cancelLayerImport, inspectPose, isPuppetModified, posePuppet } from '../puppet/session';
import { Layers, Eye, EyeOff } from 'lucide-react';
import { armPoses, expressions, gestures, parameters, safetyPoses, parameterIds, vowels, type ExpressionId, type ParameterId, type Values } from '@character-studio/puppet';
import { isAdultTemplate } from '@character-studio/shared-types';
import { characterKey, closePuppet, editPuppet, gesturesOf, hasArms, makePuppet, makePuppetFromPictures, openPuppet, usePuppet, type PuppetDrive, type PuppetFrame } from '../puppet/session';
import { saveLoomKit, savePuppetFile, savePuppetViewer, savePuppetPicture, savePoseSheet, savePuppetPsd, savePuppetSequence, savePuppetSprites, savePuppetVideo } from '../puppet/exports';
import { download } from '../runtime/capture';
import { useCreatorStore } from '../store/useCreatorStore';
import { Card, PanelHeader } from './tools/ui';

const button = 'cursor-pointer rounded border border-[#2A2638] bg-[#1A1724] px-2 py-1.5 text-[11px] text-[#F5F3FB] hover:border-[#7C5CFF]/50 aria-pressed:border-[#7C5CFF] aria-pressed:bg-[#7C5CFF]/22 disabled:cursor-not-allowed disabled:opacity-50';
const main = 'w-full cursor-pointer rounded bg-[#7C5CFF] px-3 py-2 text-xs font-semibold text-white hover:bg-[#8D70FF] disabled:cursor-not-allowed disabled:opacity-50';
/** A vowel sets the whole mouth. */
const shut: Values = { 'mouth.open': 0, 'mouth.o': 0, 'mouth.smile': 0 };
const groups: [string, string][] = [['head', 'Head'], ['gaze', 'Eyes'], ['eye', 'Eyelids'], ['brow', 'Brows'], ['mouth', 'Mouth'], ['body', 'Body'], ['arm', 'Arms'], ['elbow', 'Elbows'], ['reach','Forearm depth'], ['wrist','Wrists'], ['palm','Palms'], ['spread','Fingers'], ['curl','Finger curl'], ['fingers','Individual fingers']];
const drives: [PuppetDrive, string][] = [['pointer', 'Follow pointer'], ['idle', 'Idle'], ['sliders', 'Sliders only']];
const frames: [PuppetFrame, string][] = [['face', 'Face'], ['bust', 'Upper body'], ['body', 'Whole body'],['hands','Hand view']];

const angleLimit = (id: ParameterId, limits: { yaw: number; pitch: number }) => id === 'head.yaw' ? limits.yaw : id === 'head.pitch' ? limits.pitch : Infinity;

const Slider: React.FC<{ label: string; value: number; min: number; max: number; unit?: string; testId: string; onChange: (v: number) => void }> = ({ label, value, min, max, unit = '', testId, onChange }) => (
  <label className="block text-[11px] text-[#BDB9CC]">
    <span className="flex justify-between"><span>{label}</span><span className="tabular-nums text-[#A19CB5]">{max - min > 5 ? Math.round(value) : value.toFixed(2)}{unit}</span></span>
    <input type="range" data-testid={testId} min={min} max={max} disabled={min === max} step={(max - min) / 200 || 1} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[#7C5CFF]" />
  </label>
);

/** Makes a 2D puppet from the character on stage, moves it and saves it. */
export const PuppetPanel: React.FC<{ standalone?: boolean; active?: boolean }> = ({ standalone, active = true }) => {
  const s = usePuppet(), { puppet } = s, config = useCreatorStore((c) => c.config), pictures = useCreatorStore((c) => c.pictures), create = useCreatorStore((c) => c.setSelectedCategory), file = React.useRef<HTMLInputElement>(null), [saving, setSaving] = React.useState(''), [share, setShare] = React.useState(0);
  const [pending, confirm] = React.useState<(() => void) | null>(null);
  const guard = (action: () => void) => { if (isPuppetModified()) confirm(() => action); else action(); };
  const fits = isAdultTemplate(config.body.assetId), stale = !!puppet && !!s.source && s.source !== characterKey();
  React.useEffect(() => () => { cancelLayerImport(); usePuppet.setState({ microphone: false }); }, []);
  const set = (id: ParameterId, v: number) => posePuppet({ values: { ...s.values, [id]: v } });
  const save = async (name: string, work: () => unknown) => { setSaving(name); setShare(0); try { await work(); usePuppet.setState({ error: '' }); } catch (e) { usePuppet.setState({ error: e instanceof Error ? e.message : String(e) }); } finally { setSaving(''); } };
  const exports: [string, string, () => unknown][] = puppet ? [
    ['file', 'Puppet file', () => savePuppetFile(puppet)], ['png', 'Picture (PNG)', () => savePuppetPicture(puppet, s.frame)], ['psd', 'Layers (PSD)', () => savePuppetPsd(puppet)], ['sheet', 'Pose checks (PNG)', () => savePoseSheet(puppet, s.frame)],
    ['loom', 'PuppetLoom kit (ZIP)', () => saveLoomKit(puppet, setShare)],
    ['html', 'Offline viewer (HTML)', () => savePuppetViewer(puppet)], ['video', 'Video (WebM)', () => savePuppetVideo(puppet, s.frame, setShare)], ['sequence', 'PNG sequence', () => savePuppetSequence(puppet, s.frame, setShare)], ['sprites', 'Sprite sheet', () => savePuppetSprites(puppet, s.frame, setShare)],
  ] : [];
  return (
    <div data-testid="puppet-panel" className="space-y-3 p-3">
      <PanelHeader icon={<Layers className="h-4 w-4" />} title="2D puppet" subtitle="Layered 2D art of this character that turns, blinks and talks." />
      <div className="space-y-2">
        {!standalone && <>
        <button type="button" data-testid="puppet-make" className={main} disabled={!!s.busy || !fits} onClick={() => guard(() => void makePuppet())}>{s.busy ? `${s.busy}…` : puppet ? 'Make it again' : 'Make a puppet of this character'}</button>
        <button type="button" data-testid="puppet-from-picture" className={main} disabled={!!s.busy} onClick={() => (pictures.length ? guard(() => void makePuppetFromPictures(pictures)) : create('imageTo3d'))}>{pictures.length ? 'Make a puppet from my pictures' : 'Add a picture to make a puppet from'}</button>
        {!fits && <p data-testid="puppet-needs-v3" className="text-[11px] leading-relaxed text-[#A19CB5]">Puppets of a studio character need modeled eyelids and lips, and the bodies in the studio have painted eyes. Use a picture instead.</p>}
        </>}
        {puppet && standalone ? <details>
          <summary className="cursor-pointer text-xs text-[#cdb4ff]">Import another model</summary>
          <div className="mt-2 space-y-2"><LayerImport guard={guard}/></div>
        </details> : <LayerImport guard={guard} />}
        {stale && <p data-testid="puppet-stale" role="status" className="text-[11px] text-[#FFD59A]">The character has changed since this puppet was made.</p>}
        <div className="grid grid-cols-2 gap-1.5">
          <button type="button" className={button} disabled={!!s.busy} onClick={() => file.current?.click()}>Open puppet file</button>
          <button type="button" data-testid="puppet-close" className={button} disabled={!puppet || !!s.busy} onClick={() => guard(closePuppet)}>{standalone ? 'Close puppet' : 'Back to 3D'}</button>
        </div>
        <input ref={file} type="file" data-testid="puppet-open" accept=".mopuppet" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) guard(() => void openPuppet(f)); }} />
        {pending && <div role="alert" className="space-y-1 rounded border border-[#98555f] p-2 text-[11px] text-[#ffcabf]">
          <p>Discard unsaved pose, layer and timeline edits?</p>
          <button className={button} onClick={() => confirm(null)}>Keep puppet</button>{' '}
          <button className={button} onClick={() => { confirm(null); pending(); }}>Discard edits</button>
        </div>}
        {s.error && <p role="alert" data-testid="puppet-error" className="text-[11px] text-[#FFB4A8]">{s.error}</p>}
      </div>
      {puppet && (
        <>
          {standalone && <ExportModel key={s.generation}/>}
          {s.sourceArt && <button className={button+' w-full'} onClick={()=>download(s.sourceArt!, 'Front.png')}>Download transparent T-pose</button>}
          <Card title="Stage">
            {puppet.header.vrmCredit && <p className="mb-2 break-words text-[11px] text-[#d4baff]">Original VRM · {puppet.header.vrmCredit.authors.join(' · ')}</p>}
            {puppet.header.resolution && <p className="mb-2 text-[11px] text-[#aea7c4]">{puppet.header.resolution.width} × {puppet.header.resolution.height} px · {puppet.layers.length} layers</p>}
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-1.5">{frames.filter(([id])=>id!=='hands'||puppet.layers.some(l=>l.part.hand)).map(([id, label]) => <button key={id} type="button" data-testid={`puppet-frame-${id}`} aria-pressed={s.frame === id} className={button} onClick={() => usePuppet.setState({ frame: id })}>{label}</button>)}</div>
              <div className="grid grid-cols-3 gap-1.5">{drives.map(([id, label]) => <button key={id} type="button" data-testid={`puppet-drive-${id}`} aria-pressed={s.drive === id} className={button} onClick={() => posePuppet({ drive: id })}>{label}</button>)}</div>
              <button type="button" data-testid="puppet-microphone" aria-pressed={s.microphone} className={button + ' w-full'} onClick={() => posePuppet({ microphone: !s.microphone })}>Microphone moves the mouth</button>
              <p className="text-[10px] leading-relaxed text-[#A19CB5]">Sound is only measured in this browser. It is never stored or sent.</p>
            </div>
          </Card>
          <Card title="Expression">
            <div className="grid grid-cols-3 gap-1.5">{(Object.keys(expressions) as ExpressionId[]).map((id) => <button key={id} type="button" data-testid={`puppet-expression-${id}`} aria-pressed={s.expression === id} className={button} onClick={() => posePuppet({ expression: id, values: Object.fromEntries(Object.entries(s.values).filter(([key]) => !/^(eye|brow|mouth|gaze)\./.test(key))) })}>{expressions[id].label}</button>)}</div>
            <div className="mt-2 flex items-center gap-1.5 text-[11px] text-[#A19CB5]">Vowels{Object.entries(vowels).map(([id, v]) => <button key={id} type="button" data-testid={`puppet-vowel-${id}`} className={button} onClick={() => posePuppet({ values: { ...s.values, ...shut, ...v } })}>{id.toUpperCase()}</button>)}</div>
          </Card>
          <Card title="Performance"><PerformancePanel key={s.generation} active={active && !s.busy} /></Card>
          <Card title="Gestures">
            <div className="grid grid-cols-3 gap-1.5">{gesturesOf(puppet).map((id) => <button key={id} type="button" data-testid={`puppet-gesture-${id}`} aria-pressed={s.gesture?.id === id} className={button} onClick={() => posePuppet({ gesture: { id, count: (s.gesture?.count ?? 0) + 1 + Date.now() } })}>{gestures[id].label}</button>)}</div>
          </Card>
          <Card title="Movement" aside={<button type="button" data-testid="puppet-reset" className={button} onClick={() => posePuppet({ values: {}, expression: 'neutral' })}>Reset</button>}>
            {groups.filter(([group]) => ['arm','elbow','reach'].includes(group) ? hasArms(puppet) : !['wrist','palm','spread','curl','fingers'].includes(group) || puppet.header.parts.some((part) => part.hand)).map(([group, title]) => (
              <details key={group} open={group === 'head'} className="border-t border-white/[0.06] py-1.5 first:border-0">
                <summary className="cursor-pointer text-[11px] text-[#F5F3FB]">{title}</summary>
                <div className="space-y-1.5 pt-1.5">{parameterIds.filter((id) => group === 'fingers' ? /^(thumb|index|middle|ring|little)\./.test(id) : id.split('.')[0] === group).map((id) => <Slider key={id} label={parameters[id].label} unit={parameters[id].unit} min={-Math.min(-parameters[id].min, angleLimit(id, puppet.header.limits))} max={Math.min(parameters[id].max, angleLimit(id, puppet.header.limits))} value={s.values[id] ?? (expressions[s.expression].values as Values)[id] ?? 0} testId={`puppet-${id}`} onChange={(v) => set(id, v)} />)}</div>
              </details>
            ))}
          </Card>
          <Card title="Hair">
            <div className="space-y-1.5">
              <button type="button" data-testid="puppet-physics" aria-pressed={s.physics} className={button + ' w-full'} onClick={() => usePuppet.setState({ physics: !s.physics })}>Hair swings</button>
              <Slider label="Speed" min={0.5} max={4} value={puppet.header.hair.frequency} testId="puppet-hair-speed" onChange={(frequency) => editPuppet((h) => ({ ...h, hair: { ...h.hair, frequency } }))} />
              <Slider label="Settle" min={0.08} max={1.2} value={puppet.header.hair.damping} testId="puppet-hair-settle" onChange={(damping) => editPuppet((h) => ({ ...h, hair: { ...h.hair, damping } }))} />
            </div>
          </Card>
          <Card title="Layers">
            <LayerEditor />
            <ul className="space-y-1">{puppet.layers.map(({ part, triangles }, i) => (
              <li key={part.id} className="flex items-center justify-between gap-2 text-[11px] text-[#F5F3FB]"><span className="truncate">{part.id}</span>
                <span className="flex items-center gap-2 text-[#A19CB5]">{(triangles.length / 3).toLocaleString('en')}
                  <button type="button" data-testid={`puppet-layer-${i}`} aria-pressed={part.visible} aria-label={`Show ${part.id}`} className={button} onClick={() => editPuppet((h) => ({ ...h, parts: h.parts.map((p, k) => (k === i ? { ...p, visible: !p.visible } : p)) }))}>{part.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}</button></span></li>
            ))}</ul>
          </Card>
          <Card title="Checks">
            <div className="mb-2 grid grid-cols-3 gap-1">
              {Object.entries({ ...safetyPoses, ...(hasArms(puppet) && armPoses) }).map(([label, values]) =>
                <button key={label} className={button} onClick={() => inspectPose(values)}>{label}</button>)}
            </div>
            {s.findings.length ? <ul data-testid="puppet-findings" className="space-y-1 text-[11px] text-[#FFD59A]">{s.findings.map((f, i) => <li key={i}>{f.pose}: {f.problem}</li>)}</ul>
              : <p data-testid="puppet-passed" className="text-[11px] text-[#A5E3B8]">All {Object.keys(safetyPoses).length + (hasArms(puppet) ? Object.keys(armPoses).length : 0)} test poses passed the geometry checks. Inspect the artwork for gaps and seams.</p>}
          </Card>
          {s.notes.length > 0 && <Card title="About the picture"><ul data-testid="puppet-notes" className="list-disc space-y-1 pl-4 text-[11px] text-[#FFD59A]">{s.notes.map((n) => <li key={n}>{n}</li>)}</ul></Card>}
          <Card title="Save">
            <div className="grid grid-cols-2 gap-1.5">{exports.map(([id, label, work]) => <button key={id} type="button" data-testid={`puppet-save-${id}`} disabled={!!saving} className={button} onClick={() => void save(id, work)}>{saving === id ? `${share ? Math.round(share * 100) + '%' : 'Saving'}…` : label}</button>)}</div>
            <p className="mt-2 text-[10px] leading-relaxed text-[#A19CB5]">The offline viewer includes the model and take. Keep it private unless you have permission to share them. Pictures and video have a transparent background and use the framing chosen above. {s.take.keys.length > 1 ? 'Video, sequence and sprites use the current take. Save locally to keep the editable timeline.' : 'Video, sequence and sprites hold one loop of idle motion.'}</p>
          </Card>
        </>
      )}
    </div>
  );
};
