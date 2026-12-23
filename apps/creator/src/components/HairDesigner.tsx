import React from 'react';
import { Dices, Undo2 } from 'lucide-react';
import {
  hairControls,
  hairFringes,
  hairPresets,
  hairStyles,
  restyleHair,
  type HairControl,
  type HairDesign,
} from '@character-studio/shared-types';
import { useCreatorStore } from '../store/useCreatorStore';

const chip =
  'rounded-lg border border-[#39334b] bg-[#191622] px-2 py-1.5 text-[11px] text-[#E7E2F6] cursor-pointer hover:border-violet-400 aria-pressed:border-violet-400 aria-pressed:bg-violet-500/20 focus-visible:outline-2 focus-visible:outline-[#B4A2FF]';
const fringeLabels: Record<(typeof hairFringes)[number], string> = {
  none: 'None', spikes: 'Spikes', swept: 'Swept', curtain: 'Curtain', blunt: 'Blunt',
};
const colors = [['baseColor', 'Base'], ['tipColor', 'Tips'], ['accentColor', 'Accent']] as const;
const groups = ['Length', 'Shape', 'Curl', 'Color'] as const;

export const HairDesigner: React.FC = () => {
  const design = useCreatorStore((s) => s.config.appearance.hairDesign);
  const setDesign = useCreatorStore((s) => s.setHairDesign);
  const edit = (patch: Partial<HairDesign>, key: string) => design && setDesign({ ...design, ...patch }, key);
  const tied = design?.style === 'ponytail' || design?.style === 'twinTails';
  const relevant = (key: HairControl) => {
    if (key === 'tieHeight') return tied;
    if (key === 'bulk') return design?.style === 'tousled';
    if (key === 'curlPitch' || key === 'curlStart') return !!design && design.curlRadius > 0;
    if (design?.style === 'custom') return key === 'tipBlend' || key === 'shade';
    return true;
  };

  return (
    <section aria-label="Design your own hair" className="mt-4 space-y-3 border-t border-[#2A2638] pt-3 text-xs text-[#E7E2F6]">
      <div className="flex items-center justify-between">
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
                {keys.map((key) => {
                  const { label, min, max, step, unit } = hairControls[key];
                  return (
                    <label key={key} className="mt-2.5 block">
                      <span className="flex justify-between text-[11px]">
                        {label}
                        <span className="tabular-nums text-[#A19CB5]">{design[key] ?? min}{unit && ' ' + unit}</span>
                      </span>
                      <input type="range" data-testid={'hair-slider-' + key} min={min} max={max} step={step} value={design[key] ?? min}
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
    </section>
  );
};
