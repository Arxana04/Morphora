import {ClothingAssets} from './ClothingAssets';
import React from 'react';
import {
  bottomKinds, editOutfitDesign, restyleOutfitPiece, shoeKinds, topClosures, topCollars, topKinds,
  type OutfitDesign, type OutfitPiece,
} from '@character-studio/shared-types';
import { useCreatorStore } from '../store/useCreatorStore';

const chip =
  'rounded-lg border border-[#39334b] bg-[#191622] px-2 py-1.5 text-[11px] text-[#E7E2F6] cursor-pointer hover:border-violet-400 aria-pressed:border-violet-400 aria-pressed:bg-violet-500/20 focus-visible:outline-2 focus-visible:outline-[#B4A2FF]';

type Field = [key: string, label: string];
interface PieceControls {
  title: string;
  kinds: readonly string[];
  colors: Field[];
  /** Off until the user adds them. The last entry is the color they start from. */
  extras: [key: string, label: string, from: string][];
  choices: [key: string, label: string, options: readonly string[]][];
  sliders: Field[];
}
const controls: Record<OutfitPiece, PieceControls> = {
  top: {
    title: 'Top', kinds: topKinds,
    colors: [['color', 'Cloth'], ['accentColor', 'Folds']],
    extras: [['collarColor', 'Collar color', 'color'], ['cuffColor', 'Inner cuffs', 'accentColor'], ['buttonColor', 'Button color', 'accentColor'], ['sashColor', 'Sash', 'accentColor']],
    choices: [['collar', 'Collar', topCollars], ['closure', 'Closure', topClosures]],
    sliders: [['collarHeight', 'Collar height'], ['sleeve', 'Sleeve length'], ['length', 'Length'], ['fit', 'Fit'], ['opening', 'Front opening'], ['flare', 'Hem swing'], ['sashTail', 'Sash tail']],
  },
  bottom: {
    title: 'Bottom', kinds: bottomKinds,
    colors: [['color', 'Cloth']],
    extras: [['sockColor', 'Socks', 'color'], ['hemColor', 'Hem band', 'color']],
    choices: [],
    sliders: [['length', 'Length'], ['fit', 'Fit'], ['flare', 'Flare'], ['sockHeight', 'Sock height'], ['hemWidth', 'Hem band width']],
  },
  shoes: {
    title: 'Shoes', kinds: shoeKinds,
    colors: [['color', 'Upper'], ['soleColor', 'Sole']],
    extras: [], choices: [], sliders: [['height', 'Shaft height']],
  },
};
const labels: Record<string, string> = { crew: 'Round', cowl: 'Folded', side: 'Side buttons', dress: 'Dress shoes', wrap: 'Wrapped robe' };
const label = (id: string) => labels[id] ?? id[0]!.toUpperCase() + id.slice(1);

