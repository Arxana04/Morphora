import { FaceDesigner } from './FaceDesigner';
import {idleLabel,idles,isIdle} from '../aniguard/idle';
import { ATTACK } from '../aniguard/attack';
import { SPRINT_START, SPRINT_STOP, NINJA_SPRINT, NINJA_JUMP, NINJA_IDLE } from '../aniguard/ninja';
import { VideoMotion } from '../aniguard/VideoMotion';
import { FineSculpt, HeadPanel } from './HeadPanel';
import { WardrobePresets } from './WardrobePresets';
import { OutfitsPanel } from './OutfitsPanel';
import { HairDesigner } from './HairDesigner';
import { TextMotion } from './TextMotion';
import { resolveAssetUrl, isAdultTemplate, isRiggedBody } from '@character-studio/shared-types';
import { BodyTemplatePicker } from './BodyTemplatePicker';
import { SoftTissuePanel } from './SoftTissuePanel';
import React from 'react';
import {
  type AssetMetadata,
  bodyMorphDefinitions,
  BODY_PROPORTION_DEFINITIONS,
  getPresetById,
  getPresetsForGender,
  SECURITY_LIMITS,
  SKIN_TONE_SWATCHES,
} from '@character-studio/shared-types';
import { AlertTriangle, CheckCircle2, Info, Lock, RotateCcw, Shirt } from 'lucide-react';
import { Trousers } from './Trousers';
import { CUSTOMIZATION_CATEGORIES } from './CategorySidebar';
import { changeBodyPreset, changeGender, listClothing } from '../runtime/studioActions';
import { CreatePanel } from './tools/CreatePanel';
import { HairPanel } from './HairPanel';
import { PosePanel } from './PosePanel';
import { posedCharacter } from '../runtime/posing';
import { useMotion, seekMotion, tapAttack } from '../runtime/alexMotion';
import { useCreatorStore } from '../store/useCreatorStore';

interface SliderRowProps {
  testId: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  disabled?: boolean;
  disabledReason?: string;
  description?: string;
  onChange: (value: number) => void;
  onReset: () => void;
}

