import {HairlineControls} from './HairlineControls';
import { HairLibrary } from './HairLibrary';
import { HairLockControls } from './HairLockControls';
import React from 'react';
import { Dices, Undo2 } from 'lucide-react';
import { regeneratePhotoHair, importHairBlueprint, applyUniversalHairControl, universalHairPresets } from '@character-studio/character-assembler';
import {
  universalHairDesignSchema,
  hairControls,
  hairFlows,
  hairFringes,
  hairPresets,
  hairStyles,
  isNeutralAuthoredHairEdit,
  neutralAuthoredHairEdit,
  restyleHair,
  type AuthoredHairEdit,
  type HairControl,
  type HairDesign,
} from '@character-studio/shared-types';
import { useCreatorStore } from '../store/useCreatorStore';
import { getActiveCharacterInstance } from '../runtime/runtimeBridge';
import { applyCanonicalHairShaderToTree } from '../runtime/hairInk';
import { HairReconstructionInspector } from './HairReconstructionInspector';

const chip =
  'rounded-lg border border-[#39334b] bg-[#191622] px-2 py-1.5 text-[11px] text-[#E7E2F6] cursor-pointer hover:border-violet-400 aria-pressed:border-violet-400 aria-pressed:bg-violet-500/20 focus-visible:outline-2 focus-visible:outline-[#B4A2FF]';
const fringeLabels: Record<(typeof hairFringes)[number], string> = {
  none: 'None', spikes: 'Spikes', swept: 'Swept', curtain: 'Curtain', blunt: 'Blunt', parted: 'Parted',
};
const flowLabels: Record<(typeof hairFlows)[number], string> = {
  down: 'Down', forward: 'Forward', backward: 'Backward', sideways: 'Sideways',
};
const colors = [['baseColor', 'Base'], ['tipColor', 'Tips'], ['accentColor', 'Accent']] as const;
const groups = ['Length', 'Shape', 'Curl', 'Color', 'Advanced'] as const;
const controlDefaults: Partial<Record<HairControl, number>> = {
  stiffness: 0.45,
  gravity: 0.65,
  thickness: 1,
  taper: 0.75,
  layering: 0.5,
};

const universalLabels: Record<string, string> = {
  gaby: 'Gaby (V2)',
  shortSpiky: 'Short Spiky',
  mediumLayered: 'Medium Layered',
  longStraight: 'Long Straight',
  longWavy: 'Long Wavy',
  highPonytail: 'High Ponytail',
  twinTails: 'Twin Tails',
  compactBun: 'Compact Bun',
  classicBraid: 'Classic Braid',
};

const authoredSliders: { key: Exclude<keyof AuthoredHairEdit, 'flow' | 'tintColor'>; label: string; min: number; max: number; step: number; group: 'Length' | 'Shape' | 'Physics' }[] = [
  { key: 'frontLength', label: 'Front length', min: -0.8, max: 2, step: 0.05, group: 'Length' },
  { key: 'sideLength', label: 'Side length', min: -0.8, max: 2, step: 0.05, group: 'Length' },
  { key: 'backLength', label: 'Back length', min: -0.8, max: 2, step: 0.05, group: 'Length' },
  { key: 'volume', label: 'Volume', min: -0.4, max: 1.2, step: 0.04, group: 'Shape' },
  { key: 'thickness', label: 'Thickness', min: 0.5, max: 2, step: 0.05, group: 'Shape' },
  { key: 'taper', label: 'Taper', min: -0.5, max: 1, step: 0.04, group: 'Shape' },
  { key: 'stiffness', label: 'Stiffness', min: 0, max: 1, step: 0.02, group: 'Physics' },
  { key: 'gravity', label: 'Gravity influence', min: 0, max: 1, step: 0.02, group: 'Physics' },
];

