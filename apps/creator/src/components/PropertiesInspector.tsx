import { BobPanel } from './BobPanel';
import {HeadPanel} from '../head/HeadPanel';
import { accessories, isExtra, extras, nativeId, identify, wardrobe, type WardrobeSlot } from '../animeModels/nativeProfiles';
import React from 'react';
import {
  type AssetMetadata,
  bodyMorphDefinitions,
  BODY_PROPORTION_DEFINITIONS,
  getPresetById,
  getPresetsForGender,
  migrateMaleBodyV1ToV2,
  alexShirtForVersion,
  SECURITY_LIMITS,
  SKIN_TONE_SWATCHES,
} from '@character-studio/shared-types';
import { AlertTriangle, CheckCircle2, Info, Lock, RotateCcw } from 'lucide-react';
import { CUSTOMIZATION_CATEGORIES } from './CategorySidebar';
import { getCreatorRuntime } from '../runtime/runtimeBridge';
import { useMotion } from '../runtime/alexMotion';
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
  return (
    <div
      className={`space-y-1 py-1 ${disabled ? 'opacity-55' : ''}`}
      title={disabled ? disabledReason : description}
    >
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[#F1F1F5] truncate">{label}</span>
          {disabled && (
            <span
              data-testid={`${testId}-disabled-badge`}
              className="inline-flex items-center gap-0.5 px-1 py-0.2 rounded bg-[#101116] border border-[#30333E] text-[9px] text-[#9296A5] shrink-0"
            >
              <Lock className="w-2.5 h-2.5" /> Missing in asset
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <input
            aria-label={`${label} numeric value`}
            data-testid={`${testId}-number`}
            type="number"
            min={min}
            max={max}
            step={step}
            disabled={disabled}
            value={Number(value.toFixed(2))}
            onChange={(e) => {
              const num = parseFloat(e.target.value);
              if (Number.isFinite(num)) {
                onChange(Math.min(max, Math.max(min, num)));
              }
            }}
            className="w-14 bg-[#101116] border border-[#30333E] rounded px-1.5 py-0.5 text-right font-mono text-[11px] text-[#F1F1F5] focus:outline-none focus:border-[#9275E8] disabled:cursor-not-allowed"
          />
          {unit && <span className="text-[10px] text-[#9296A5] w-3">{unit}</span>}
          <button
            type="button"
            disabled={disabled}
            onClick={onReset}
            title={`Reset ${label}`}
            className="p-0.5 rounded text-[#9296A5] hover:text-[#F1F1F5] hover:bg-[#30333E] disabled:cursor-not-allowed cursor-pointer"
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

function ClothingPicker({ category }: { category: 'upperClothing' | 'lowerClothing' }) {
  const pants = category === 'lowerClothing';
  const setPants = useCreatorStore((s) => s.setPants);
  const { body, gender, slots } = useCreatorStore((s) => s.config);
  const alexPreview = body.assetId === 'body_male_alex_v2';
  const setShirt = useCreatorStore((s) => s.setShirt);
  const [items, setItems] = React.useState<AssetMetadata[]>([]);
  React.useEffect(() => {
    void getCreatorRuntime().then(({ registry }) => {
      setItems(registry.listAvailableByCategory(category, gender)
        .filter((item) => !item.id.startsWith('cast_'))
        .filter((item) => registry.isCompatibleWithPreset(item, body.preset))
        .filter((item) => gender !== 'male' || alexPreview ===
          item.id.endsWith('_v2')));
    });
  }, [category, gender, body.preset, alexPreview]);

  return (
    <section className="p-3 space-y-2">
      <h2 className="text-xs font-semibold text-[#9296A5] uppercase">
        {gender === 'female' ? (pants ? 'Female shorts' : 'Female shirts') : pants ? 'Male pants' : 'Male shirts'}
      </h2>
      <div className="grid grid-cols-3 gap-2">
        {pants && !alexPreview && (
          <button
            type="button"
            data-testid="base-shorts"
            aria-label="Default shorts"
            title="Default shorts"
            aria-pressed={!slots.lowerClothing}
            onClick={() => setPants(null)}
            className="aspect-square rounded-lg border border-[#30333E] bg-[#1D2029] p-2 text-xs text-[#F1F1F5] hover:border-[#9275E8] aria-pressed:border-[#9275E8] aria-pressed:bg-[#9275E8]/20 cursor-pointer"
          >
            {items.some((item) => item.id === 'alex_trousers') ? (
              <img src="/assets/clothing/male/baseShorts.png" alt="" draggable={false} className="size-full object-contain" />
            ) : 'Default shorts'}
          </button>
        )}
        {items.map((item) => {
          const active = slots[category]?.assetId === item.id;
          return (
            <button
              key={item.id}
              type="button"
              title={item.name}
              aria-label={item.name}
              aria-pressed={active}
              data-testid={item.id}
              onClick={() => !active && (pants ? setPants(item) : setShirt(item.id, alexPreview && body.assetVersion === '2.1.0' ? body.assetVersion : item.version))}
              className="relative flex aspect-square min-w-0 items-center justify-center rounded-lg border border-[#30333E] bg-[#1D2029] p-1.5 text-xs text-[#F1F1F5] transition-colors hover:border-[#9275E8] focus-visible:outline-2 focus-visible:outline-[#B5A2F4] aria-pressed:bg-[#9275E8]/20 aria-pressed:border-[#9275E8] cursor-pointer"
            >
              {item.thumbnailUrl ? (
                <img src={item.thumbnailUrl} alt="" draggable={false} className="size-full object-contain" />
              ) : (
                item.name
              )}
              {item.assetQuality === 'temporary_dev' && (
                <span className="absolute bottom-1 rounded bg-[#151621]/90 px-1.5 text-[10px] text-[#D3C9F7]">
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
  const { clip, playing, fraction } = useMotion();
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
      className="shrink-0 h-full overflow-y-auto border-l border-[#30333E] bg-[#171920] p-3 space-y-3"
    >
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9296A5]">
          Animations · Alex v2
        </span>
        <button
          type="button"
          disabled={!clip}
          onClick={() => useMotion.setState({ playing: !playing })}
          className="px-2 py-0.5 rounded border border-[#30333E] bg-[#1D2029] text-[11px] text-[#F1F1F5] hover:border-[#9275E8] disabled:opacity-40 cursor-pointer"
        >
          {playing ? 'Pause' : 'Play'}
        </button>
      </div>

      <div className="space-y-1.5">
        {clips.map(([id, label, desc]) => (
          <button
            key={label}
            type="button"
            aria-pressed={clip === id}
            data-testid={`anim-clip-${label.toLowerCase()}`}
            onClick={() =>
              useMotion.setState({ clip: id, playing: Boolean(id), fraction: 0, seek: 0 })
            }
            className="block w-full rounded-lg border border-[#30333E] bg-[#1D2029] px-3 py-2 text-left hover:border-[#9275E8] aria-pressed:border-[#9275E8] aria-pressed:bg-[#9275E8]/20 cursor-pointer"
          >
            <div className="text-xs font-medium text-[#F1F1F5]">{label}</div>
            <div className="text-[10px] text-[#9296A5]">{desc}</div>
          </button>
        ))}
      </div>

      <div className="pt-2 border-t border-[#30333E] space-y-1">
        <div className="flex justify-between text-[10px] text-[#9296A5]">
          <span>Timeline</span>
          <span>{Math.round(fraction * 100)}%</span>
        </div>
        <input
          type="range"
          aria-label="Inspector animation timeline"
          className="w-full studio-slider"
          disabled={!clip}
          min={0}
          max={1}
          step={0.001}
          value={fraction}
          onChange={(e) =>
            useMotion.setState({ seek: Number(e.target.value), playing: false })
          }
        />
      </div>
    </aside>
  );
};

export const PropertiesInspector: React.FC<PropertiesInspectorProps> = ({ width }) => {
  const selectedCategory = useCreatorStore((s) => s.selectedCategory);
  const config = useCreatorStore((s) => s.config);
  const capabilities = useCreatorStore((s) => s.capabilities);

  const cast = identify(config.body.assetId);
  const sharedWardrobe = import.meta.env.DEV &&
    (cast || ['body_male_alex_v2','body_female_anya_v2'].includes(config.body.assetId)) &&
    (selectedCategory === 'hair' || selectedCategory === 'eyes' || selectedCategory === 'upperClothing' || selectedCategory === 'lowerClothing' ||
     selectedCategory === 'accessories' || selectedCategory === 'footwear')
      ? <React.Suspense fallback={<p>Loading wardrobe…</p>}>
          <SharedWardrobe key={selectedCategory} section={selectedCategory} />
        </React.Suspense>
      : null;
  const setCastTint = useCreatorStore(s=>s.setCastTint);
  const [pieceStatus,setPieceStatus] = React.useState('');
  const toggleCastSlot = useCreatorStore(s=>s.toggleCastSlot);
  const setTwinTails = useCreatorStore((s) => s.setTwinTails);
  const setGender = useCreatorStore((s) => s.setGender);
  const setBodyPreset = useCreatorStore((s) => s.setBodyPreset);
  const setHeight = useCreatorStore((s) => s.setHeight);
  const setMorph = useCreatorStore((s) => s.setMorph);
  const resetMorph = useCreatorStore((s) => s.resetMorph);
  const setProportion = useCreatorStore((s) => s.setProportion);
  const resetProportion = useCreatorStore((s) => s.resetProportion);
  const setSkinTone = useCreatorStore((s) => s.setSkinTone);

  const categoryMeta = CUSTOMIZATION_CATEGORIES.find((c) => c.id === selectedCategory);

  const loadNewConfig = useCreatorStore((s) => s.loadNewConfig);
  const switchAlex = (preview: boolean) => {
    if (preview) {
      loadNewConfig(migrateMaleBodyV1ToV2(config).config);
    } else {
      const original = structuredClone(config);
      original.body.assetId = 'body_male_alex';
      original.body.assetVersion = '1.0.0';
      delete original.body.morphs.neckThickness;
      original.slots.upperClothing = alexShirtForVersion(config.slots.upperClothing?.assetId, false, config.body.preset);
      original.slots.lowerClothing = config.slots.lowerClothing?.assetId === 'alex_trousers_v2'
        ? { assetId: 'alex_trousers', assetVersion: '1.0.0' } : null;
      loadNewConfig(original);
    }
  };

  const handleGenderChange = async (gender: 'male' | 'female') => {
    try {
      const runtime = await getCreatorRuntime();
      const bodies = runtime.registry.listAvailableByCategory('body', gender);
      const preferred =
        gender === 'female'
          ? bodies.find((b) => b.id === 'body_female_anya_v2') ?? bodies[0]
          : bodies[0];
      setGender(gender, preferred?.id, preferred?.version);
    } catch {
      setGender(gender);
    }
  };

  const handlePresetChange = async (presetId: (typeof config.body.preset)) => {
    try {
      const runtime = await getCreatorRuntime();
      const bodies = runtime.registry.listAvailableByCategory('body', config.gender);
      const body =
        (config.gender === 'female' && !cast
          ? bodies.find((b) => b.id === 'body_female_anya_v2' && b.compatibleBodyPresets.includes(presetId))
          : bodies.find((b) => b.id === config.body.assetId && b.compatibleBodyPresets.includes(presetId))) ?? runtime.registry.getBodyAssetForPreset(config.gender, presetId);
      const ref = config.slots.upperClothing;
      const shirt = ref && runtime.registry.getById(ref.assetId, ref.assetVersion);
      const resetShirt = !!shirt && !runtime.registry.isCompatibleWithPreset(shirt, presetId);
      setBodyPreset(presetId, body?.id, body?.version, resetShirt);
    } catch {
      setBodyPreset(presetId);
    }
  };

  if (selectedCategory === 'eyes') {
    const supported = cast || /^body_(male_alex|female_anya)(_v2)?$/.test(config.body.assetId);
    const styles = cast === 'Sakura' ? (['original', 'emerald', 'sakuraJade'] as const)
      : cast ? (['original', 'emerald'] as const)
      : config.gender === 'female' ? (['original', 'azure', 'sage', 'emerald'] as const)
      : (['original', 'azure', 'sage'] as const);
    const current = config.slots.eyes ? null : config.appearance.eyeStyle ?? 'original';
    return (
      <aside style={{ width }} className="shrink-0 h-full overflow-y-auto p-3 space-y-2 border-l border-[#30333E] bg-[#171920]">
        {sharedWardrobe}
        <h2 className="text-xs font-semibold text-[#9296A5] uppercase">Eye styles</h2>
        {cast === 'Sakura' && current === 'sakuraJade' && (
          <div className="space-y-2 text-xs text-[#ddd]">
            {([['iris','Iris size',.75,1.2],['pupil','Pupil size',.5,1.5],['lashes','Lash length',0,1.4],['lids','Lid opening',.65,1.1],['horizontal','Gaze horizontally',-1,1],['vertical','Gaze vertically',-1,1]] as const).map(([key,label,min,max]) => (
              <label key={key} className="block">{label}
                <input type="range" className="block w-full accent-[#9275E8]" min={min} max={max} step={.01}
                  value={config.appearance.sakuraEyes?.[key] ?? (min < 0 ? 0 : 1)}
                  onChange={e => loadNewConfig({...config, appearance: {...config.appearance, sakuraEyes: {...config.appearance.sakuraEyes, [key]: Number(e.target.value)}}})}/>
              </label>
            ))}
            <button type="button" onClick={() => loadNewConfig({...config, appearance: {...config.appearance, sakuraEyes: {}}})}>Reset eye details</button>
          </div>
        )}
        {supported ? styles.map((style) => (
          <button key={style} type="button" aria-pressed={current === style}
            onClick={() => current !== style && loadNewConfig({
              ...config, slots: {...config.slots, eyes:null}, appearance: { ...config.appearance, eyeStyle: style },
            })}
            className="flex items-center gap-3 w-full p-3 text-left text-xs rounded-lg border border-[#30333E] text-[#F1F1F5] hover:border-[#9275E8] aria-pressed:border-[#9275E8] aria-pressed:bg-[#9275E8]/20 cursor-pointer">
            {style === 'azure' && (
              <svg aria-hidden="true" width="48" height="32" viewBox="0 0 48 32">
                <path fill="white" stroke="#10121a" d="M2 10Q34 -12 46 25L13 29Z" />
                <circle cx="26" cy="14" r="11" fill="#174571" stroke="#060d19" strokeWidth="2" />
                <path d="M19 15Q26 28 33 15" fill="none" stroke="#6495bf" strokeWidth="4" />
                <circle cx="26" cy="14" r="2" fill="#030911" />
                <circle cx="20" cy="10" r="2" fill="white" />
              </svg>
            )}
            {style === 'sage' && (
              <svg aria-hidden="true" width="48" height="32" viewBox="0 0 48 32">
                <path fill="#eeeaea" stroke="#201d1e" d="M5 9Q32 0 47 23Q12 34 5 9Z" />
                <circle cx="26" cy="17" r="10" fill="#8ea894" stroke="#20372a" />
                <circle cx="26" cy="17" r="2.7" fill="#191918" />
                <circle cx="28" cy="15" r=".8" fill="white" />
                <path fill="#201d1e" d="M0 5Q5 7 10 5Q36 0 47 23Q33 2 7 10L10 19Z" />
              </svg>
            )}
            {style === 'emerald' && (
              <svg aria-hidden="true" width="48" height="32" viewBox="0 0 48 32">
                <path fill="white" stroke="black" d="M5 11Q29 -4 46 25Q8 35 5 11Z"/>
                <circle cx="25" cy="16" r="10" fill="#32835e" stroke="black"/>
                <path d="M18 16Q25 30 32 16" fill="none" stroke="#71d58a" strokeWidth="4"/>
                <circle cx="25" cy="16" r="2.5"/><circle cx="20" cy="12" r="2" fill="white"/>
                <circle cx="30" cy="20" r="1.3" fill="white"/>
                <path d="M1 8L9 9L5 4L14 7L11 2L20 5Q38 3 46 25Q28 0 6 13L8 21Z"/>
              </svg>
            )}
            {style === 'sakuraJade' && (
              <svg aria-hidden="true" width="48" height="32" viewBox="0 0 48 32">
                <path fill="#faf8f7" stroke="black" d="M5 10Q31 -5 46 25Q9 34 5 10Z"/>
                <circle cx="24" cy="16" r="10" fill="#327455" stroke="black"/>
                <path d="M17 16Q24 30 31 16" fill="none" stroke="#77d493" strokeWidth="4"/>
                <circle cx="24" cy="16" r="2.4"/><circle cx="19" cy="12" r="2" fill="white"/>
                <circle cx="30" cy="20" r="1.3" fill="white"/>
                <path d="M1 8L8 8L4 4L13 6L10 2L18 5Q37 1 46 25Q33 0 6 12L8 21Z"/>
              </svg>
            )}
            {style === 'sakuraJade' ? 'Sakura Jade' : style === 'emerald' ? 'Emerald' : style === 'sage' ? 'Sage'  : style === 'azure' ? 'Azure' : 'Original'}
            <span className="ml-auto text-xs text-[#C4B6EB]">
              {current === style ? 'Equipped' : 'Equip'}
            </span>
          </button>
        )) : <p className="text-xs text-[#9296A5]">Eye styles are available for Alex and Anya.</p>}
      </aside>
    );
  }

  if(selectedCategory==='face')return <HeadPanel width={width}/>;
  if (cast && (Object.hasOwn(wardrobe,selectedCategory) || selectedCategory==='accessories')) {
    return (
      <aside style={{width}} className="shrink-0 h-full overflow-auto p-4 space-y-3 border-l border-[#30333E] bg-[#171920]">
        {sharedWardrobe}
        <h2>{cast} · Outfit</h2>
        <p className="text-xs text-[#c4b6eb]">Experimental fit · reconstructed body</p>
        {(Object.keys(wardrobe) as WardrobeSlot[]).map(slot => (
          <button key={slot} data-testid={'toggle-cast-'+slot} aria-pressed={!!config.slots[slot]}
            onClick={()=>toggleCastSlot(slot)}
            className="flex justify-between w-full text-sm p-3 border border-[#403a51] rounded-lg cursor-pointer aria-pressed:bg-[#493872]">
            <span>{wardrobe[slot]}</span><span>{config.slots[slot] ? 'Remove' : 'Equip'}</span>
          </button>
        ))}
        {cast==='Sakura' && config.slots.hair?.assetId===nativeId('Sakura','hair') && <BobPanel />}
        {accessories(cast).map(slot=>{
          const active = config.slots.accessories.some(item=>item.assetId===nativeId(cast,slot));
          return <button key={slot} aria-pressed={active} onClick={()=>toggleCastSlot(slot)}
            className="flex justify-between w-full text-sm p-3 border border-[#403a51] rounded-lg cursor-pointer aria-pressed:bg-[#493872]">
            <span>{cast==='Sakura' && slot==='protector' ? 'Headband' : extras[slot]}</span><span>{active ? 'Remove' : 'Equip'}</span>
          </button>;
        })}
        {cast==='Kakashi' && <small>Reconstructed nose and mouth under the mask</small>}
        <button className="p-2 text-sm cursor-pointer" onClick={()=>toggleCastSlot('clear')}>Body only</button>
        <button className="p-2 text-sm cursor-pointer" onClick={()=>toggleCastSlot('restore')}>Restore outfit</button>
        <h3 className="text-sm">Tint and individual GLB export</h3>
        {([...Object.keys(wardrobe) as WardrobeSlot[],...accessories(cast)]).map(slot=>{
          const id=nativeId(cast,slot);
          const ref=isExtra(slot)
            ? config.slots.accessories.find(item=>item.assetId===id) : config.slots[slot];
          if (ref?.assetId !== id) return null;
          const label={...wardrobe,...extras}[slot];
          return <div key={id} className="flex items-center justify-between gap-2 text-xs">
            <label className="flex items-center gap-2">
              <input type="color" className="w-7" aria-label={label+' tint'} value={ref.tint??'#ffffff'}
                onChange={e=>setCastTint(id,e.target.value)} />{label}
            </label>
            <button type="button" className="cursor-pointer text-[#C7ADFF]" onClick={async()=>{
              setPieceStatus('Exporting '+label);
              try {
                const {downloadPart}=await import('../animeModels/partExport');
                await downloadPart(id);
                setPieceStatus(label+' exported');
              } catch(error){setPieceStatus(String(error));}
            }}>Export</button>
          </div>;
        })}
        <button type="button" className="text-sm text-[#C7ADFF] cursor-pointer" onClick={async()=>{
          setPieceStatus('Preparing neutral reference rig');
          try {
            const {downloadPart}=await import('../animeModels/partExport');
            await downloadPart('',true);
            setPieceStatus('Exported in v1 bind pose');
          } catch(error){setPieceStatus(String(error));}
        }}>Export StyleGuard reference GLB</button>
        <p className="text-xs">Uses the v1 rest skeleton without Studio height, pose or animation. Keeps sculpted geometry and morphs.</p>
        <small role="status">{pieceStatus}</small>
      </aside>
    );
  }

  if (
    (selectedCategory === 'upperClothing' || selectedCategory === 'lowerClothing') &&
    (config.gender === 'male' || config.body.assetId === 'body_female_anya_v2')
  ) {
    return (
      <aside style={{ width }} className="shrink-0 h-full overflow-y-auto border-l border-[#30333E] bg-[#171920]">
        {sharedWardrobe && <div className="p-4">{sharedWardrobe}</div>}
        <ClothingPicker key={selectedCategory} category={selectedCategory} />
      </aside>
    );
  }

  if (selectedCategory === 'hair' && config.body.assetId === 'body_female_anya_v2') {
    const twins = config.slots.hair?.assetId === 'anya_low_twins';
    return (
      <aside style={{ width }} className="shrink-0 h-full overflow-y-auto p-3 space-y-2 border-l border-[#30333E] bg-[#171920]">
        {sharedWardrobe}
        <h2 className="text-xs font-semibold text-[#9296A5] uppercase">Anya · Hair</h2>
        {['Layered bob', 'Violet low twin tails'].map((name, i) => (
          <button key={name} type="button" aria-pressed={i ? twins : !config.slots.hair && !config.sharedLook?.bareHair}
            data-testid={i ? 'anya_low_twins' : 'anya_bob'}
            onClick={() => setTwinTails(Boolean(i))}
            className="block w-full p-3 text-left text-xs rounded-lg border border-[#30333E] text-[#F1F1F5] hover:border-[#9275E8] aria-pressed:border-[#9275E8] aria-pressed:bg-[#9275E8]/20 cursor-pointer">
            {name}
          </button>
        ))}
      </aside>
    );
  }

  if (sharedWardrobe) return (
    <aside style={{width}} className="shrink-0 h-full overflow-y-auto border-l border-[#30333E] bg-[#171920] p-4">
      {sharedWardrobe}
    </aside>
  );

  if (selectedCategory === 'animations' && config.body.assetId === 'body_male_alex_v2') {
    return <AnimationInspector width={width} />;
  }

  if (selectedCategory !== 'body') {
    return (
      <aside
        style={{ width }}
        className="shrink-0 h-full border-l border-[#30333E] bg-[#171920] flex flex-col overflow-hidden"
      >
        <div className="px-3 py-2 border-b border-[#30333E] flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9296A5]">
            Inspector — {categoryMeta?.label ?? selectedCategory}
          </span>
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#1D2029] border border-[#30333E] text-[#9296A5]">
            Phase {categoryMeta?.phase ?? 2}
          </span>
        </div>

        <div
          data-testid="future-category-empty-state"
          className="p-4 flex-1 flex flex-col justify-center items-center text-center gap-3"
        >
          <div className="w-10 h-10 rounded border border-[#30333E] bg-[#1D2029] flex items-center justify-center">
            <Lock className="w-4 h-4 text-[#9275E8]" />
          </div>
          <div className="space-y-1 max-w-[240px]">
            <h3 className="text-xs font-semibold text-[#F1F1F5]">
              {categoryMeta?.label} Library Pending (Phase {categoryMeta?.phase})
            </h3>
            <p className="text-[11px] leading-relaxed text-[#9296A5]">
              {categoryMeta?.summary}
            </p>
          </div>
          <div className="w-full rounded border border-[#30333E] bg-[#1D2029] p-3 text-left space-y-1.5 text-[11px] text-[#9296A5]">
            <div className="font-medium text-[#F1F1F5] flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-[#9275E8]" /> Architecture Ready
            </div>
            <p>
              No registered <code className="text-[#B5A2F4]">{selectedCategory}</code> GLB assets
              are available in <code className="text-[#B5A2F4]">assets/registry.json</code> yet.
            </p>
            <p>
              Controls remain disabled until compatible <code className="text-[#B5A2F4]">humanoid_v1</code>{' '}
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
      className="shrink-0 h-full border-l border-[#30333E] bg-[#171920] flex flex-col overflow-hidden"
    >
      <div className="px-3 py-2.5 border-b border-[#30333E] flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9296A5]">
          Base Body
        </span>
        <span className="text-[10px] font-mono text-[#B5A2F4]">
          {config.rig.version}
        </span>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {/* Gender Selection */}
        <section className="space-y-1.5">
          <div className="grid grid-cols-2 gap-1.5 bg-[#101116] p-1 rounded border border-[#30333E]">
            {(['male', 'female'] as const).map((g) => (
              <button
                key={g}
                type="button"
                data-testid={`gender-${g}`}
                onClick={() => handleGenderChange(g)}
                className={`py-1.5 rounded text-xs font-medium transition-colors cursor-pointer capitalize ${
                  config.gender === g
                    ? 'bg-[#9275E8]/28 text-[#F1F1F5] border border-[#9275E8]/70'
                    : 'text-[#9296A5] hover:text-[#F1F1F5] border border-transparent'
                }`}
              >
                {g}
              </button>
            ))}
          </div>
        </section>

        {import.meta.env.DEV && ['body_male_alex', 'body_male_alex_v2'].includes(config.body.assetId) && (
          <label className="block space-y-1.5 text-xs text-[#9296A5]">
            <span>Alex body version</span>
            <select
              className="block w-full rounded border border-[#30333E] bg-[#1D2029] p-2 text-[#F1F1F5]"
              value={config.body.assetId}
              onChange={(event) => switchAlex(event.target.value === 'body_male_alex_v2')}
            >
              <option value="body_male_alex_v2">Alex v2 · Local preview</option>
              <option value="body_male_alex">Alex v1 · Original wardrobe</option>
            </select>
            <span className="block text-[11px]">Alex v2 clothing is in preview. The plaid overshirt requires Lean.</span>
          </label>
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
                      ? 'bg-[#9275E8]/22 border-[#9275E8] text-[#F1F1F5]'
                      : 'bg-[#1D2029] border-[#30333E] text-[#F1F1F5]/90 hover:border-[#9275E8]/50'
                  }`}
                >
                  <span className="text-xs font-medium">{preset.name}</span>
                  {active && (
                    <span className="text-[10px] text-[#B5A2F4] font-normal">Active</span>
                  )}
                </button>
              );
            })}
          </div>
          {currentPreset && (
            <p className="text-[11px] text-[#9296A5] leading-snug pt-0.5">
              {currentPreset.description}
            </p>
          )}
        </section>

        {/* Height (shown in cm and m directly below presets) */}
        <section className="space-y-1.5 border-t border-[#30333E] pt-3">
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
        <section className="space-y-1.5 border-t border-[#30333E] pt-3">
          <div className="flex items-center justify-between">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#9296A5]">
              Body Morphs
            </h3>
            <span className="text-[10px] text-[#9296A5]">
              {capabilities ? `${capabilities.supportedMorphs.length}/${morphDefinitions.length} supported` : 'Inspecting...'}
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
        <section className="space-y-1.5 border-t border-[#30333E] pt-3">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#9296A5]">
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

        {/* Skin Tone */}
        <section className="space-y-2 border-t border-[#30333E] pt-3">
          <div className="flex items-center justify-between">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#9296A5]">
              Skin Tone
            </h3>
            <span className="font-mono text-[10px] text-[#9296A5]">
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
                      ? 'border-[#9275E8] scale-110'
                      : 'border-[#30333E] hover:border-[#9296A5]'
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
              className="w-7 h-6 bg-transparent border border-[#30333E] rounded cursor-pointer"
            />
          </div>
        </section>

        {/* Technical Asset Info */}
        <section
          data-testid="technical-asset-info"
          className="space-y-2 border-t border-[#30333E] pt-3 pb-2"
        >
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#9296A5]">
            Technical Asset Info
          </h3>

          {capabilities ? (
            <div className="rounded border border-[#30333E] bg-[#1D2029] p-2.5 space-y-2 text-[11px]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[#F1F1F5] truncate">
                  {capabilities.assetId}
                </span>
                <span className="font-mono text-[10px] text-[#9296A5]">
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

              <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[10px] text-[#9296A5]">
                <div>
                  Rig: <span className="text-[#F1F1F5] font-mono">{config.rig.version}</span>
                </div>
                <div>
                  Bones: <span className="text-[#F1F1F5] font-mono">{capabilities.boneCount}</span>
                </div>
                <div>
                  Tris:{' '}
                  <span className="text-[#F1F1F5] font-mono">
                    {capabilities.triangleCount.toLocaleString()}
                  </span>
                </div>
                <div>
                  Meshes: <span className="text-[#F1F1F5] font-mono">{capabilities.meshCount}</span>
                </div>
              </div>

              <div className="text-[10px] text-[#9296A5]">
                <div>
                  Discovered Morphs:{' '}
                  <span className="text-[#B5A2F4] font-mono">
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
            <div className="text-[11px] text-[#9296A5]">Inspecting loaded asset...</div>
          )}
        </section>
      </div>
    </aside>
  );
};

const SharedWardrobe = React.lazy(() => import('./SharedLibrary').then(m => ({default: m.SharedLibrary})));
