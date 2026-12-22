import React from 'react';
import { resolveAssetUrl, type EquippedSlotRef } from '@character-studio/shared-types';
import outfits from '../store/outfits.json';
import { listClothing } from '../runtime/studioActions';
import { OutfitDesigner } from './OutfitDesigner';
import { OUTFIT_LAYERS, useCreatorStore } from '../store/useCreatorStore';

const same = (a: EquippedSlotRef | null | undefined, b: { assetId: string; assetVersion: string }) =>
  a?.assetId === b.assetId && a.assetVersion === b.assetVersion;

export const OutfitsPanel: React.FC<{ width: number }> = ({ width }) => {
  const config = useCreatorStore((s) => s.config);
  const equipOutfit = useCreatorStore((s) => s.equipOutfit);
  const { slots, body } = config;
  const [wearable, setWearable] = React.useState<Set<string> | null>(null);
  React.useEffect(() => {
    let current = true;
    setWearable(null);
    void Promise.all((['upperClothing', 'lowerClothing', 'footwear', 'accessories'] as const).map((c) => listClothing(c)))
      .then((lists) => current && setWearable(new Set(lists.flat().map((item) => item.id + '@' + item.version))));
    return () => { current = false; };
  }, [body.assetId, body.assetVersion, body.preset]);

  return (
    <aside style={{ width }} className="shrink-0 h-full overflow-y-auto rounded-2xl bg-[#0F0D16] p-3 text-xs text-[#E7E2F6]">
      <h2 className="mb-3 font-semibold uppercase tracking-wide">Outfits</h2>
      <div className="grid grid-cols-2 gap-2">
        {outfits.filter((item) => item.body === body.assetId).map(({ id, name, description, thumbnail, slots: outfit }) => {
          const layers = slots.accessories.filter((ref) => OUTFIT_LAYERS.includes(ref.assetId));
          const active = !config.appearance.outfitDesign && (['upperClothing', 'lowerClothing', 'footwear'] as const).every((key) => same(slots[key], outfit[key]))
            // A leftover vest or glove from another outfit means this one is not worn as designed.
            && layers.length === outfit.accessories.length
            && outfit.accessories.every((piece) => layers.some((ref) => same(ref, piece)));
          const pieces = [outfit.upperClothing, outfit.lowerClothing, outfit.footwear, ...outfit.accessories];
          const fits = !wearable || pieces.every((p) => wearable.has(p.assetId + '@' + p.assetVersion));
          return (
            <button key={id} type="button" data-testid={'outfit-' + id} onClick={() => equipOutfit(id)}
              title={fits ? description : 'Some pieces are not fitted to this body preset yet. Choose the Lean preset to wear it.'}
              disabled={active || !fits || !wearable} aria-pressed={active}
              className="min-w-0 rounded-xl border border-[#39334b] p-1.5 text-center hover:bg-[#252134] aria-pressed:border-violet-400 aria-pressed:bg-violet-500/20 enabled:cursor-pointer">
              <img src={resolveAssetUrl('/outfits/' + thumbnail + '.png')} alt="" className={'aspect-[3/4] w-full object-cover rounded-lg bg-gradient-to-b from-[#b8b4c9] to-[#77738b]' + (fits ? '' : ' opacity-40')} />
              <strong className="block pt-2">{name}</strong>
              <span className="block py-1 text-[#C5B5FF]">{active ? 'Equipped' : fits ? 'Equip all' : 'Lean preset only'}</span>
            </button>
          );
        })}
      </div>
      {['body_male_alex_v2', 'body_female_anya_v2'].includes(body.assetId) && <OutfitDesigner />}
    </aside>
  );
};
