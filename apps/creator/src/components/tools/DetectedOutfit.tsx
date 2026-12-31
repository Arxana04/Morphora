import React from 'react';
import { X } from 'lucide-react';
import type { PhotoPatch } from '../../photo/character';
import type { ClothingChoice } from '../../photo/photoCharacter';
import type { Field } from '../../photo/components';
import { matchesWardrobe } from '../../photo/outfitSelection';

interface Props {
  patch: PhotoPatch;
  clothing: ClothingChoice;
  removed: ReadonlySet<string>;
  locked: ReadonlySet<Field>;
  hair: boolean;
  goggles: boolean;
  busy: boolean;
  change: (next: Set<string>) => void;
}

export function DetectedOutfit({patch, clothing, removed, locked, hair, goggles, busy, change}: Props) {
  const { top, bottom, shoes, equipment } = patch.outfitDesign;
  const { earrings } = patch.faceDesign;
  const tiles: React.ReactNode[] = [];
  function tile(id: string, label: string, color: string, art: React.ReactNode, image?: string) {
    if (removed.has(id)) return;
    tiles.push(
      <li key={id} className="relative min-w-0 rounded-xl border border-white/10 bg-gradient-to-b from-[#302b40] to-[#191622] p-1">
        {image ? <img src={image} alt="" className="aspect-square w-full object-contain" /> :
          <svg aria-hidden="true" viewBox="0 0 80 80" className="block w-full drop-shadow-md" fill={color} stroke="#ffffff55" strokeWidth="1" strokeLinejoin="round">
            {art}
          </svg>}
        <span className="block truncate pb-1 text-center text-[10px] text-[#e8e5f3]" title={label}>{label}</span>
        <button type="button" disabled={busy} title={'Unequip ' + label} aria-label={'Unequip ' + label}
          onClick={() => change(new Set(removed).add(id))}
          className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full border border-white/15 bg-[#100e18]/90 text-white hover:bg-[#7046db] focus-visible:ring-2 focus-visible:ring-violet-400">
          <X size={13} />
        </button>
      </li>
    );
  }
  const h = patch.hairDesign;
  if (hair && !locked.has('hairDesign')) tile('hair','Hair',h.baseColor,<>
    <path d={h.spike > .45 ? 'M13 58 6 33 17 37 12 17 29 23 31 9 43 17 57 8 55 20 72 16 65 32 74 30 65 59 54 40 51 51 40 34 32 49 29 39Z' :
      h.backLength > 17 ? 'M10 70Q16 61 15 34C14 2 64 2 65 34Q64 62 72 70L55 65 51 39 39 30 29 45 27 66Z' :
      'M18 64C-9 4 77 -12 66 48L59 62 54 38 45 29 38 46 33 35 22 50Z'} />
    <path d="M21 38Q23 22 40 20Q31 25 21 38M46 20Q59 22 61 41Z" fill={h.tipColor} stroke="none"/>
  </>);
  if (!locked.has('outfitDesign')) {
    const garment = (part: keyof ClothingChoice, label: string, color: string, art: React.ReactNode) => {
      const match = clothing[part];
      if (match && matchesWardrobe(match) && !(part === 'top' && top?.innerColor)) tile(part,match.name,color,art,match.thumbnailUrl);
      else tile(part,label,color,art);
    };
    if (top?.innerColor) tile('inner','Inner shirt',top.innerColor,<path d="M29 15Q40 26 51 15L70 25 62 38 56 35 56 65H24V35L18 38 10 25Z"/>);
    if (top && !top.outerOff && !removed.has('top')) {
      const cuff = 29 + top.sleeve * 34, hem = top.kind === 'coat' ? 72 : 54 + top.length * 10;
      garment('top',top.kind,top.color,<>
        <path d={`M30 14Q40 23 50 14L64 21 73 ${cuff} 62 ${cuff+2} 55 32 58 ${hem}H22L25 32 18 ${cuff+2} 7 ${cuff} 16 21Z`}/>
        <path d="M30 14L40 29 50 14Q40 21 30 14Z" fill={top.collarColor ?? top.accentColor}/>
        {top.closure !== 'hidden' && <path d={`M40 29V${hem}`} stroke={top.accentColor} strokeWidth={top.closure==='open'?5:1.5}/>}
        <path d={`M25 32L31 ${hem-4} 23 ${hem}M55 32L49 ${hem-4} 57 ${hem}`} fill="#0003" stroke="none"/>
      </>);
      if (top.sashColor) tile('sash','Sash',top.sashColor,<><path d="M41 37L58 67 46 64 34 43 26 70 19 63 28 35Z"/><path d="M10 22Q40 30 70 22V40Q40 49 10 40Z"/><path d="M12 35L67 30" /></>);
      if (top.armband) tile('armband','Armband',top.armband.color,<path d="M17 27Q40 15 63 27V51Q40 62 17 51ZM17 27Q40 39 63 27"/>);
    }
    if (bottom && !removed.has('bottom')) {
      const end = bottom.kind === 'shorts' ? 46 : 70;
      garment('bottom',bottom.kind,bottom.color,<>
        <path d={bottom.kind==='skirt' ? `M22 13H58L71 ${38+bottom.length*30}Q40 ${48+bottom.length*30} 9 ${38+bottom.length*30}Z` : `M21 12H59L63 ${end}H45L40 32 35 ${end}H17Z`}/>
        <path d="M21 19H59M40 19V28M29 20L21 29M51 20L59 29" fill="none"/>
      </>);
      if (bottom.sockColor) tile('socks','Socks',bottom.sockColor,[0,25].map(x=><path key={x} transform={`translate(${x} 0)`} d="M23 14H39V56L19 66Q8 63 15 54L23 49Z"/>));
    }
    if (shoes) garment('shoes',shoes.kind,shoes.color,[0,22].map(x=><g key={x} transform={`translate(${x-7} ${x/2})`}>
      <path d={`M25 ${shoes.kind==='boots'?11:32}H44L46 55H9Q5 45 18 43L25 38Z`}/><path d="M9 55H46V60H9Z" fill={shoes.soleColor}/>
    </g>));
    equipment?.forEach((item,i) => {
      const sword = item.kind === 'sheathedSword';
      const index = equipment.slice(0,i+1).filter(v=>v.kind===item.kind).length;
      const name = sword ? 'Sword' : item.kind;
      tile('equipment-'+i, name + (equipment.filter(v=>v.kind===item.kind).length>1?' '+index:''),item.color,
        sword ? <g transform="rotate(43 40 40)"><path d="M36 25H44V71Q40 78 36 71Z"/><path d="M37 5H43V25H37Z" fill={item.grip}/><path d="M29 23H51V27H29ZM36 68H44V72H36Z" fill={item.trim}/></g> :
        item.kind==='pouch' ? <path d="M17 22H63V60H17ZM17 22L21 39 40 45 59 39 63 22" /> :
        <><path d="M10 29Q40 14 70 29V48Q40 65 10 48ZM10 29Q40 46 70 29"/><rect x="32" y="35" width="16" height="18" fill="none" stroke={item.trim} strokeWidth="3"/></>);
    });
    if (goggles && !locked.has('hairDesign')) tile('goggles','Goggles','#89aeba',<><path d="M10 30H70V47H10Z" fill="#352b25"/><circle cx="24" cy="40" r="14"/><circle cx="56" cy="40" r="14"/></>);
  }
  if (earrings && !locked.has('faceDesign')) {
    const count = earrings.count ?? 2;
    tile('earrings','Earrings',earrings.color,Array.from({length:count},(_,i)=><g key={i} transform={`translate(${40+(i-(count-1)/2)*17} 0)`}>
      <circle cy="26" r="5"/>{earrings.style!=='stud' && <path d="M0 30V43L5 55 0 63 -5 55 0 43Z" stroke={earrings.color}/>}
    </g>));
  }
  return <section aria-label="Outfit detected" className="space-y-2">
    <header className="flex items-center justify-between"><h3 className="text-sm font-semibold text-white">Outfit detected</h3>
      {!!removed.size && <button type="button" disabled={busy} className="text-[11px] text-[#bcabff]" onClick={()=>change(new Set())}>Restore all</button>}
    </header>
    {tiles.length ? <ul className="grid grid-cols-3 gap-2">{tiles}</ul> : <p className="text-xs text-[var(--muted)]">No items selected</p>}
  </section>;
}
