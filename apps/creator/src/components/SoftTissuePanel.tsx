import React from 'react';
import { tissuePresets, type TissueControls, type TissuePresetId } from '@character-studio/mo-engine';
import type { AgeGroup } from '@character-studio/character-document';
import { isAdultTemplate } from '@character-studio/shared-types';
import { sectionsFor, useDocument } from '../document/documentStore';
import { confirmAdult, PHYSICS_SETTING, physicsAvailable, setAgeGroup, setTissue, tissueAccessNow, tissueNow } from '../document/tissueGate';
import { useMotion } from '../runtime/alexMotion';
import { liftOf, readTissue, refreshTissue, useTissueView } from '../runtime/tissueView';
import { drawnRegions, type DrawnRegion } from '../runtime/softTissue';
import { useCreatorStore } from '../store/useCreatorStore';

const regionNames: Record<DrawnRegion, string> = { chest: 'Chest', glutes: 'Glutes' };
const controls: [keyof TissueControls, string, string, string][] = [
  ['amount', 'Amount', 'None', 'Large'], ['firmness', 'Firmness', 'Soft', 'Firm'], ['weight', 'Weight', 'Light', 'Heavy'], ['settle', 'Settle', 'Slow', 'Quick'],
];
const moves = [['Walk_Forward', 'Walk'], ['Run_Forward', 'Run'], ['Jump', 'Jump']] as const;
const button = 'cursor-pointer rounded border border-[#2A2638] bg-[#1A1724] px-2 py-1.5 text-[11px] text-[#F5F3FB] hover:border-[#7C5CFF]/50 aria-pressed:border-[#7C5CFF] aria-pressed:bg-[#7C5CFF]/22 disabled:cursor-not-allowed disabled:opacity-50';
const field = 'w-full rounded border border-[#2A2638] bg-[#0A0910] px-2 py-1.5 text-[11px] text-[#F5F3FB] focus:border-[#7C5CFF] focus:outline-none';

