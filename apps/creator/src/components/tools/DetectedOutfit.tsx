import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import type { Gender } from '@character-studio/shared-types';
import type { PhotoPatch } from '../../photo/character';
import { previewPhotoConfig, type ApplyOptions, type ClothingChoice } from '../../photo/photoCharacter';
import type { Field } from '../../photo/components';
import { matchesWardrobe, selectOutfit } from '../../photo/outfitSelection';
import { renderItems, type ItemView } from '../../photo/itemRenders';
import { useCreatorStore } from '../../store/useCreatorStore';

interface Props {
  body: Gender;
  patch: PhotoPatch;
  clothing: ClothingChoice;
  removed: ReadonlySet<string>;
  locked: ReadonlySet<Field>;
  referenceHair: ApplyOptions['referenceHair'];
  busy: boolean;
  applied: boolean;
  change: (next: Set<string>) => void;
}

function itemViews({ patch, clothing, removed, locked, referenceHair, body }: Props) {
  const { top, bottom, shoes, equipment } = patch.outfitDesign;
  const items: ItemView[] = [];
  function add(id: string, label: string, nodes: string[], angle?: number, slot?: string) {
    if (!removed.has(id)) items.push({id, label, nodes, angle, slot});
  }
  if (!locked.has('hairDesign') && referenceHair !== null) add('hair', 'Hair', ['UniversalHair','DesignedHair'], .42);
  if (!locked.has('outfitDesign')) {
    const garment = (part: keyof ClothingChoice, label: string, nodes: string[], slot: string) => {
      const match = clothing[part];
      const useAsset = match && matchesWardrobe(match) && !(part === 'top' && top?.innerColor);
      add(part, useAsset ? match.name : label, useAsset ? [] : nodes, part === 'shoes' ? .67 : .19, slot);
      return useAsset;
    };
    if (top?.innerColor) add('inner', 'Inner shirt', ['DesignedTopL1']);
    if (top && !top.outerOff && !removed.has('top')) {
      if (!garment('top', top.kind, ['DesignedTop','DesignedTopHardware'], 'upperClothing')) {
        if (top.sashColor) add('sash','Sash',['DesignedSash']);
        if (top.armband) add('armband','Armband',[],.7);
      }
    }
    if (bottom && !removed.has('bottom')) {
      if (!garment('bottom', bottom.kind, ['DesignedBottom'], 'lowerClothing') && bottom.sockColor)
        add('socks','Socks',[]);
    }
    if (shoes) garment('shoes', shoes.kind, ['DesignedShoes'], 'footwear');
    let mounted = 0;
    equipment?.forEach(({kind}, i) => {
      if (removed.has('equipment-' + i)) return;
      const index = equipment.slice(0,i+1).filter(v => v.kind === kind).length;
      const label = kind === 'sheathedSword' ? 'Sword' : kind;
      const suffix = equipment.filter(v => v.kind === kind).length > 1 ? ' ' + index : '';
      add('equipment-' + i, label + suffix, ['Equipment_' + mounted++ + '_' + kind], .8);
    });
    if (body === 'female' && !locked.has('hairDesign') && referenceHair?.construction?.observations.some(o => o.goggles))
      add('goggles','Goggles',[]);
  }
  if (patch.faceDesign.earrings && !locked.has('faceDesign')) add('earrings','Earrings',['DesignedEarrings'],1.13);
  return items;
}

export function DetectedOutfit(props: Props) {
  const { patch, clothing, removed, locked, referenceHair, body, busy, applied, change } = props;
  const config = useCreatorStore(s => s.config);
  const items = useMemo(() => itemViews(props), [patch, clothing, removed, locked, referenceHair, body]);
  const [images, setImages] = useState<Record<string,string> | null>(null);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!items.length || busy) return;
    const controller = new AbortController();
    const { signal } = controller;
    setImages(null);
    const timer = window.setTimeout(async () => {
      try {
        const candidate = applied ? config : await previewPhotoConfig(body, selectOutfit(patch, removed), clothing,
          {locked, removed, referenceHair});
        const result = await renderItems(candidate, items, signal);
        if (!signal.aborted) setImages(result);
      } catch (error) {
        if (!signal.aborted) {
          console.warn('Outfit preview failed', error);
          setImages({});
        }
      }
    }, 180);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [body, patch, removed, clothing, locked, referenceHair, items, config, busy, applied, retry]);

  return <section aria-label="Outfit detected" className="space-y-2">
    <header className="flex items-center justify-between"><h3 className="text-sm font-semibold text-white">Outfit detected</h3>
      {!!removed.size && <button type="button" disabled={busy} className="text-[11px] text-[#bcabff]" onClick={()=>change(new Set())}>Restore all</button>}
    </header>
    {items.length ? <ul className="grid grid-cols-3 gap-2">{items.map(({id, label}) =>
      <li key={id} className="relative min-w-0 rounded-xl border border-white/10 bg-gradient-to-b from-[#302b40] to-[#191622] p-1">
        <div className="grid aspect-square place-items-center">
          {images?.[id] ? <img src={images[id]} alt={label} data-testid={'outfit-render-'+id} className="w-full drop-shadow-md" /> :
            images ? <span className="text-center text-[10px] text-white/60">Preview unavailable</span> :
            <Loader2 aria-label="Rendering" size={16} className="animate-spin text-[#bcabff]" />}
        </div>
        <span className="block truncate pb-1 text-center text-[10px] capitalize text-[#e8e5f3]" title={label}>{label}</span>
        <button type="button" disabled={busy} title={'Unequip ' + label} aria-label={'Unequip ' + label}
          onClick={() => change(new Set(removed).add(id))}
          className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full border border-white/15 bg-[#100e18]/90 text-white hover:bg-[#7046db] focus-visible:ring-2 focus-visible:ring-violet-400">
          <X size={13} />
        </button>
      </li>)}</ul> : <p className="text-xs text-[var(--muted)]">No items selected</p>}
    {images && items.some(item => !images[item.id]) &&
      <button type="button" disabled={busy} className="text-xs text-[#bcabff]" onClick={()=>setRetry(n => n+1)}>Retry previews</button>}
  </section>;
}
