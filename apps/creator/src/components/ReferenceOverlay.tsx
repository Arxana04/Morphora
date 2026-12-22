import React, { useState } from 'react';
import { Eye, EyeOff, Image as ImageIcon, Layers, PanelTopOpen, X } from 'lucide-react';
import { useCreatorStore } from '../store/useCreatorStore';

const SIZES = { S: 'w-36', M: 'w-52', L: 'w-72' } as const;

/**
 * Reference photo for Image → 3D work: a floating card, or a translucent
 * overlay across the viewport for matching silhouettes and proportions.
 */
export const ReferenceOverlay: React.FC = () => {
  const reference = useCreatorStore((s) => s.reference);
  const updateReference = useCreatorStore((s) => s.updateReference);
  const pictures = useCreatorStore((s) => s.pictures);
  const removePicture = useCreatorStore((s) => s.removePicture);
  const [size, setSize] = useState<keyof typeof SIZES>('M');

  if (!reference) return null;

  const controls = (
    <div className="flex items-center gap-1 px-1.5 py-1 border-b border-[#2A2638] bg-[#110F18]/95">
      <ImageIcon className="w-3 h-3 text-[#B4A2FF] shrink-0" aria-hidden />
      <span className="text-[10px] text-[#CCC9DA] truncate flex-1 min-w-0" title={reference.name}>
        {reference.name}
      </span>
      {reference.mode === 'card' &&
        (Object.keys(SIZES) as Array<keyof typeof SIZES>).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={size === key}
            onClick={() => setSize(key)}
            className="px-1 text-[10px] rounded text-[#A19CB5] hover:text-[var(--accent)] aria-pressed:text-[#B4A2FF] aria-pressed:bg-[#7C5CFF]/15 cursor-pointer"
          >
            {key}
          </button>
        ))}
      <button
        type="button"
        title={reference.mode === 'card' ? 'Overlay on viewport' : 'Show as card'}
        aria-label={reference.mode === 'card' ? 'Overlay on viewport' : 'Show as card'}
        data-testid="reference-mode-toggle"
        onClick={() => updateReference({ mode: reference.mode === 'card' ? 'overlay' : 'card' })}
        className="p-0.5 rounded text-[#A19CB5] hover:text-[var(--accent)] cursor-pointer"
      >
        {reference.mode === 'card' ? <Layers className="w-3 h-3" /> : <PanelTopOpen className="w-3 h-3" />}
      </button>
      <button
        type="button"
        title={reference.visible ? 'Hide reference' : 'Show reference'}
        aria-label={reference.visible ? 'Hide reference' : 'Show reference'}
        onClick={() => updateReference({ visible: !reference.visible })}
        className="p-0.5 rounded text-[#A19CB5] hover:text-[var(--accent)] cursor-pointer"
      >
        {reference.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
      </button>
      <button
        type="button"
        title="Remove this picture"
        aria-label="Remove this picture"
        onClick={() => removePicture(pictures.find((p) => p.url === reference.url)?.id ?? '')}
        className="p-0.5 rounded text-[#A19CB5] hover:text-red-300 cursor-pointer"
      >
        <X className="w-3 h-3" />
      </button>
    </div>
  );

  if (reference.mode === 'overlay') {
    return (
      <>
        {reference.visible && (
          <img
            src={reference.url}
            alt=""
            data-testid="reference-overlay-image"
            draggable={false}
            style={{ opacity: reference.opacity }}
            className="pointer-events-none absolute inset-0 m-auto h-full w-full object-contain"
          />
        )}
        <div className="absolute left-2.5 bottom-3 w-56 rounded-lg border border-[#2A2638] overflow-hidden shadow-xl">
          {controls}
          <label className="flex items-center gap-2 bg-[#110F18]/95 px-2 py-1.5 text-[10px] text-[#A19CB5]">
            Opacity
            <input
              type="range"
              min={0.05}
              max={1}
              step={0.05}
              value={reference.opacity}
              aria-label="Reference opacity"
              onChange={(e) => updateReference({ opacity: Number(e.target.value) })}
              className="flex-1 accent-[#7C5CFF]"
            />
          </label>
        </div>
      </>
    );
  }

  return (
    <div
      data-testid="reference-card"
      className={`absolute left-2.5 bottom-3 ${SIZES[size]} rounded-lg border border-[#2A2638] overflow-hidden shadow-xl bg-[#0A0910]`}
    >
      {controls}
      {reference.visible && (
        <img src={reference.url} alt={`Reference: ${reference.name}`} draggable={false} className="block w-full max-h-80 object-contain" />
      )}
    </div>
  );
};