/** Height of the front of a region over the last four seconds. */
const Trace: React.FC<{ region: DrawnRegion }> = ({ region }) => {
  const canvas = React.useRef<HTMLCanvasElement>(null), [now, setNow] = React.useState('');
  React.useEffect(() => {
    const seen: number[] = [], length = 240;
    let frame = 0, count = 0;
    const draw = () => {
      frame = requestAnimationFrame(draw);
      seen.push(liftOf(region)); if (seen.length > length) seen.shift();
      const c = canvas.current, g = c?.getContext('2d');
      if (!c || !g) return;
      const { width, height } = c, scale = Math.max(5, ...seen.map(Math.abs)) * 1.15;
      g.clearRect(0, 0, width, height);
      g.strokeStyle = '#2A2638'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, height / 2); g.lineTo(width, height / 2); g.stroke();
      g.strokeStyle = '#B4A2FF'; g.lineWidth = 2; g.beginPath();
      seen.forEach((v, i) => g.lineTo((i / (length - 1)) * width, height / 2 - (v / scale) * (height / 2)));
      g.stroke();
      if (++count % 15 === 0) setNow(Math.max(0, ...readTissue().filter((r) => r.region === region).map((r) => r.millimetres)).toFixed(1));
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [region]);
  return (
    <figure className="space-y-1">
      <canvas ref={canvas} width={520} height={96} className="h-12 w-full rounded border border-[#2A2638] bg-[#0A0910]" />
      <figcaption className="flex justify-between text-[10px] text-[#A19CB5]"><span>{regionNames[region]}, last 4 seconds</span><span className="tabular-nums">{now || '0.0'} mm</span></figcaption>
    </figure>
  );
};

/** Asks for the character's age. Only a person can fill this in: no agent command reaches it. */
const AdultCheck: React.FC<{ age: AgeGroup; reason?: string }> = ({ age, reason }) => {
  const [source, setSource] = React.useState(''), [original, setOriginal] = React.useState(false), [error, setError] = React.useState('');
  return (
    <form className="space-y-2" onSubmit={(e) => {
      e.preventDefault();
      try { const access = confirmAdult({ source, realPerson: !original }); setError(access.allowed ? '' : access.reason ?? ''); } catch { setError('Say where the age comes from, in a few words.'); }
    }}>
      <p data-testid="tissue-reason" className="text-[11px] leading-relaxed text-[#A19CB5]">{reason}</p>
      <label className="block space-y-1 text-[11px] text-[#F5F3FB]">Age group
        <select data-testid="tissue-age" value={age} onChange={(e) => setAgeGroup(e.target.value as AgeGroup)} className={field}>
          <option value="unknown">Not stated</option><option value="adult">Adult, 18 or over</option><option value="minor">Under 18</option>
        </select>
      </label>
      {age === 'adult' && (
        <>
          <label className="block space-y-1 text-[11px] text-[#F5F3FB]">Where the age comes from
            <input data-testid="tissue-source" value={source} maxLength={200} placeholder="My own character, 27 years old" onChange={(e) => setSource(e.target.value)} className={field} />
          </label>
          <label className="flex items-start gap-2 text-[11px] text-[#F5F3FB]"><input type="checkbox" data-testid="tissue-original" checked={original} onChange={(e) => setOriginal(e.target.checked)} className="mt-0.5" />This character is not made from a picture of a real person</label>
          <button type="submit" data-testid="tissue-confirm" disabled={source.trim().length < 3 || !original} className={button + ' w-full'}>Confirm this adult character</button>
        </>
      )}
      {error && <p role="alert" className="text-[11px] text-[#FFB4A8]">{error}</p>}
    </form>
  );
};

/** Soft-tissue motion for confirmed adult characters: presets, the simple controls, test moves and the tuning maps. */
export const SoftTissuePanel: React.FC = () => {
  const config = useCreatorStore((s) => s.config);
  useDocument();
  const { map, running } = useTissueView(), clip = useMotion((s) => s.clip), playing = useMotion((s) => s.playing);
  const [region, setRegion] = React.useState<DrawnRegion>('chest'), [, again] = React.useReducer((n: number) => n + 1, 0);
  if (!isAdultTemplate(config.body.assetId)) return null;
  const heading = <h3 className="text-xs font-semibold text-[#F5F3FB]">Soft-tissue motion</h3>;
  const box = (children: React.ReactNode) => <section aria-label="Soft-tissue motion" data-testid="tissue-panel" className="space-y-3 border-t border-[#2A2638] pt-3">{heading}{children}</section>;
  if (!physicsAvailable()) return box(
    <>
      <p className="text-[11px] leading-relaxed text-[#A19CB5]">Chest and glutes follow the body with a small delay. It is an animation effect for adult characters, and still a preview.</p>
      <button type="button" data-testid="tissue-preview" className={button + ' w-full'} onClick={() => { localStorage.setItem(PHYSICS_SETTING, '1'); again(); refreshTissue(); }}>Use the preview in this browser</button>
    </>,
  );
  const access = tissueAccessNow(), tissue = tissueNow(), { ageGroup } = sectionsFor(config).identity;
  if (!access.allowed) return box(<AdultCheck age={ageGroup} reason={access.reason} />);

  const wear = (id: TissuePresetId) => setTissue({ enabled: true, preset: id, regions: Object.fromEntries(drawnRegions.map((r) => [r, tissuePresets[id].controls])) });
  const own = tissue.regions[region];
  return box(
    <>
      <div className="flex items-center justify-between text-[11px] text-[#F5F3FB]">
        <label className="flex items-center gap-2"><input type="checkbox" data-testid="tissue-on" checked={tissue.enabled} onChange={(e) => (e.target.checked && !Object.keys(tissue.regions).length ? wear('natural') : setTissue({ enabled: e.target.checked }))} />On</label>
        <button type="button" data-testid="tissue-withdraw" className="cursor-pointer text-[10px] text-[#A19CB5] hover:text-[#F5F3FB]" onClick={() => setAgeGroup('unknown')}>Withdraw the adult confirmation</button>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        {(Object.keys(tissuePresets) as TissuePresetId[]).map((id) => <button key={id} type="button" data-testid={'tissue-preset-' + id} aria-pressed={tissue.enabled && tissue.preset === id} className={button + ' text-left'} onClick={() => wear(id)}>
          <span className="block">{tissuePresets[id].label}</span><span className="block text-[10px] text-[#A19CB5]">{tissuePresets[id].note}</span>
        </button>)}
      </div>
      {tissue.enabled && (
        <>
          <div role="group" aria-label="Region" className="grid grid-cols-2 gap-1.5">
            {drawnRegions.map((r) => <button key={r} type="button" data-testid={'tissue-region-' + r} aria-pressed={region === r} className={button} onClick={() => setRegion(r)}>{regionNames[r]}</button>)}
          </div>
          <label className="flex items-center gap-2 text-[11px] text-[#F5F3FB]"><input type="checkbox" checked={!!own} onChange={(e) => setTissue({ regions: { [region]: e.target.checked ? tissuePresets.natural.controls : null } })} />{regionNames[region]} moves</label>
          {own && controls.map(([key, label, low, high]) => (
            <label key={key} className="block text-[11px] text-[#F5F3FB]">
              <span className="flex justify-between">{label}<span className="tabular-nums text-[#A19CB5]">{Math.round(own[key] * 100)}</span></span>
              <input type="range" data-testid={'tissue-' + key} min={0} max={1} step={0.01} value={own[key]} onChange={(e) => setTissue({ preset: 'custom', regions: { [region]: { ...own, [key]: e.target.valueAsNumber } } })} className="studio-slider my-1 block w-full" />
              <span className="flex justify-between text-[10px] text-[#A19CB5]"><span>{low}</span><span>{high}</span></span>
            </label>
          ))}
          <div className="space-y-1.5">
            <p className="text-[11px] text-[#F5F3FB]">Test moves</p>
            <div className="grid grid-cols-3 gap-1.5">
              {moves.map(([id, label]) => <button key={id} type="button" data-testid={'tissue-move-' + id} aria-pressed={clip === id && playing} className={button} onClick={() => useMotion.setState(clip === id && playing ? { clip: '', playing: false, seek: 0, fraction: 0 } : { clip: id, playing: true, seek: null })}>{label}</button>)}
            </div>
          </div>
          <Trace region={region} />
          <label className="block space-y-1 text-[11px] text-[#F5F3FB]">Tuning map
            <select data-testid="tissue-map" value={map} onChange={(e) => useTissueView.setState({ map: e.target.value as typeof map })} className={field}>
              <option value="off">Off</option><option value="movement">Movement, 0 to 20 mm</option><option value="stretch">Stretch, 15% squeezed to 15% stretched</option>
            </select>
          </label>
          <p className="text-[10px] leading-relaxed text-[#A19CB5]">{running ? 'An animation effect, not a medical simulation. Exports keep the resting shape.' : 'Starting…'}</p>
        </>
      )}
    </>,
  );
};