/** Follows the pointer locally and reports once on release: one edit, one rebuild, one undo step. */
function Dial({ value, onCommit, ...input }: { value: string; onCommit: (value: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const [draft, setDraft] = React.useState(value);
  const ref = React.useRef<HTMLInputElement>(null), commit = React.useRef(onCommit);
  commit.current = onCommit;
  React.useEffect(() => setDraft(value), [value]);
  React.useEffect(() => {
    // React's onChange fires while dragging. The native event fires on release.
    const node = ref.current!, done = () => commit.current(node.value);
    node.addEventListener('change', done);
    return () => node.removeEventListener('change', done);
  }, []);
  return <input {...input} ref={ref} value={draft} onChange={(e) => setDraft(e.target.value)} />;
}

/** Settings that only matter for some cuts stay out of the way of the others. */
function shown(piece: OutfitPiece, key: string, worn: Record<string, unknown>): boolean {
  if (key === 'collarHeight') return worn.collar !== 'none';
  if (key === 'opening') return worn.closure === 'open' || worn.closure === 'wrap';
  if (key === 'sashTail') return !!worn.sashColor;
  if (key === 'sockHeight') return !!worn.sockColor;
  if (key === 'hemColor') return worn.kind === 'skirt';
  if (key === 'hemWidth') return worn.kind === 'skirt' && !!worn.hemColor;
  if (key === 'height') return worn.kind === 'boots';
  return key !== 'flare' || piece !== 'top' || worn.kind === 'coat';
}

export const OutfitDesigner: React.FC = () => {
  const design = useCreatorStore((s) => s.config.appearance.outfitDesign);
  const setDesign = useCreatorStore((s) => s.setOutfitDesign);
  const remove=(piece:OutfitPiece)=>{
    const {config,patchCharacter}=useCreatorStore.getState();
    const slot={top:'upperClothing',bottom:'lowerClothing',shoes:'footwear'}[piece];
    const appearance={...config.appearance};
    const next=editOutfitDesign(design,{[piece]:null});
    if(next) appearance.outfitDesign=next;
    else delete appearance.outfitDesign;
    patchCharacter('remove:'+piece,{appearance,slots:{[slot]:null}});
  };
  // The time keeps quick separate edits as separate undo steps.
  const change = (piece: OutfitPiece, value: object | null) =>
    setDesign(editOutfitDesign(design, { [piece]: value }), piece + ':' + Date.now());

  return (
    <section aria-label="Design your own clothing" className="mt-4 border-t border-[#2A2638] pt-3">
      <h3 className="mb-1 font-semibold uppercase tracking-wide text-[#A19CB5]">Design your own</h3>
      <ClothingAssets/>
      {(Object.keys(controls) as OutfitPiece[]).map((piece) => {
        const { title, kinds, colors, extras, choices, sliders } = controls[piece];
        const worn = design?.[piece] as (Record<string, string | number | undefined> & { kind: string }) | undefined;
        const id = 'outfit-' + piece;
        return (
          <fieldset key={piece} data-testid={id} className="space-y-2.5 border-b border-white/10 py-3 last:border-0">
            <legend className="float-left mb-2 w-full font-medium">{title}</legend>
            <div className="clear-both flex flex-wrap gap-1.5">
              <button type="button" data-testid={id + '-wardrobe'} aria-pressed={!worn} className={chip}
                onClick={() => worn && change(piece, null)}>From wardrobe</button>
              {worn && <button type="button" className={chip} data-testid={id+'-remove'} onClick={()=>remove(piece)}>Remove {title.toLowerCase()}</button>}
              {kinds.map((kind) => (
                <button key={kind} type="button" data-testid={`${id}-${kind}`} aria-pressed={worn?.kind === kind} className={chip}
                  onClick={() => worn?.kind !== kind && change(piece, restyleOutfitPiece(piece, kind, design?.[piece] as OutfitDesign[typeof piece]))}>
                  {label(kind)}
                </button>
              ))}
            </div>
            {worn && (
              <>
                <div className="flex gap-2">
                  {colors.map(([key, name]) => (
                    <label key={key} className="flex-1 text-[11px] text-[#BDB9CC]">
                      {name}
                      <Dial type="color" data-testid={`${id}-${key}`} value={String(worn[key])} onCommit={(v) => change(piece, { [key]: v })}
                        className="mt-1 block h-7 w-full cursor-pointer rounded border border-[#39334b] bg-transparent" />
                    </label>
                  ))}
                </div>
                {choices.map(([key, name, options]) => (
                  <div key={key} role="group" aria-label={name}>
                    <span className="mb-1 block text-[11px] text-[#BDB9CC]">{name}</span>
                    <div className="flex flex-wrap gap-1">
                      {options.map((option) => (
                        <button key={option} type="button" data-testid={`${id}-${key}-${option}`} aria-pressed={worn[key] === option} className={chip}
                          onClick={() => worn[key] !== option && change(piece, { [key]: option })}>{label(option)}</button>
                      ))}
                    </div>
                  </div>
                ))}
                {sliders.filter(([key]) => shown(piece, key, worn)).map(([key, name]) => (
                  <label key={key} className="block">
                    <span className="text-[11px]">{name}</span>
                    <Dial type="range" min={0} max={1} step={0.01} data-testid={`${id}-${key}`} value={String(worn[key] ?? 0)}
                      onCommit={(v) => change(piece, { [key]: Number(v) })} className="block w-full accent-violet-400" />
                  </label>
                ))}
                {piece === 'top' && (worn.closure === 'open' || worn.closure === 'wrap') && (
                  <label className="flex h-7 cursor-pointer items-center gap-2 text-[11px]">
                    <input type="checkbox" data-testid="outfit-top-underlayer" checked={worn.underlayer !== 'none'} className="accent-violet-400"
                      onChange={(e) => change(piece, { underlayer: e.target.checked ? null : 'none',outerOff:null })} />
                    Shirt underneath
                  </label>
                )}
                {piece==='top' && design?.top?.innerColor && ['open','wrap'].includes(design.top.closure) &&
                  <div className="space-y-1 text-[11px]">
                    <label className="flex items-center gap-2">L1 shirt
                      <input aria-label="L1 shirt color" type="color" value={design.top.innerColor} onChange={e=>change('top',{innerColor:e.target.value})}/>
                    </label>
                    <label className="flex items-center gap-2">
                      <input type="checkbox" checked={!design.top.outerOff} disabled={design.top.underlayer==='none'}
                        onChange={e=>change('top',{outerOff:!e.target.checked})}/> L2 outer garment
                    </label>
                  </div>}
                {piece === 'shoes' && worn.kind === 'boots' && (
                  <label className="flex h-7 cursor-pointer items-center gap-2 text-[11px]">
                    <input type="checkbox" data-testid="outfit-shoes-laces" checked={design?.shoes?.laces !== false} className="accent-violet-400"
                      onChange={(e) => change(piece, { laces: e.target.checked ? null : false })} />
                    Laces
                  </label>
                )}
                {piece === 'top' && (
                  <div className="flex h-7 items-center justify-between gap-2 text-[11px]">
                    <label className="flex items-center gap-2">
                      Armband
                      <select data-testid="outfit-top-armband" value={design?.top?.armband?.side ?? ''} className="rounded border border-[#39334b] bg-[#191622] px-1 py-0.5"
                        onChange={(e) => change(piece, { armband: e.target.value ? { side: e.target.value, color: design?.top?.armband?.color ?? '#17161C' } : null })}>
                        <option value="">None</option>
                        <option value="left">Left arm</option>
                        <option value="right">Right arm</option>
                      </select>
                    </label>
                    {design?.top?.armband && (
                      <Dial type="color" aria-label="Armband color" value={design.top.armband.color} onCommit={(v) => change(piece, { armband: { side: design.top!.armband!.side, color: v } })}
                        className="h-7 w-14 cursor-pointer rounded border border-[#39334b] bg-transparent" />
                    )}
                  </div>
                )}
                {extras.map(([key, name, from]) => (
                  <div key={key} className="flex h-7 items-center justify-between gap-2 text-[11px]">
                    <label className="flex cursor-pointer items-center gap-2">
                      <input type="checkbox" data-testid={`${id}-${key}-on`} checked={worn[key] !== undefined} className="accent-violet-400"
                        onChange={(e) => change(piece, { [key]: e.target.checked ? worn[from] : null })} />
                      {name}
                    </label>
                    {worn[key] !== undefined && (
                      <Dial type="color" aria-label={name} data-testid={`${id}-${key}`} value={String(worn[key])} onCommit={(v) => change(piece, { [key]: v })}
                        className="h-7 w-14 cursor-pointer rounded border border-[#39334b] bg-transparent" />
                    )}
                  </div>
                ))}
              </>
            )}
          </fieldset>
        );
      })}
    </section>
  );
};