const SliderRow: React.FC<SliderRowProps> = ({
  testId,
  label,
  value,
  min,
  max,
  step,
  unit = '',
  disabled = false,
  disabledReason,
  description,
  onChange,
  onReset,
}) => {
  // Null shows the saved value; an empty string is a draft the user can replace.
  const [draft, setDraft] = React.useState<string | null>(null);
  const draftRef = React.useRef<string | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const commitRef = React.useRef<(next: string) => void>(() => {});
  const updateDraft = (next: string | null) => {
    draftRef.current = next;
    setDraft(next);
  };
  const commitDraft = (next: string) => {
    // Enter is often followed by blur; commit the draft only once.
    if (draftRef.current === null) return;
    updateDraft(null);
    if (next.trim() === '') return;
    const num = Number(next);
    if (!Number.isFinite(num)) return;
    const clamped = Math.min(max, Math.max(min, num));
    if (clamped !== value) onChange(clamped);
  };
  // Keep the native listener current without rebinding it on every render.
  commitRef.current = commitDraft;

  React.useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    // Native change fires immediately for arrows/spinners and on blur for typed text.
    const handleChange = () => commitRef.current(input.value);
    input.addEventListener('change', handleChange);
    return () => input.removeEventListener('change', handleChange);
  }, []);

  return (
    <div
      className={`space-y-1 py-1 ${disabled ? 'opacity-55' : ''}`}
      title={disabled ? disabledReason : description}
    >
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[#F5F3FB] truncate">{label}</span>
          {disabled && (
            <span
              data-testid={`${testId}-disabled-badge`}
              className="inline-flex items-center gap-0.5 px-1 py-0.2 rounded bg-[#0A0910] border border-[#2A2638] text-[9px] text-[#A19CB5] shrink-0"
            >
              <Lock className="w-2.5 h-2.5" /> Missing in asset
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <input
            ref={inputRef}
            aria-label={`${label} numeric value`}
            data-testid={`${testId}-number`}
            type="number"
            min={min}
            max={max}
            step={step}
            disabled={disabled}
            value={draft ?? Number(value.toFixed(2))}
            onChange={(e) => updateDraft(e.target.value)}
            onBlur={(e) => commitDraft(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if (e.key === 'Enter') {
                e.preventDefault();
                commitDraft(e.currentTarget.value);
              } else if (e.key === 'Escape') {
                e.stopPropagation();
                updateDraft(null);
              }
            }}
            className="w-14 bg-[#0A0910] border border-[#2A2638] rounded px-1.5 py-0.5 text-right font-mono text-[11px] text-[#F5F3FB] focus:outline-none focus:border-[#7C5CFF] disabled:cursor-not-allowed"
          />
          {unit && <span className="text-[10px] text-[#A19CB5] w-3">{unit}</span>}
          <button
            type="button"
            disabled={disabled}
            onClick={onReset}
            title={`Reset ${label}`}
            className="p-0.5 rounded text-[#A19CB5] hover:text-[#F5F3FB] hover:bg-[#2A2638] disabled:cursor-not-allowed cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
          </button>
        </div>
      </div>

      <input
        aria-label={label}
        data-testid={`${testId}-slider`}
        type="range"
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full studio-slider disabled:cursor-not-allowed"
      />
    </div>
  );
};

interface PropertiesInspectorProps {
  width: number;
}


function OuterLayerPicker({layer}: {layer: 2 | 3 | NonNullable<AssetMetadata['accessoryGroup']>}) {
  const {body, slots} = useCreatorStore(s => s.config);
  const setOuterLayer = useCreatorStore(s => s.setOuterLayer);
  const [items, setItems] = React.useState<AssetMetadata[]>([]);
  React.useEffect(() => {
    let current = true;
    void listClothing('accessories').then(list => {
      if (current) setItems(list.filter(item => typeof layer === 'number' ? item.wardrobeLayer === layer : item.accessoryGroup === layer));
    });
    return () => { current = false; };
  }, [body.assetId, body.assetVersion, body.preset, layer]);
  const worn = slots.accessories.find(ref => items.some(item => item.id === ref.assetId));
  return (
    <section className="p-3 pb-0 space-y-2">
      <h2 className="text-xs font-semibold text-[#A19CB5] uppercase">{typeof layer === 'string' ? layer : `Layer ${layer} · ${layer === 2 ? 'Jacket' : 'Extra'}`}</h2>
      {!items.length && <p className="text-xs text-[#BDB9CC]">No {typeof layer === 'string' ? 'accessories' : layer === 2 ? 'jackets' : 'extras'} available for this body yet.</p>}
      {items.map(item => {
        const active = item.id === worn?.assetId;
        return (
          <button key={item.id} type="button" data-testid={item.id} aria-pressed={active}
            disabled={!worn && slots.accessories.length >= 16}
            onClick={() => setOuterLayer(worn?.assetId, active ? null : item)}
            className="flex w-full items-center gap-3 rounded-lg border border-[#2A2638] bg-[#1A1724] p-2 text-left text-xs text-[#F5F3FB] hover:border-[#7C5CFF] aria-pressed:border-[#7C5CFF] aria-pressed:bg-[#7C5CFF]/20 cursor-pointer">
            {item.thumbnailUrl && <img alt="" src={resolveAssetUrl(item.thumbnailUrl)} className="size-20 object-contain" />}
            <span>{item.name}<span className="block mt-1 text-[#C5B5FF]">{active ? 'Remove' : layer === 2 ? 'Equip over shirt' : 'Equip'}</span></span>
          </button>
        );
      })}
    </section>
  );
}

function ClothingPicker({ category }: { category: 'upperClothing' | 'lowerClothing' | 'footwear' }) {
  const shoes = category === 'footwear';
  const setFootwear = useCreatorStore(s => s.setFootwear);
  const pants = category === 'lowerClothing';
  const setPants = useCreatorStore((s) => s.setPants);
  const { body, gender, slots, appearance } = useCreatorStore((s) => s.config);
  const designed = !!appearance.outfitDesign?.[shoes ? 'shoes' : pants ? 'bottom' : 'top'];
  const alexPreview = body.assetId === 'body_male_alex_v2';
  const setShirt = useCreatorStore((s) => s.setShirt);
  const [items, setItems] = React.useState<AssetMetadata[]>([]);
  React.useEffect(() => {
    let cancelled = false;
    void listClothing(category).then((list) => {
      if (!cancelled) setItems(list);
    });
    return () => {
      cancelled = true;
    };
  }, [category, gender, body.preset, body.assetId]);

  return (
    <section className="p-3 space-y-2">
      <h2 className="text-xs font-semibold text-[#A19CB5] uppercase">
        {shoes ? 'Footwear' : pants ? 'Bottoms' : 'Layer 1 · Shirts'} · {items.length} styles
      </h2>
      <div className="grid grid-cols-2 gap-2">
        {pants && !alexPreview && gender === 'male' && (
          <button
            type="button"
            data-testid="base-shorts"
            aria-label="Default shorts"
            title="Default shorts"
            aria-pressed={!designed && !slots.lowerClothing}
            onClick={() => setPants(null)}
            className="aspect-square rounded-lg border border-[#2A2638] bg-[#1A1724] p-2 text-xs text-[#F5F3FB] hover:border-[#7C5CFF] aria-pressed:border-[#7C5CFF] aria-pressed:bg-[#7C5CFF]/20 cursor-pointer"
          >
            {items.some((item) => item.id === 'alex_trousers') ? (
              <img src={resolveAssetUrl('/assets/clothing/male/baseShorts.png')} alt="" draggable={false} className="size-full object-contain" />
            ) : 'Default shorts'}
          </button>
        )}
        {items.map((item) => {
          const active = !designed && slots[category]?.assetId === item.id && slots[category]?.assetVersion === item.version;
          return (
            <button
              key={item.id}
              type="button"
              title={item.name}
              aria-label={item.name}
              aria-pressed={active}
              data-testid={item.id}
              onClick={() => shoes ? setFootwear(active ? null : item) : !active && (pants ? setPants(item) : setShirt(item.id, item.version))}
              className="relative flex flex-col min-w-0 items-center justify-center gap-1 rounded-lg border border-[#2A2638] bg-[#1A1724] p-1.5 text-xs text-[#F5F3FB] transition-colors hover:border-[#7C5CFF] focus-visible:outline-2 focus-visible:outline-[#B4A2FF] aria-pressed:bg-[#7C5CFF]/20 aria-pressed:border-[#7C5CFF] cursor-pointer"
            >
              {item.thumbnailUrl ? (
                <img src={resolveAssetUrl(item.thumbnailUrl)} alt="" draggable={false} className="h-24 w-full object-contain drop-shadow-sm" />
              ) : (
                <div className="grid h-24 place-items-center">
                  {pants ? <Trousers size={58} /> : <Shirt size={60} strokeWidth={1.25} />}
                </div>
              )}
              <span className="text-center leading-tight">{item.name}</span>
              {shoes && active && <span>Remove</span>}
              {item.assetQuality === 'temporary_dev' && (
                <span className="rounded-full bg-[#7C5CFF]/10 px-2 py-0.5 text-[10px] text-[var(--accent)]">
                  Preview
                </span>
              )}
              {active && (
                <CheckCircle2 aria-hidden className="absolute right-1 top-1 size-4 rounded-full bg-[#302A48] text-[#C5B5FF]" />
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}

const AnimationInspector: React.FC<{ width: number }> = ({ width }) => {
  const { clip, playing, fraction, rootMotion, idleExports } = useMotion();
  const anya=useCreatorStore(s=>s.config.body.assetId==="body_female_anya_v2");
  const alex = useCreatorStore(s => s.config.body.assetId === 'body_male_alex_v2');
  const clips = [
    ['', 'Rest', 'Bind / relaxed idle neutral stance'],
    ['Idle', 'Idle', 'Balanced breathing combat-ready idle'],
    ['Walk_Forward', 'Walk', 'Natural balanced forward gait'],
    ['Run_Forward', 'Run', 'Medium-stride forward jog'],
    ['Sprint_Forward', 'Sprint', 'Fast forward athletic sprint'],
    ['Jump', 'Jump', 'Full jump cycle with hip/arm swing'],
  ] as const;

  return (
    <aside
      style={{ width }}
      className="shrink-0 h-full overflow-y-auto rounded-2xl border border-white/[0.06] bg-[#0F0D16] p-3 space-y-3"
    >
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#A19CB5]">
          Motion preview
        </span>
        <button
          type="button"
          disabled={!clip}
          onClick={() => useMotion.setState({ playing: !playing })}
          className="px-2 py-0.5 rounded border border-[#2A2638] bg-[#17141F] text-[11px] text-[#F5F3FB] hover:border-[#7C5CFF] disabled:opacity-40 cursor-pointer"
        >
          {playing ? 'Pause' : 'Play'}
        </button>
      </div>

      <div className="space-y-1.5">
        {(alex || anya) && <section aria-label="Ninja Animations" className="mb-3 space-y-1.5">
          <h3 className="text-xs font-semibold text-[#C4B5FD]">Ninja Animations</h3>
          {alex && <><button type="button" data-testid="anim-clip-ninja-attack-1" aria-pressed={clip === ATTACK}
            className="block w-full rounded-lg border border-[#2A2638] bg-[#17141F] px-3 py-2 text-left hover:border-[#7C5CFF] aria-pressed:border-[#7C5CFF] aria-pressed:bg-[#7C5CFF]/20 cursor-pointer"
            onClick={() => {
              tapAttack();
            }}>
            <div className="text-xs font-medium text-[#F5F3FB]">Basic Ninja Attack 1</div>
            <div className="text-[10px] text-[#A19CB5]">Tap to strike · 10s defensive guard</div>
          </button>
          </>}
          <button type="button" data-testid="anim-clip-ninja-idle" aria-pressed={isIdle(clip)}
            className="block w-full rounded-lg border border-[#2A2638] bg-[#17141F] px-3 py-2 text-left hover:border-[#7C5CFF] aria-pressed:border-[#7C5CFF] aria-pressed:bg-[#7C5CFF]/20 cursor-pointer"
            onClick={() => useMotion.setState({clip:NINJA_IDLE,idleExports:undefined,playing:true,fraction:0,seek:0})}>
            <div className="text-xs font-medium text-[#F5F3FB]">Ninja Idle</div>
            <div className="text-[10px] text-[#A19CB5]">Four grounded stances</div>
          </button>

          {isIdle(clip) && <div className="space-y-2 rounded-lg border border-[#373247] p-2 text-xs">
            <div className="grid grid-cols-2 gap-1">
              {idles.map(id=><button type="button" key={id} aria-pressed={clip===id}
                className="cursor-pointer rounded-md bg-[#211e2c] py-2 aria-pressed:bg-[#53359a] aria-pressed:text-white"
                onClick={()=>useMotion.setState({clip:id,playing:true,seek:0,fraction:0,idleExports:undefined})}>{idleLabel(id)}</button>)}
            </div>
            <details><summary className="cursor-pointer text-[#c4b5fd]">Export clips ({idleExports?.length||1})</summary>
            <div className="mt-2 grid grid-cols-2 gap-2">{idles.map(id=>{
              const chosen=idleExports?.length?idleExports:[clip];
              return <label key={id} className="flex items-center gap-2"><input type="checkbox" checked={chosen.includes(id)}
                disabled={chosen.length===1&&chosen.includes(id)}
                onChange={e=>useMotion.setState({idleExports:e.target.checked?[...chosen,id]:chosen.filter(x=>x!==id)})}/>{idleLabel(id)}</label>
            })}</div></details>
          </div>}
          <button type="button" data-testid="anim-clip-ninja-sprint" aria-pressed={clip === NINJA_SPRINT}
            className="block w-full rounded-lg border border-[#2A2638] bg-[#17141F] px-3 py-2 text-left hover:border-[#7C5CFF] aria-pressed:border-[#7C5CFF] aria-pressed:bg-[#7C5CFF]/20 cursor-pointer"
            onClick={() => useMotion.setState({clip:NINJA_SPRINT,playing:true,fraction:0,seek:0})}>
            <div className="text-xs font-medium text-[#F5F3FB]">Ninja Sprint</div>
            <div className="text-[10px] text-[#A19CB5]">V2 · trailing arms and toe push-off</div>
          </button>
          {alex && <div className="flex gap-2 text-xs">
            {[[SPRINT_START,'Start sprint'],[SPRINT_STOP,'Stop sprint']].map(([id,label])=>
              <button key={id} type="button" className="flex-1 rounded border border-[#373247] py-2" aria-pressed={clip===id}
                onClick={()=>useMotion.setState({clip:id!,playing:true,seek:0,fraction:0})}>{label}</button>)}
          </div>}
          {clip===NINJA_SPRINT && <label className="flex items-center gap-2 text-xs py-2">
            <input type="checkbox" checked={!!rootMotion} onChange={e=>useMotion.setState({rootMotion:e.target.checked})}/> Export with root motion
          </label>}
          {alex && <button type="button" data-testid="anim-clip-ninja-jump" aria-pressed={clip === NINJA_JUMP}
            className="block w-full rounded-lg border border-[#2A2638] bg-[#17141F] px-3 py-2 text-left hover:border-[#7C5CFF] aria-pressed:border-[#7C5CFF] aria-pressed:bg-[#7C5CFF]/20 cursor-pointer"
            onClick={() => useMotion.setState({clip:NINJA_JUMP,playing:true,fraction:0,seek:0})}>
            <div className="text-xs font-medium text-[#F5F3FB]">Ninja Jump &amp; Landing</div>
            <div className="text-[10px] text-[#A19CB5]">Knee tuck · low landing · recovery</div>
          </button>}
        </section>}
        <TextMotion />
        <VideoMotion />
        {clips.map(([id, label, desc]) => (
          <button
            key={label}
            type="button"
            aria-pressed={clip === id}
            data-testid={`anim-clip-${label.toLowerCase()}`}
            onClick={() =>
              useMotion.setState({ clip: id, playing: Boolean(id), fraction: 0, seek: 0 })
            }
            className="block w-full rounded-lg border border-[#2A2638] bg-[#17141F] px-3 py-2 text-left hover:border-[#7C5CFF] aria-pressed:border-[#7C5CFF] aria-pressed:bg-[#7C5CFF]/20 cursor-pointer"
          >
            <div className="text-xs font-medium text-[#F5F3FB]">{label}</div>
            <div className="text-[10px] text-[#A19CB5]">{desc}</div>
          </button>
        ))}
      </div>

      {clip === ATTACK ? <p className="text-xs text-[#C4B5FD]">Tap the viewport or Attack to strike. Drag to orbit. Alex puts the kunai away after 10 seconds without a tap.</p> : <div className="pt-2 border-t border-[#2A2638] space-y-1">
        <div className="flex justify-between text-[10px] text-[#A19CB5]">
          <span>Timeline</span>
          <span>{Math.round(fraction * 100)}%</span>
        </div>
        <input
          type="range"
          aria-label="Inspector animation timeline"
          className="w-full studio-slider"
          disabled={!clip || clip === ATTACK}
          min={0}
          max={1}
          step={0.001}
          value={fraction}
          onInput={e=>seekMotion(e.currentTarget.valueAsNumber)}
        />
      </div>}
    </aside>
  );
};

const PuppetPanel = React.lazy(() => import('./PuppetPanel').then((m) => ({ default: m.PuppetPanel })));

export const PropertiesInspector: React.FC<PropertiesInspectorProps> = ({ width }) => {
  const setEyes = useCreatorStore(s => s.setAlexEyes);
  const focus = useCreatorStore(s => s.triggerCameraPreset);
  const group = useCreatorStore(s => s.accessoryGroup);
  const topLayer = useCreatorStore(s => s.topLayer);
  const selectedCategory = useCreatorStore((s) => s.selectedCategory);
  const config = useCreatorStore((s) => s.config);
  const capabilities = useCreatorStore((s) => s.capabilities);

  const setHair = useCreatorStore((s) => s.setHair);
  const [styles, setStyles] = React.useState<AssetMetadata[]>([]);
  React.useEffect(() => {
    if (selectedCategory !== 'hair') return;
    let current = true;
    setStyles([]);
    void listClothing('hair').then(items => { if (current) setStyles(items); });
    return () => { current = false; };
  }, [selectedCategory, config.body.assetId, config.body.assetVersion, config.body.preset]);
  const setHeight = useCreatorStore((s) => s.setHeight);
  const setMorph = useCreatorStore((s) => s.setMorph);
  const resetMorph = useCreatorStore((s) => s.resetMorph);
  const setProportion = useCreatorStore((s) => s.setProportion);
  const resetProportion = useCreatorStore((s) => s.resetProportion);
  const setSkinTone = useCreatorStore((s) => s.setSkinTone);

  const categoryMeta = CUSTOMIZATION_CATEGORIES.find((c) => c.id === selectedCategory);

  const handleGenderChange = (gender: 'male' | 'female') => changeGender(gender);
  const handlePresetChange = (presetId: (typeof config.body.preset)) => changeBodyPreset(presetId);

  if (selectedCategory === 'imageTo3d' || selectedCategory === 'assistant') {
    return (
      <aside style={{ width }} className="shrink-0 h-full overflow-y-auto rounded-2xl border border-white/[0.06] bg-[#0F0D16]">
        <CreatePanel />
      </aside>
    );
  }
  if (selectedCategory === 'puppet') {
    return (
      <aside style={{ width }} className="shrink-0 h-full overflow-y-auto rounded-2xl border border-white/[0.06] bg-[#0F0D16]">
        <React.Suspense fallback={null}><PuppetPanel /></React.Suspense>
      </aside>
    );
  }
  if (selectedCategory === 'pose') {
    return (
      <aside style={{ width }} className="shrink-0 h-full overflow-y-auto rounded-2xl border border-white/[0.06] bg-[#0F0D16]">
        <PosePanel />
      </aside>
    );
  }

  if (config.body.assetId === 'beast_hybrid_v1') {
    const controls = capabilities?.assetId === config.body.assetId ? capabilities.supportedMorphs : [];
    return (
      <aside style={{width}} data-testid="beast-inspector" className="h-full shrink-0 overflow-y-auto rounded-2xl bg-[#0F0D16] p-4 text-[#F5F3FB]">
        <p className="text-xs uppercase tracking-wide text-[#AB99F2]">Non-human · Body</p>
        <h2 className="mt-1 mb-4 text-lg font-semibold">Beast Hybrid V1</h2>
        {controls.length > 0 && capabilities?.assetQuality === 'temporary_dev' && (
          <div data-testid="beast-notice" className="mb-4 flex items-start gap-1.5 rounded bg-amber-500/10 border border-amber-500/30 px-2 py-1.5 text-[10px] text-amber-200">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-400" />
            <div>
              <div className="font-medium">Temporary Development Asset</div>
              {capabilities.limitations.map((limit) => <div key={limit} className="text-amber-200/80 mt-0.5">• {limit}</div>)}
            </div>
          </div>
        )}
        <label className="flex items-center justify-between text-sm">Skin tone
          <input type="color" value={config.appearance.skinTone} onChange={e=>setSkinTone(e.target.value)} />
        </label>
        {!controls.length && <p role="status">Loading anatomy…</p>}
        {controls.map((key,index) => (
          <React.Fragment key={key}>
            {[0,9,14,22].includes(index) && <h3 className="mt-5 mb-2 border-t border-white/10 pt-3 text-xs uppercase tracking-wide text-[#ABA5C4]">
              {index===0?'Chest & arms':index===9?'Core':index===14?'Hips & legs':'Overall shape'}
            </h3>}
            {key === 'height' ? <SliderRow testId="beast-height" label={`Height (${Math.round(config.body.height * 100)} cm)`}
              value={config.body.height} min={SECURITY_LIMITS.minHeightMeters} max={SECURITY_LIMITS.maxHeightMeters} step={0.01} unit="m"
              onChange={setHeight} onReset={()=>setHeight(2.2)} />
            : <SliderRow testId={'beast-'+key} label={key.replace(/([A-Z])/g,' $1').replace(/^./,c=>c.toUpperCase())}
              value={config.body.morphs[key] ?? 0} min={0} max={1} step={0.01}
              onChange={v=>setMorph(key,v)} onReset={()=>setMorph(key,0)} />}
          </React.Fragment>
        ))}
      </aside>
    );
  }

  if (
    (selectedCategory === 'accessories' || selectedCategory === 'upperClothing' || selectedCategory === 'lowerClothing' || (selectedCategory === 'footwear' && isRiggedBody(config.body.assetId))) &&
    (config.gender === 'male' || isRiggedBody(config.body.assetId)) && !isAdultTemplate(config.body.assetId)
  ) {
    return (
      <aside style={{ width }} className="shrink-0 h-full overflow-y-auto rounded-2xl border border-white/[0.06] bg-[#0F0D16]">
        {selectedCategory === 'accessories' ? <OuterLayerPicker key={config.body.assetId + group} layer={group} /> : selectedCategory === 'upperClothing' && topLayer !== 1
          ? <OuterLayerPicker key={config.body.assetId + topLayer} layer={topLayer} />
          : <ClothingPicker key={selectedCategory} category={selectedCategory} />}
      </aside>
    );
  }

  if (selectedCategory === 'presets') return <WardrobePresets width={width} />;
  if (selectedCategory === 'outfits') return <OutfitsPanel width={width} />;

  if (selectedCategory === 'skin') return (
    <aside style={{width}} className="shrink-0 h-full overflow-y-auto rounded-2xl bg-[#0F0D16] p-3 text-xs text-[#E7E2F6]">
        {/* Skin Tone */}
        <section className="space-y-2 pt-1">
          <div className="flex items-center justify-between">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#A19CB5]">
              Skin Tone
            </h3>
            <span className="font-mono text-[10px] text-[#A19CB5]">
              {config.appearance.skinTone}
            </span>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {SKIN_TONE_SWATCHES.map((swatch) => {
              const active =
                config.appearance.skinTone.toLowerCase() === swatch.hex.toLowerCase();
              return (
                <button
                  key={swatch.hex}
                  type="button"
                  data-testid={`skin-swatch-${swatch.hex.slice(1)}`}
                  onClick={() => setSkinTone(swatch.hex)}
                  title={swatch.name}
                  className={`w-6 h-6 rounded border cursor-pointer transition-transform ${
                    active
                      ? 'border-[#7C5CFF] scale-110'
                      : 'border-[#2A2638] hover:border-[#A19CB5]'
                  }`}
                  style={{ backgroundColor: swatch.hex }}
                />
              );
            })}
            <input
              aria-label="Custom skin tone"
              data-testid="skin-color-picker"
              type="color"
              value={config.appearance.skinTone}
              onChange={(e) => setSkinTone(e.target.value.toUpperCase())}
              className="w-7 h-6 bg-transparent border border-[#2A2638] rounded cursor-pointer"
            />
          </div>
        </section>

    </aside>
  );

  if (selectedCategory === 'eyes' || selectedCategory === 'details') {
    return (
      <aside style={{ width }} className="shrink-0 h-full overflow-y-auto rounded-2xl bg-[#0F0D16] p-3 text-xs text-[#E7E2F6] space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold uppercase tracking-wide">{selectedCategory === 'eyes' ? 'Eyes' : 'Details'}</h2>
          <button className="text-[#BEAAFF]" onClick={() => focus('face')}>Focus face</button>
        </div>
        {selectedCategory === 'eyes' && config.body.assetId === 'body_male_alex_v2' && (['composed','original'] as const).map(style => (
          <button key={style} data-testid={`eyes-${style}`} type="button"
            aria-pressed={!config.appearance.faceDesign?.eyeStyle && (config.appearance.alexEyes ?? 'original') === style}
            onClick={() => setEyes(style === 'original' ? undefined : style)}
            className="block w-full rounded-xl border border-[#39334b] p-3 text-left hover:bg-[#252134] aria-pressed:border-violet-400 aria-pressed:bg-violet-500/20">
            <img alt="" src={resolveAssetUrl(`/heads/alex-eyes-${style}.png`)} className="mb-2 w-full rounded-lg" />
            <strong>{style === 'original' ? 'Original' : 'Composed'}</strong>
            <span className="block mt-1 text-[#BEAAFF]">{style === 'original' ? 'Open eyes · Arched brows' : 'Sharper lids · Relaxed brows'}</span>
          </button>
        ))}
        <FaceDesigner section={selectedCategory} />
        {selectedCategory === 'eyes' && ['body_male_alex_v2','body_female_anya_v2'].includes(config.body.assetId) && <FineSculpt eyes />}
      </aside>
    );
  }
  // Finished garments are cut for Alex and Anya. The V3 bodies wear designed clothes.
  if (isAdultTemplate(config.body.assetId) && ['upperClothing', 'lowerClothing', 'footwear', 'accessories'].includes(selectedCategory)) return <OutfitsPanel width={width} />;
  if (selectedCategory === 'face') return <HeadPanel width={width} />;
  if (selectedCategory === 'hair' && isRiggedBody(config.body.assetId)) {
    const male = config.body.assetId === 'body_male_alex_v2';
    const choices = isAdultTemplate(config.body.assetId) ? [] : [
      { id: male ? 'alex_layered' : 'anya_bob', name: male ? 'Layered fringe' : 'Layered bob',
        src: import.meta.env.BASE_URL+'site/studio/'+(male ? 'layered' : 'bob')+'.webp', item: null },
      ...styles.map(item => ({ id: item.id, name: item.name, item,
        src: item.thumbnailUrl ? resolveAssetUrl(item.thumbnailUrl) : undefined })),
    ];
    return (
      <aside style={{width}} className="shrink-0 h-full overflow-y-auto p-3 rounded-2xl border border-[#2A2638] bg-[#0F0D16]">
        <h2 className="text-xs font-semibold uppercase text-[#A19CB5] mb-3">Hair{choices.length > 0 && ` · ${choices.length} styles`}</h2>
        <div className="grid grid-cols-2 gap-2">
          {choices.map(({id,name,src,item})=>{
            const active = !config.appearance.hairDesign && (item ? config.slots.hair?.assetId === id : !config.slots.hair);
            return <button key={id} type="button" aria-pressed={active} data-testid={id}
              onClick={()=>!active && setHair(item)}
              className="relative flex flex-col gap-2 items-center p-2 rounded-xl border border-[#2A2638] bg-[#1A1724] text-xs text-[#F5F3FB] hover:border-[#7C5CFF] aria-pressed:border-[#7C5CFF] aria-pressed:bg-[#7C5CFF]/20 cursor-pointer">
              <img alt="" className="aspect-square object-contain" src={src}/>
              {name}
              {active && <CheckCircle2 className="absolute top-1 right-1 size-4 rounded-full bg-[#302A48] text-[#C5B5FF]"/>}
            </button>
          })}
        </div>
        <HairDesigner />
        {capabilities && posedCharacter() && <HairPanel key={posedCharacter()!.object3D.uuid} hair={posedCharacter()!.hair} />}
      </aside>
    );
  }

  if (selectedCategory === 'animations' && isRiggedBody(config.body.assetId)) {
    return <AnimationInspector width={width} />;
  }

  if (selectedCategory !== 'body') {
    return (
      <aside
        style={{ width }}
        className="shrink-0 h-full rounded-2xl border border-white/[0.06] bg-[#0F0D16] flex flex-col overflow-hidden"
      >
        <div className="px-3 py-2 border-b border-[#2A2638] flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#A19CB5]">
            Inspector — {categoryMeta?.label ?? selectedCategory}
          </span>
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#1A1724] border border-[#2A2638] text-[#A19CB5]">
            Phase {categoryMeta?.phase ?? 2}
          </span>
        </div>

        <div
          data-testid="future-category-empty-state"
          className="p-4 flex-1 flex flex-col justify-center items-center text-center gap-3"
        >
          <div className="w-10 h-10 rounded border border-[#2A2638] bg-[#1A1724] flex items-center justify-center">
            <Lock className="w-4 h-4 text-[#7C5CFF]" />
          </div>
          <div className="space-y-1 max-w-[240px]">
            <h3 className="text-xs font-semibold text-[#F5F3FB]">
              {categoryMeta?.label} Library Pending (Phase {categoryMeta?.phase})
            </h3>
            <p className="text-[11px] leading-relaxed text-[#A19CB5]">
              {categoryMeta?.summary}
            </p>
          </div>
          <div className="w-full rounded border border-[#2A2638] bg-[#1A1724] p-3 text-left space-y-1.5 text-[11px] text-[#A19CB5]">
            <div className="font-medium text-[#F5F3FB] flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-[#7C5CFF]" /> Architecture Ready
            </div>
            <p>
              No registered <code className="text-[#B4A2FF]">{selectedCategory}</code> GLB assets
              are available in <code className="text-[#B4A2FF]">assets/registry.json</code> yet.
            </p>
            <p>
              Controls remain disabled until compatible <code className="text-[#B4A2FF]">humanoid_v1</code>{' '}
              assets are added.
            </p>
          </div>
        </div>
      </aside>
    );
  }

  const morphDefinitions = bodyMorphDefinitions(config.body.assetId);
  const presets = getPresetsForGender(config.gender);
  const currentPreset = getPresetById(config.body.preset);
  const discoveredMorphs = capabilities?.discoveredMorphs ?? [];

  return (
    <aside
      style={{ width }}
      className="shrink-0 h-full rounded-2xl border border-white/[0.06] bg-[#0F0D16] flex flex-col overflow-hidden"
    >
      <div className="px-3 py-2.5 border-b border-[#2A2638] flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#A19CB5]">
          Base Body
        </span>
        <span className="text-[10px] font-mono text-[#B4A2FF]">
          {config.rig.version}
        </span>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {/* Gender Selection */}
        <section className="space-y-1.5">
          <div className="grid grid-cols-2 gap-1.5 bg-[#0A0910] p-1 rounded border border-[#2A2638]">
            {(['male', 'female'] as const).map((g) => (
              <button
                key={g}
                type="button"
                data-testid={`gender-${g}`}
                onClick={() => handleGenderChange(g)}
                className={`py-1.5 rounded text-xs font-medium transition-colors cursor-pointer capitalize ${
                  config.gender === g
                    ? 'bg-[#7C5CFF]/28 text-[#F5F3FB] border border-[#7C5CFF]/70'
                    : 'text-[#A19CB5] hover:text-[#F5F3FB] border border-transparent'
                }`}
              >
                {g}
              </button>
            ))}
          </div>
        </section>

        <BodyTemplatePicker />
        {config.body.assetId === 'body_male_alex_v2' && (
          <p className="text-xs text-[#A19CB5]">Alex V2 · Preview. The plaid overshirt requires Lean.</p>
        )}

        {/* Body Type Presets (single-column vertical pills matching studio reference) */}
        <section className="space-y-1.5">
          <div className="flex flex-col gap-1.5">
            {presets.map((preset) => {
              const active = config.body.preset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`preset-${preset.id}`}
                  onClick={() => handlePresetChange(preset.id)}
                  title={preset.description}
                  className={`w-full px-3 py-2 rounded text-left border transition-colors cursor-pointer flex items-center justify-between ${
                    active
                      ? 'bg-[#7C5CFF]/22 border-[#7C5CFF] text-[#F5F3FB]'
                      : 'bg-[#1A1724] border-[#2A2638] text-[#F5F3FB] hover:border-[#7C5CFF]/50'
                  }`}
                >
                  <span className="text-xs font-medium">{preset.name}</span>
                  {active && (
                    <span className="text-[10px] text-[#B4A2FF] font-normal">Active</span>
                  )}
                </button>
              );
            })}
          </div>
          {currentPreset && (
            <p className="text-[11px] text-[#A19CB5] leading-snug pt-0.5">
              {currentPreset.description}
            </p>
          )}
        </section>

        {/* Height (shown in cm and m directly below presets) */}
        <section className="space-y-1.5 border-t border-[#2A2638] pt-3">
          <SliderRow
            testId="height"
            label={`Height (${Math.round(config.body.height * 100)} cm)`}
            value={config.body.height}
            min={SECURITY_LIMITS.minHeightMeters}
            max={SECURITY_LIMITS.maxHeightMeters}
            step={0.01}
            unit="m"
            description="Canonical world height in meters."
            onChange={setHeight}
            onReset={() => setHeight(currentPreset?.defaultHeight ?? 1.75)}
          />
        </section>

        {/* Morph Targets */}
        <section className="space-y-1.5 border-t border-[#2A2638] pt-3">
          <div className="flex items-center justify-between">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#A19CB5]">
              Body Morphs
            </h3>
            <span className="text-[10px] text-[#A19CB5]">
              {capabilities ? `${capabilities.supportedMorphs.length}/${morphDefinitions.length} supported` : "Inspecting..."}
            </span>
          </div>

          <div className="space-y-1">
            {morphDefinitions.map((def) => {
              const supported = capabilities ? discoveredMorphs.includes(def.key) : true;
              const value = config.body.morphs[def.key] ?? def.defaultValue;
              return (
                <SliderRow
                  key={def.key}
                  testId={`morph-${def.key}`}
                  label={def.label}
                  value={value}
                  min={def.min}
                  max={def.max}
                  step={def.step}
                  disabled={!supported}
                  disabledReason="Current GLB asset does not contain this morph target."
                  description={def.description}
                  onChange={(v) => setMorph(def.key, v)}
                  onReset={() => resetMorph(def.key)}
                />
              );
            })}
          </div>
        </section>

        {/* Skeletal Proportions */}
        <section className="space-y-1.5 border-t border-[#2A2638] pt-3">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#A19CB5]">
            Skeletal Proportions
          </h3>
          <div className="space-y-1">
            {BODY_PROPORTION_DEFINITIONS.map((def) => {
              const supported = capabilities
                ? capabilities.supportedProportions.includes(def.key)
                : true;
              const value = config.body.proportions[def.key] ?? def.defaultValue;
              return (
                <SliderRow
                  key={def.key}
                  testId={`proportion-${def.key}`}
                  label={def.label}
                  value={value}
                  min={def.min}
                  max={def.max}
                  step={def.step}
                  unit="x"
                  disabled={!supported}
                  disabledReason="Current rig does not support this skeletal proportion."
                  description={def.description}
                  onChange={(v) => setProportion(def.key, v)}
                  onReset={() => resetProportion(def.key)}
                />
              );
            })}
          </div>
        </section>

        <SoftTissuePanel />

        {/* Technical Asset Info */}
        <section
          data-testid="technical-asset-info"
          className="space-y-2 border-t border-[#2A2638] pt-3 pb-2"
        >
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#A19CB5]">
            Technical Asset Info
          </h3>

          {capabilities ? (
            <div className="rounded border border-[#2A2638] bg-[#1A1724] p-2.5 space-y-2 text-[11px]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[#F5F3FB] truncate">
                  {capabilities.assetId}
                </span>
                <span className="font-mono text-[10px] text-[#A19CB5]">
                  v{capabilities.assetVersion}
                </span>
              </div>

              {capabilities.assetQuality === 'temporary_dev' ? (
                <div className="flex items-start gap-1.5 rounded bg-amber-500/10 border border-amber-500/30 px-2 py-1.5 text-[10px] text-amber-200">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-400" />
                  <div>
                    <div className="font-medium">Temporary Development Asset</div>
                    {capabilities.limitations.map((lim, i) => (
                      <div key={i} className="text-amber-200/80 mt-0.5">
                        • {lim}
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 text-[10px] text-emerald-300">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Production Asset Verified
                </div>
              )}

              <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[10px] text-[#A19CB5]">
                <div>
                  Rig: <span className="text-[#F5F3FB] font-mono">{config.rig.version}</span>
                </div>
                <div>
                  Bones: <span className="text-[#F5F3FB] font-mono">{capabilities.boneCount}</span>
                </div>
                <div>
                  Tris:{' '}
                  <span className="text-[#F5F3FB] font-mono">
                    {capabilities.triangleCount.toLocaleString()}
                  </span>
                </div>
                <div>
                  Meshes: <span className="text-[#F5F3FB] font-mono">{capabilities.meshCount}</span>
                </div>
              </div>

              <div className="text-[10px] text-[#A19CB5]">
                <div>
                  Discovered Morphs:{' '}
                  <span className="text-[#B4A2FF] font-mono">
                    {capabilities.discoveredMorphs.join(', ') || 'None'}
                  </span>
                </div>
                {capabilities.unsupportedMorphs.length > 0 && (
                  <div className="mt-1">
                    Unsupported Morphs:{' '}
                    <span className="text-amber-300/90 font-mono">
                      {capabilities.unsupportedMorphs.join(', ')}
                    </span>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="text-[11px] text-[#A19CB5]">Inspecting loaded asset...</div>
          )}
        </section>
      </div>
    </aside>
  );
};
