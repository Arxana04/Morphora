import React from 'react';
import { CharacterConfigSchema, type CharacterConfig } from '@character-studio/shared-types';
import { useCreatorStore } from '../store/useCreatorStore';
import { ConfirmDelete } from './ConfirmDelete';

type Look = {
  name: string;
  slots: Pick<CharacterConfig['slots'], 'upperClothing' | 'lowerClothing' | 'footwear' | 'accessories'>;
  design?: CharacterConfig['appearance']['outfitDesign'];
};

export function WardrobePresets({width}: {width: number}) {
  const config = useCreatorStore(s => s.config);
  const apply = useCreatorStore(s => s.patchCharacter);
  const {body, gender, slots, appearance} = config;
  const key = ['morphora.wardrobe.v1', gender, body.assetId, body.assetVersion].join(':');
  const [name, setName] = React.useState('');
  const [looks, setLooks] = React.useState<Look[]>([]);
  const [error, setError] = React.useState('');
  const [deleting, setDeleting] = React.useState<string | null>(null);
  React.useEffect(() => {
    setName('');
    setError('');
    setDeleting(null);
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? '[]');
      setLooks(saved.filter((look: Look) => typeof look?.name === 'string' && look.slots));
    } catch {
      setLooks([]);
      setError('Could not read wardrobe presets.');
    }
  }, [key]);

  function save(next: Look[]) {
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setLooks(next);
      setName('');
      setError('');
    } catch {
      setError('Could not save presets on this device.');
    }
  }

  function equip(look: Look) {
    const {upperClothing, lowerClothing, footwear, accessories} = look.slots;
    const clothes = {upperClothing, lowerClothing, footwear, accessories};
    const next = {...appearance, outfitDesign: look.design};
    if (!CharacterConfigSchema.safeParse({...config, appearance: next, slots: {...slots, ...clothes}}).success) {
      setError('This preset is incompatible with the current character.');
      return;
    }
    setError('');
    apply('wardrobe:' + look.name, {appearance: next, slots: structuredClone(clothes)});
  }

  return <aside style={{width}} className="shrink-0 h-full overflow-y-auto rounded-2xl bg-[#0F0D16] p-3 text-xs text-[#E7E2F6]">
    <h2 className="mb-3 font-semibold uppercase tracking-wide">Wardrobe presets</h2>
    <p className="mb-3 text-[#AAA1BD]">Save the current outfit and accessories for this body on this device.</p>
    <form className="grid gap-2 mb-4" onSubmit={event => {
      event.preventDefault();
      const {upperClothing, lowerClothing, footwear, accessories} = slots;
      save([{name: name.trim(), slots: {upperClothing, lowerClothing, footwear, accessories}, design: appearance.outfitDesign}, ...looks]);
    }}>
      <input className="rounded-lg border border-[#46395e] p-2" aria-label="Preset name" placeholder="Preset name" maxLength={40} value={name} onChange={event => setName(event.target.value)} />
      <button className="rounded-lg bg-violet-600 p-2 text-white disabled:opacity-50" disabled={!name.trim() || looks.some(l => l.name === name.trim())}>Save current outfit</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {looks.map(look => <ConfirmDelete key={look.name} name={look.name} label={'Remove ' + look.name} open={deleting === look.name}
      onOpen={() => setDeleting(look.name)} onClose={() => setDeleting(null)} onDelete={() => save(looks.filter(l => l !== look))}
      className="flex items-center mb-2 rounded-lg border border-[#46395e]" triggerClassName="p-2 text-[#AAA1BD] cursor-pointer" trigger="Remove"
      openClassName="flex flex-wrap items-center gap-3 p-3 mb-2 rounded-lg border border-[#46395e]">
      <button className="flex-1 truncate text-left p-3 hover:text-violet-400" title={'Equip ' + look.name} onClick={() => equip(look)}>{look.name}</button>
    </ConfirmDelete>)}
  </aside>;
}
