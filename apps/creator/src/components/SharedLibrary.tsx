import React from 'react';
import { Check } from 'lucide-react';
import { WardrobePreview } from './WardrobePreview';
import type { AssetMetadata } from '@character-studio/shared-types';
import { getCreatorRuntime } from '../runtime/runtimeBridge';
import { useCreatorStore } from '../store/useCreatorStore';
import { equipped } from '../animeModels/shared';
import { identify } from '../animeModels/nativeProfiles';

const labels = {
  hair: 'Hair',
  eyes: 'Eyes',
  face: 'Face cuts',
  upperClothing: 'Tops',
  lowerClothing: 'Bottoms',
  footwear: 'Footwear',
  accessories: 'Accessories',
};
export function SharedLibrary({ width, section }: { width?: number; section?: keyof typeof labels }) {
  const c = useCreatorStore((s) => s.config),
    apply = useCreatorStore((s) => s.applyLibrary);
  const [list, set] = React.useState<AssetMetadata[]>([]);
  const [cat, category] = React.useState<string>(section ?? 'hair'),
    [who, donor] = React.useState(''),
    [q, query] = React.useState('');
  const [only, filter] = React.useState(true),
    [message, notice] = React.useState('');
  React.useEffect(() => {
    let live = true;
    getCreatorRuntime()
      .then((r) => {
        if (live) set(r.registry.getAllAssets().filter((x) => x.shared));
      })
      .catch((e) => notice(String(e)));
    return () => {
      live = false;
    };
  }, []);
  const tab = section ?? cat;
  const grid = tab !== 'face' && tab !== 'eyes';
  const active = list.filter((i) => equipped(c, i));
  function choose(i: AssetMetadata, conflicts: AssetMetadata[]) {
    try {
      apply(i, 'equip', undefined, conflicts);
      notice('');
    } catch (e) {
      notice(String(e));
    }
  }
  return (
    <aside
      style={{ width }}
      className={
        section
          ? 'text-sm space-y-3'
          : 'shrink-0 overflow-y-auto border-l border-[#30333E] bg-[#171920] p-4 text-sm space-y-3'
      }
    >
      <h2>{section ? 'Wardrobe · ' + labels[section] : 'Shared library'}</h2>
      <input
        aria-label="Search library"
        placeholder="Search items"
        value={q}
        onChange={(e) => query(e.target.value)}
        className="bg-[#272732] w-full rounded p-2"
      />
      <select
        aria-label="Source character"
        className="w-full bg-[#272732] rounded p-2"
        value={who}
        onChange={(e) => donor(e.target.value)}
      >
        <option value="">All characters</option>
        {[...new Set(list.map((i) => i.shared!.donor))].sort().map((n) => (
          <option key={n}>{n}</option>
        ))}
      </select>
      {!section && (
        <div className="flex flex-wrap gap-1">
          {Object.entries(labels).map(([k, v]) => (
            <button
              key={k}
              aria-pressed={cat === k}
              className="rounded p-2 bg-[#292736] aria-pressed:bg-[#67509a]"
              onClick={() => category(k)}
            >
              {v}
            </button>
          ))}
        </div>
      )}
      <label className="flex gap-2">
        <input type="checkbox" checked={only} onChange={(e) => filter(e.target.checked)} />
        Compatible only
      </label>
      <p className="text-xs text-[#c9bedb]">Experimental fits · visual review pending</p>
      <button onClick={() => apply(null, 'restore')} className="text-[#d4baff]">
        Restore original look
      </button>
      {message && <p role="alert">{message}</p>}
      {!identify(c.body.assetId) && !c.body.assetId.endsWith('_v2') && (
        <p>Choose the v2 body to use fitted assets.</p>
      )}
      <div className={grid ? 'grid grid-cols-2 gap-2 items-start' : 'space-y-3'} data-testid="wardrobe-items">
        {list.map((i) => {
          const s = i.shared!,
            enabled = s.targets.includes(c.body.assetId) && s.validation !== 'unavailable';
          const label = i.id === 'cast_male_naruto_lowerClothing' ? 'Orange pants' : s.label;
          if (
            s.category !== tab ||
            (who && who !== s.donor) ||
            (only && !enabled) ||
            ![label, s.label].some((name) =>
              (s.donor + ' ' + name).toLowerCase().includes(q.trim().toLowerCase()),
            )
          )
            return null;
          const current = equipped(c, i);
          const conflicts = current
            ? []
            : active.filter(
                (x) =>
                  x.shared!.occupies.some((k) => s.occupies.includes(k)) ||
                  s.excludes.includes(x.id) ||
                  x.shared!.excludes.includes(i.id),
              );
          const action = current ? 'Remove' : enabled ? 'Equip' : 'Unavailable';
          const replacement = conflicts.map((x) => x.shared!.donor + ' ' + x.shared!.label).join(', ');
          const thumb = grid
            ? undefined
            : ['Alex', 'Anya', 'Shikamaru'].includes(s.donor)
              ? i.thumbnailUrl
              : new URL(`../animeModels/previews/${s.donor}.webp`, import.meta.url).href;
          return (
            <div
              key={i.id}
              data-item={i.id}
              className={`min-w-0 overflow-hidden rounded-lg border ${grid ? '' : 'p-2 space-y-2'} ${current ? 'border-[#b398ff] bg-[#30283e]' : 'border-[#444052] bg-[#20212a]'}`}
            >
              <button
                type="button"
                disabled={!enabled}
                aria-pressed={!!current}
                aria-label={`${s.donor} ${label} ${action}`}
                title={
                  enabled
                    ? [action + ' ' + s.donor + ' ' + label, replacement && 'Replaces ' + replacement]
                        .filter(Boolean)
                        .join(' · ')
                    : s.reason
                }
                onClick={() => (current ? apply(i, 'remove') : choose(i, conflicts))}
                className={`w-full text-left disabled:opacity-60 enabled:cursor-pointer focus-visible:outline-offset-[-3px] hover:bg-[#343244] ${grid ? 'block relative' : 'flex items-center gap-3'}`}
              >
                {grid ? (
                  <WardrobePreview item={i} />
                ) : (
                  thumb && (
                    <img loading="lazy" className="rounded w-12 h-12 object-cover" src={thumb} alt="" />
                  )
                )}
                {grid && current && (
                  <span className="absolute top-2 right-2 rounded-full bg-[#5aed80] p-1 text-[#112518] shadow-sm">
                    <Check aria-hidden size={14} strokeWidth={3} />
                  </span>
                )}
                <span className={grid ? 'block px-2 py-1.5 text-xs leading-4 break-words' : ''}>
                  <small className="block text-[11px] text-[#c5abfd]">{s.donor}</small>
                  {label}
                </span>
                {!grid && <span className="ml-auto text-xs">{action}</span>}
              </button>
              {!enabled && <p className="px-2 pb-2 text-xs">{s.reason}</p>}
              {current &&
                s.payload.kind === 'eyes' &&
                (['eyeWidth', 'eyeHeight'] as const).map((key) => (
                  <label key={key} className="flex justify-between">
                    {key === 'eyeWidth' ? 'Width' : 'Height'}
                    <input
                      type="range"
                      min={key === 'eyeWidth' ? 0.8 : 0.7}
                      max={key === 'eyeWidth' ? 1.2 : 1.3}
                      step={0.01}
                      value={
                        current[key] ??
                        (s.payload.kind === 'eyes' && !identify(c.body.assetId)
                          ? s.payload[key === 'eyeWidth' ? 'width' : 'height']
                          : 1)
                      }
                      onChange={(e) => useCreatorStore.getState().setEyeSize(key, Number(e.target.value))}
                    />
                  </label>
                ))}
              {current && (
                <div className="flex items-center flex-wrap justify-between px-2 pb-2 text-xs gap-1">
                  {tab === 'face' ? (
                    <input
                      type="range"
                      aria-label="Face strength"
                      value={c.head?.strength ?? 1}
                      min={0}
                      max={1}
                      step={0.01}
                      onChange={(e) =>
                        c.head &&
                        useCreatorStore
                          .getState()
                          .setHead({ ...c.head, strength: Number(e.target.value) }, 'strength')
                      }
                    />
                  ) : (
                    <input
                      className="w-6 h-5 cursor-pointer"
                      type="color"
                      aria-label="Item tint"
                      value={current.tint ?? (s.payload.kind === 'eyes' ? s.payload.iris : '#ffffff')}
                      onChange={(e) => apply(i, 'equip', e.target.value)}
                    />
                  )}
                  <button onClick={() => apply(i, 'reset')}>Reset item</button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
