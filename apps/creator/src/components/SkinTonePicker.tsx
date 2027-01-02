import React from 'react';
import { SKIN_TONE_SWATCHES } from '@character-studio/shared-types';

export interface SkinTonePickerProps {
  skinTone: string;
  onChange: (hex: string) => void;
}

export const SkinTonePicker: React.FC<SkinTonePickerProps> = ({ skinTone, onChange }) => (
  <section className="space-y-2 pt-1">
    <div className="flex items-center justify-between">
      <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#A19CB5]">
        Skin Tone
      </h3>
      <span className="font-mono text-[10px] text-[#A19CB5]">
        {skinTone}
      </span>
    </div>

    <div role="group" aria-label="Skin tone" className="flex items-center gap-1.5 flex-wrap">
      {SKIN_TONE_SWATCHES.map((swatch) => {
        const active = skinTone.toLowerCase() === swatch.hex.toLowerCase();
        return (
          <button
            key={swatch.hex}
            type="button"
            data-testid={`skin-swatch-${swatch.hex.slice(1)}`}
            onClick={() => onChange(swatch.hex)}
            title={swatch.name}
            aria-label={swatch.name}
            aria-pressed={active}
            className={`w-6 h-6 rounded border cursor-pointer transition-transform motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B4A2FF] ${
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
        value={skinTone}
        onChange={(e) => onChange(e.target.value.toUpperCase())}
        className="w-7 h-6 bg-transparent border border-[#2A2638] rounded cursor-pointer"
      />
    </div>
  </section>
);