export const HairDesigner: React.FC = () => {
  const design = useCreatorStore((s) => s.config.appearance.hairDesign);
  const universal = useCreatorStore((s) => s.config.appearance.universalHairDesign);
  const authoredEdit = useCreatorStore((s) => s.config.appearance.authoredHairEdit);
  const setDesign = useCreatorStore((s) => s.setHairDesign);
  const setUniversal = useCreatorStore((s) => s.setUniversalHairDesign);
  const setAuthoredEdit = useCreatorStore((s) => s.setAuthoredHairEdit);
  const setHair = useCreatorStore((s) => s.setHair);
  const activeHairSlot = useCreatorStore((s) => s.config.slots.hair?.assetId);
  const [loadError, setLoadError] = React.useState('');
  async function loadBlueprint(file: File) {
    try {
      if (file.size > 2_000_000) throw new Error('Choose a hair blueprint under 2 MB.');
      const text=await file.text(), data=JSON.parse(text);
      const parsed = universalHairDesignSchema.safeParse(data?.schemaVersion!==undefined?importHairBlueprint(text).blueprint:data);
      if (!parsed.success || new Set(parsed.data.locks.map(l=>l.id)).size !== parsed.data.locks.length)
        throw new Error('Choose a Universal Hair V2 blueprint with distinct lock IDs.');
      setUniversal(parsed.data, 'import:'+Date.now());
      setLoadError('');
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Could not read this hair blueprint.');
    }
  }
  const [universalScope, setUniversalScope] = React.useState<'all' | 'frontFringe' | 'leftSide' | 'rightSide' | 'upperRear' | 'bundle'>('all');
  const [glintIntensity, setGlintIntensity] = React.useState<number>(0.35);
  const [layerDefinition, setLayerDefinition] = React.useState<number>(0.14);
  const updateCanonicalShader = (nextGlint: number, nextLayer: number) => {
    setGlintIntensity(nextGlint);
    setLayerDefinition(nextLayer);
    const active = getActiveCharacterInstance();
    if (active) applyCanonicalHairShaderToTree(active.object3D, { glintIntensity: nextGlint, layerDefinition: nextLayer });
  };
  const edit = (patch: Partial<HairDesign>, key: string) => design && setDesign({ ...design, ...patch }, key);
  const editAuthored = (patch: Partial<AuthoredHairEdit>, key: string) => {
    const next = { ...neutralAuthoredHairEdit, ...authoredEdit, ...patch };
    setAuthoredEdit(isNeutralAuthoredHairEdit(next) ? null : next, key);
  };
  const tied = design?.style === 'ponytail' || design?.style === 'twinTails';
  const relevant = (key: HairControl) => {
    if (key === 'tieHeight') return tied;
    if (key === 'curlPitch' || key === 'curlStart') return !!design && design.curlRadius > 0;
    if (design?.style === 'custom') return key === 'tipBlend' || key === 'shade';
    return true;
  };

  return (
    <section aria-label="Design your own hair" className="mt-4 space-y-3 border-t border-[#2A2638] pt-3 text-xs text-[#E7E2F6]">
      {!design && !universal && (
        <div className="space-y-2 pb-2 border-b border-white/10">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[#A19CB5]">Customize current hair</h3>
            {authoredEdit && (
              <button type="button" data-testid="hair-authored-restore" onClick={() => setAuthoredEdit(null, 'restore')}
                className="flex items-center gap-1 text-[11px] text-[#BDB9CC] hover:text-white cursor-pointer">
                <Undo2 className="size-3" /> Restore Original
              </button>
            )}
          </div>
          {(['Length', 'Shape', 'Physics'] as const).map((grp) => (
            <details key={grp} open={grp === 'Length' || grp === 'Shape'} className="border-t border-white/10 pt-2">
              <summary className="cursor-pointer font-medium">{grp}</summary>
              {grp === 'Physics' && (
                <div role="group" aria-label="Flow direction" className="mt-2 flex flex-wrap gap-1">
                  {hairFlows.map((flow) => (
                    <button key={flow} type="button" className={chip} data-testid={'hair-authored-flow-' + flow}
                      aria-pressed={(authoredEdit?.flow ?? 'down') === flow} onClick={() => editAuthored({ flow }, 'flow:' + flow)}>
                      {flowLabels[flow]}
                    </button>
                  ))}
                </div>
              )}
              {authoredSliders.filter((s) => s.group === grp).map((s) => {
                const val = authoredEdit?.[s.key] ?? neutralAuthoredHairEdit[s.key];
                return (
                  <label key={s.key} className="mt-2 block">
                    <span className="flex justify-between text-[11px]">
                      {s.label}
                      <span className="tabular-nums text-[#A19CB5]">{val.toFixed(2)}</span>
                    </span>
                    <input type="range" data-testid={'hair-authored-' + s.key} min={s.min} max={s.max} step={s.step} value={val}
                      onChange={(e) => editAuthored({ [s.key]: e.target.valueAsNumber }, s.key)} className="block w-full accent-violet-400" />
                  </label>
                );
              })}
            </details>
          ))}
          <label className="block pt-1 text-[11px] text-[#BDB9CC]">
            Tint color
            <input type="color" data-testid="hair-authored-tint" value={authoredEdit?.tintColor ?? '#483444'}
              onChange={(e) => editAuthored({ tintColor: e.target.value }, 'tintColor')}
              className="mt-1 block h-7 w-full rounded border border-[#39334b] bg-transparent cursor-pointer" />
          </label>
          <details className="rounded-lg border border-[#2A2638] bg-[#161320] px-2.5 py-1.5">
            <summary className="cursor-pointer text-[11px] font-medium text-[#BDB9CC]">Canonical shading</summary>
            <div className="mt-2 space-y-2 pb-1">
              <label className="block text-[11px] text-[#BDB9CC]">
                Glint intensity · {Math.round(glintIntensity * 100)}%
                <input type="range" data-testid="hair-canonical-glint" min={0} max={1.5} step={0.05}
                  value={glintIntensity}
                  onChange={(e) => updateCanonicalShader(+e.target.value, layerDefinition)}
                  className="mt-1 block w-full accent-violet-400" />
              </label>
              <label className="block text-[11px] text-[#BDB9CC]">
                Layer definition · {Math.round(layerDefinition * 100)}%
                <input type="range" data-testid="hair-canonical-layer" min={0} max={0.5} step={0.02}
                  value={layerDefinition}
                  onChange={(e) => updateCanonicalShader(glintIntensity, +e.target.value)}
                  className="mt-1 block w-full accent-violet-400" />
              </label>
            </div>
          </details>
        </div>
      )}
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-[#A19CB5]">{universal?.reconstruction?'Universal Hair · Solver V3':'Universal Hair V2'}</h3>
        {universal && (
          <button type="button" data-testid="hair-universal-remove" onClick={() => setUniversal(null, 'remove')}
            className="flex items-center gap-1 text-[11px] text-[#BDB9CC] hover:text-white cursor-pointer">
            <Undo2 className="size-3" /> Back to styles
          </button>
        )}
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        {universal?.construction?.observations.length && !universal.reconstruction ?
          <button type="button" data-testid="hair-regenerate" className={chip+' col-span-2'}
            onClick={()=>setUniversal(regeneratePhotoHair(universal,crypto.randomUUID()),'regenerate')}>
            Regenerate from reference
          </button> : null}
        <label className={chip+' col-span-2 cursor-pointer text-center'}>
          Open hair blueprint
          <input className="sr-only" data-testid="hair-open-blueprint" type="file" accept=".json,application/json"
            onChange={e => {
              const file=e.target.files?.[0];
              e.target.value='';
              if (file) void loadBlueprint(file);
            }}/>
        </label>
        {loadError && <p role="alert" className="col-span-2">{loadError}</p>}
        <HairLibrary/>
        {universal && !universal.transfer && <HairlineControls design={universal} />}
        {universal && <HairLockControls design={universal} />}
        <button key="hair_gaby_half_tied_v1" type="button" data-testid="hair-equip-gaby-half-tied" className={chip}
          aria-pressed={!design && !universal && activeHairSlot === 'hair_gaby_half_tied_v1'}
          onClick={() => setHair({ id: 'hair_gaby_half_tied_v1', version: '1.0.0' })}>
          Gaby Half-Tied
        </button>
        <button key="gaby_hybrid_v1" type="button" data-testid="hair-equip-gaby-hybrid" className={chip}
          aria-pressed={!design && !universal && activeHairSlot === 'gaby_hybrid_v1'}
          onClick={() => setHair({ id: 'gaby_hybrid_v1', version: '1.0.0' })}>
          Gaby (Alex + Anya)
        </button>
        <button key="luffy_template_v1" type="button" data-testid="hair-equip-luffy-template" className={chip}
          aria-pressed={!design && !universal && activeHairSlot === 'luffy_template_v1'}
          onClick={() => setHair({ id: 'luffy_template_v1', version: '1.0.0' })}>
          Luffy (Template)
        </button>
        {Object.entries(universalHairPresets).map(([id, make]) => {
          const active = universal?.id === make().id;
          return (
            <button key={id} type="button" data-testid={'hair-universal-' + id} className={chip}
              aria-pressed={active} onClick={() => setUniversal(make(), 'preset:' + id)}>
              {universalLabels[id] ?? id}
            </button>
          );
        })}
      </div>
      {universal && (
        <div className="space-y-2">
          <div className="flex gap-2">
            {(['baseColor', 'tipColor', 'rootColor'] as const).map((key) => (
              <label key={key} className="flex-1 text-[11px] text-[#BDB9CC]">
                {key === 'baseColor' ? 'Base' : key === 'tipColor' ? 'Tips' : 'Roots'}
                <input type="color" value={universal.material[key] ?? universal.material.baseColor}
                  onChange={(e) => setUniversal({ ...universal, material: { ...universal.material, [key]: e.target.value } }, key)}
                  className="mt-1 block h-7 w-full rounded border border-[#39334b] bg-transparent cursor-pointer" />
              </label>
            ))}
          </div>
          <label className="block text-[11px] text-[#BDB9CC]">
            Region
            <select data-testid="hair-universal-region" value={universalScope}
              onChange={(e) => setUniversalScope(e.target.value as typeof universalScope)}
              className="mt-1 block w-full rounded border border-[#39334b] bg-[#191622] px-2 py-1 text-[11px] text-[#E7E2F6]">
              <option value="all">Entire hairstyle</option>
              <option value="frontFringe">Front bangs</option>
              <option value="leftSide">Left side</option>
              <option value="rightSide">Right side</option>
              <option value="upperRear">Rear</option>
              {universal.bundles.length > 0 && <option value="bundle">Tied bundle</option>}
            </select>
          </label>
          <details open className="border-t border-white/10 pt-2">
            <summary className="cursor-pointer font-medium">Shape &amp; flow</summary>
            {universal.regions.length > 0 && (
              <>
                <label className="mt-2 block">
                  <span className="flex justify-between text-[11px]">Length</span>
                  <input type="range" data-testid="hair-u-length" min={0.04} max={0.55} step={0.01}
                    value={(universal.regions.find((r) => universalScope === 'all' || r.id === universalScope)?.length ?? 0.14)}
                    onChange={(e) => setUniversal(applyUniversalHairControl(universal, universalScope, 'length', e.target.valueAsNumber), 'u:length')}
                    className="block w-full accent-violet-400" />
                </label>
                <label className="mt-2 block">
                  <span className="flex justify-between text-[11px]">Density</span>
                  <input type="range" data-testid="hair-u-density" min={0.5} max={1.9} step={0.05}
                    value={(universal.regions.find((r) => universalScope === 'all' || r.id === universalScope)?.density ?? 1.0)}
                    onChange={(e) => setUniversal(applyUniversalHairControl(universal, universalScope, 'density', e.target.valueAsNumber), 'u:density')}
                    className="block w-full accent-violet-400" />
                </label>
                <label className="mt-2 block">
                  <span className="flex justify-between text-[11px]">Gravity</span>
                  <input type="range" data-testid="hair-u-gravity" min={0} max={1} step={0.02}
                    value={(universal.regions.find((r) => universalScope === 'all' || r.id === universalScope)?.gravity ?? 0.72)}
                    onChange={(e) => setUniversal(applyUniversalHairControl(universal, universalScope, 'gravity', e.target.valueAsNumber), 'u:gravity')}
                    className="block w-full accent-violet-400" />
                </label>
                <label className="mt-2 block">
                  <span className="flex justify-between text-[11px]">Root elevation</span>
                  <input type="range" data-testid="hair-u-lift" min={0} max={0.6} step={0.02}
                    value={(universal.regions.find((r) => universalScope === 'all' || r.id === universalScope)?.lift ?? 0.08)}
                    onChange={(e) => setUniversal(applyUniversalHairControl(universal, universalScope, 'lift', e.target.valueAsNumber), 'u:lift')}
                    className="block w-full accent-violet-400" />
                </label>
              </>
            )}
            <label className="mt-2 block">
              <span className="flex justify-between text-[11px]">Width</span>
              <input type="range" data-testid="hair-u-width" min={0.008} max={0.036} step={0.001}
                value={universalScope === 'bundle' ? (universal.bundles[0]?.lockWidthScale ?? 1) * 0.018 : (universal.regions.find((r) => universalScope === 'all' || r.id === universalScope)?.width ?? 0.018)}
                onChange={(e) => setUniversal(applyUniversalHairControl(universal, universalScope, 'width', universalScope === 'bundle' ? e.target.valueAsNumber / 0.018 : e.target.valueAsNumber), 'u:width')}
                className="block w-full accent-violet-400" />
            </label>
            <label className="mt-2 block">
              <span className="flex justify-between text-[11px]">Thickness</span>
              <input type="range" data-testid="hair-u-thickness" min={0.003} max={0.016} step={0.0005}
                value={universalScope === 'bundle' ? (universal.bundles[0]?.lockThicknessScale ?? 1) * 0.008 : (universal.regions.find((r) => universalScope === 'all' || r.id === universalScope)?.thickness ?? 0.008)}
                onChange={(e) => setUniversal(applyUniversalHairControl(universal, universalScope, 'thickness', universalScope === 'bundle' ? e.target.valueAsNumber / 0.008 : e.target.valueAsNumber), 'u:thickness')}
                className="block w-full accent-violet-400" />
            </label>
            {universal.bundles.length > 0 && (
              <label className="mt-2 block">
                <span className="flex justify-between text-[11px]">Tie height</span>
                <input type="range" data-testid="hair-u-tie-height" min={0} max={1} step={0.02}
                  value={Math.max(0, Math.min(1, ((universal.bundles[0]?.attachment.elDeg ?? 30) + 18) / 80))}
                  onChange={(e) => setUniversal(applyUniversalHairControl(universal, 'bundle', 'tieHeight', e.target.valueAsNumber), 'u:tieHeight')}
                  className="block w-full accent-violet-400" />
              </label>
            )}
          </details>
          <details className="rounded-lg border border-[#2A2638] bg-[#161320] px-2.5 py-1.5">
            <summary className="cursor-pointer text-[11px] font-medium text-[#BDB9CC]">Reference flow &amp; layering</summary>
            <div className="mt-2 space-y-2 pb-1">
              <label className="block text-[11px] text-[#BDB9CC]">
                Crown lift · {Math.round((universal.regions.find((r) => r.id === 'upperRear')?.lift ?? 0.14) * 100)}%
                <input type="range" data-testid="hair-u-crown-lift" min={0} max={0.65} step={0.02}
                  value={universal.regions.find((r) => r.id === 'upperRear')?.lift ?? 0.14}
                  onChange={(e) => setUniversal(applyUniversalHairControl(universal, 'upperRear', 'lift', e.target.valueAsNumber), 'u:crownLift')}
                  className="mt-1 block w-full accent-violet-400" />
              </label>
              <label className="block text-[11px] text-[#BDB9CC]">
                Side sweep &amp; flare · {Math.round((universal.regions.find((r) => r.id === 'leftSide')?.lift ?? 0.14) * 100)}%
                <input type="range" data-testid="hair-u-side-sweep" min={0} max={0.75} step={0.02}
                  value={universal.regions.find((r) => r.id === 'leftSide')?.lift ?? 0.14}
                  onChange={(e) => {
                    const next = applyUniversalHairControl(universal, 'leftSide', 'lift', e.target.valueAsNumber);
                    setUniversal(applyUniversalHairControl(next, 'rightSide', 'lift', e.target.valueAsNumber), 'u:sideSweep');
                  }}
                  className="mt-1 block w-full accent-violet-400" />
              </label>
              <label className="block text-[11px] text-[#BDB9CC]">
                Parting position · {((universal.partings[0]?.curve[0]?.[0] ?? 0)).toFixed(0)}°
                <input type="range" data-testid="hair-u-parting-pos" min={-35} max={35} step={1}
                  value={universal.partings[0]?.curve[0]?.[0] ?? 0}
                  onChange={(e) => {
                    const az = e.target.valueAsNumber;
                    const partings = universal.partings.length > 0
                      ? universal.partings.map((p, idx) => (idx === 0 ? { ...p, curve: p.curve.map(([, el]) => [az, el] as [number, number]) } : p))
                      : [{ id: 'main', kind: 'custom' as const, curve: [[az, 30], [az, 82]] as [number, number][], strength: 0.75, falloffDeg: 14, swirl: 0 }];
                    setUniversal({ ...universal, partings }, 'u:partingPos');
                  }}
                  className="mt-1 block w-full accent-violet-400" />
              </label>
              <label className="block text-[11px] text-[#BDB9CC]">
                Parting width · {((universal.partings[0]?.falloffDeg ?? 14)).toFixed(0)}°
                <input type="range" data-testid="hair-u-parting-width" min={4} max={32} step={1}
                  value={universal.partings[0]?.falloffDeg ?? 14}
                  onChange={(e) => {
                    const falloffDeg = e.target.valueAsNumber;
                    const partings = universal.partings.length > 0
                      ? universal.partings.map((p, idx) => (idx === 0 ? { ...p, falloffDeg } : p))
                      : [{ id: 'main', kind: 'custom' as const, curve: [[0, 30], [0, 82]] as [number, number][], strength: 0.75, falloffDeg, swirl: 0 }];
                    setUniversal({ ...universal, partings }, 'u:partingWidth');
                  }}
                  className="mt-1 block w-full accent-violet-400" />
              </label>
              <label className="block text-[11px] text-[#BDB9CC]">
                Bang width · {((universal.regions.find((r) => r.id === 'frontFringe')?.width ?? 0.018) * 1000).toFixed(1)}mm
                <input type="range" data-testid="hair-u-bang-width" min={0.008} max={0.032} step={0.001}
                  value={universal.regions.find((r) => r.id === 'frontFringe')?.width ?? 0.018}
                  onChange={(e) => setUniversal(applyUniversalHairControl(universal, 'frontFringe', 'width', e.target.valueAsNumber), 'u:bangWidth')}
                  className="mt-1 block w-full accent-violet-400" />
              </label>
              <label className="block text-[11px] text-[#BDB9CC]">
                Bang length · {((universal.regions.find((r) => r.id === 'frontFringe')?.length ?? 0.14) * 100).toFixed(0)}cm
                <input type="range" data-testid="hair-u-bang-length" min={0.06} max={0.28} step={0.01}
                  value={universal.regions.find((r) => r.id === 'frontFringe')?.length ?? 0.14}
                  onChange={(e) => setUniversal(applyUniversalHairControl(universal, 'frontFringe', 'length', e.target.valueAsNumber), 'u:bangLength')}
                  className="mt-1 block w-full accent-violet-400" />
              </label>
              <label className="block text-[11px] text-[#BDB9CC]">
                Rear layering · {Math.round((universal.regions.find((r) => r.id === 'upperRear')?.density ?? 1.0) * 100)}%
                <input type="range" data-testid="hair-u-rear-layering" min={0.5} max={1.8} step={0.05}
                  value={universal.regions.find((r) => r.id === 'upperRear')?.density ?? 1.0}
                  onChange={(e) => setUniversal(applyUniversalHairControl(universal, 'upperRear', 'density', e.target.valueAsNumber), 'u:rearLayering')}
                  className="mt-1 block w-full accent-violet-400" />
              </label>
              <label className="block text-[11px] text-[#BDB9CC]">
                Nape length · {((universal.regions.find((r) => r.id === 'upperRear')?.length ?? 0.16) * 100).toFixed(0)}cm
                <input type="range" data-testid="hair-u-nape-length" min={0.06} max={0.36} step={0.01}
                  value={universal.regions.find((r) => r.id === 'upperRear')?.length ?? 0.16}
                  onChange={(e) => setUniversal(applyUniversalHairControl(universal, 'upperRear', 'length', e.target.valueAsNumber), 'u:napeLength')}
                  className="mt-1 block w-full accent-violet-400" />
              </label>
            </div>
          </details>
        </div>
      )}
      <div className="flex items-center justify-between pt-2 border-t border-white/10">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-[#A19CB5]">Design your own</h3>
        {design && (
          <button type="button" data-testid="hair-design-remove" onClick={() => setDesign(null, 'remove')}
            className="flex items-center gap-1 text-[11px] text-[#BDB9CC] hover:text-white cursor-pointer">
            <Undo2 className="size-3" /> Back to styles
          </button>
        )}
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        {hairStyles.filter((s) => s !== 'custom' || design?.locks.length).map((style) => (
          <button key={style} type="button" data-testid={'hair-style-' + style} className={chip}
            aria-pressed={design?.style === style} onClick={() => setDesign(restyleHair(style, design), 'style:' + style)}>
            {hairPresets[style].label}
          </button>
        ))}
      </div>
      {design && (
        <>
          <div className="flex gap-2">
            {colors.map(([key, label]) => (
              <label key={key} className="flex-1 text-[11px] text-[#BDB9CC]">
                {label}
                <input type="color" data-testid={'hair-' + key} value={design[key]}
                  onChange={(e) => edit({ [key]: e.target.value }, key)}
                  className="mt-1 block h-7 w-full rounded border border-[#39334b] bg-transparent cursor-pointer" />
              </label>
            ))}
          </div>
          {design.style !== 'custom' && (
            <div className="flex items-center justify-between gap-2 text-[11px] text-[#BDB9CC]">
              <label className="flex items-center gap-1.5">
                <input type="checkbox" data-testid="hair-undercut" checked={!!design.undercutColor} className="accent-violet-400"
                  onChange={(e) => edit({ undercutColor: e.target.checked ? '#1E1A20' : undefined }, 'undercut:' + e.target.checked)} />
                Undercut
              </label>
              {design.undercutColor && (
                <input type="color" aria-label="Undercut color" data-testid="hair-undercutColor" value={design.undercutColor}
                  onChange={(e) => edit({ undercutColor: e.target.value }, 'undercutColor')}
                  className="h-7 w-16 rounded border border-[#39334b] bg-transparent cursor-pointer" />
              )}
            </div>
          )}
          {design.style !== 'custom' && (
            <div role="group" aria-label="Fringe" className="flex flex-wrap gap-1">
              {hairFringes.map((fringe) => (
                <button key={fringe} type="button" className={chip} data-testid={'hair-fringe-' + fringe}
                  aria-pressed={design.fringe === fringe} onClick={() => edit({ fringe }, 'fringe:' + fringe)}>
                  {fringeLabels[fringe]}
                </button>
              ))}
            </div>
          )}
          {groups.map((group) => {
            const keys = (Object.keys(hairControls) as HairControl[]).filter((k) => hairControls[k].group === group && relevant(k));
            if (!keys.length) return null;
            return (
              <details key={group} open={group === 'Length' || group === 'Shape'} className="border-t border-white/10 pt-2">
                <summary className="cursor-pointer font-medium">{group}</summary>
                {group === 'Advanced' && (
                  <div role="group" aria-label="Flow direction" className="mt-2 flex flex-wrap gap-1">
                    {hairFlows.map((flow) => (
                      <button key={flow} type="button" className={chip} data-testid={'hair-flow-' + flow}
                        aria-pressed={(design.flow ?? 'down') === flow} onClick={() => edit({ flow }, 'flow:' + flow)}>
                        {flowLabels[flow]}
                      </button>
                    ))}
                  </div>
                )}
                {keys.map((key) => {
                  const { label, min, max, step, unit } = hairControls[key];
                  const val = design[key] ?? controlDefaults[key] ?? min;
                  return (
                    <label key={key} className="mt-2.5 block">
                      <span className="flex justify-between text-[11px]">
                        {label}
                        <span className="tabular-nums text-[#A19CB5]">{val}{unit && ' ' + unit}</span>
                      </span>
                      <input type="range" data-testid={'hair-slider-' + key} min={min} max={max} step={step} value={val}
                        onChange={(e) => edit({ [key]: e.target.valueAsNumber }, key)} className="block w-full accent-violet-400" />
                    </label>
                  );
                })}
              </details>
            );
          })}
          {design.style !== 'custom' && (
            <button type="button" data-testid="hair-shuffle" className={chip + ' flex w-full items-center justify-center gap-1.5'}
              onClick={() => edit({ seed: Math.floor(Math.random() * 100000) }, 'seed:' + Date.now())}>
              <Dices className="size-3.5" /> Try another arrangement
            </button>
          )}
        </>
      )}
      <HairReconstructionInspector />
    </section>
  );
};
