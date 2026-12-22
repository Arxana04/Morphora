import React from 'react';
import { Undo2 } from 'lucide-react';
import {
  editFaceDesign,
  faceControlKeys,
  faceControls,
  type FaceDesign,
} from '@character-studio/shared-types';
import { useCreatorStore } from '../store/useCreatorStore';

const groups = [...new Set(faceControlKeys.map((key) => faceControls[key].group))];
const PAINTED_IRIS = '#F0C828';

export const FaceDesigner: React.FC = () => {
  const design = useCreatorStore((s) => s.config.appearance.faceDesign);
  const setDesign = useCreatorStore((s) => s.setFaceDesign);
  const edit = (patch: Partial<Record<keyof FaceDesign, unknown>>, key: string) =>
    setDesign(editFaceDesign(design, patch).design, key);

  return (
    <section aria-label="Shape the face" className="space-y-3 border-y border-white/10 py-3">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">Face</h3>
        {design && (
          <button type="button" data-testid="face-reset" onClick={() => setDesign(null, 'reset')}
            className="flex items-center gap-1 text-[11px] text-[#BDB9CC] hover:text-white cursor-pointer">
            <Undo2 className="size-3" /> Reset face
          </button>
        )}
      </div>
      {groups.map((group) => (
        <details key={group} open className="border-t border-white/10 pt-2 first-of-type:border-t-0">
          <summary className="cursor-pointer font-medium">{group}</summary>
          {faceControlKeys.filter((key) => faceControls[key].group === group).map((key) => {
            const { label, low, high } = faceControls[key];
            const value = design?.[key] ?? 0;
            return (
              <label key={key} className="mt-2.5 block">
                <span className="flex justify-between text-[11px]">
                  {label}
                  <span className="tabular-nums text-[#A19CB5]">{Math.round(value * 100)}</span>
                </span>
                <input type="range" data-testid={'face-slider-' + key} min={-1} max={1} step={0.05} value={value}
                  aria-valuetext={value === 0 ? 'Original' : `${Math.round(Math.abs(value) * 100)}% ${value < 0 ? low : high}`}
                  onChange={(e) => edit({ [key]: e.target.valueAsNumber }, key)}
                  onDoubleClick={() => edit({ [key]: 0 }, key + ':reset')}
                  className="block w-full accent-violet-400" />
                <span aria-hidden className="flex justify-between text-[10px] text-[#8F8AA5]"><span>{low}</span><span>{high}</span></span>
              </label>
            );
          })}
          {group === 'Eyes & brows' && (
            <div className="mt-2.5 flex items-end gap-2">
              <label className="flex-1 text-[11px]">
                Iris color
                <input type="color" data-testid="face-irisColor" value={design?.irisColor ?? PAINTED_IRIS}
                  onChange={(e) => edit({ irisColor: e.target.value }, 'irisColor')}
                  className="mt-1 block h-7 w-full rounded border border-[#39334b] bg-transparent cursor-pointer" />
              </label>
              {design?.irisColor && (
                <button type="button" data-testid="face-iris-reset" onClick={() => edit({ irisColor: null }, 'irisColor:reset')}
                  className="h-7 rounded-lg border border-[#39334b] bg-[#191622] px-2 text-[11px] hover:border-violet-400 cursor-pointer">
                  Original
                </button>
              )}
            </div>
          )}
        </details>
      ))}
    </section>
  );
};
