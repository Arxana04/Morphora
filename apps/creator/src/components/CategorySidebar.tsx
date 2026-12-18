import React from 'react';
import type { AssetCategory } from '@character-studio/shared-types';
import {
  Activity,
  Droplets,
  Eye,
  Footprints,
  Glasses,
  Layers,
  Palette,
  Scissors,
  Shirt,
  Smile,
  Sword,
  User,
  Wind,
} from 'lucide-react';
import { useCreatorStore } from '../store/useCreatorStore';

export interface CategoryMeta {
  id: AssetCategory;
  label: string;
  phase: 1 | 2 | 3 | 4;
  implemented: boolean;
  icon: React.ComponentType<{ className?: string }>;
  summary: string;
}

export const CUSTOMIZATION_CATEGORIES: CategoryMeta[] = [
  {
    id: 'body',
    label: 'Base body',
    phase: 1,
    implemented: true,
    icon: User,
    summary: 'Gender, body preset, height, morphs, proportions, skin tone.',
  },
  {
    id: 'face',
    label: 'Face',
    phase: 2,
    implemented: true,
    icon: Smile,
    summary: 'Facial anatomy, nose, jawline, lips, eyebrows, and facial morphs.',
  },
  {
    id: 'hair',
    label: 'Hair',
    phase: 2,
    implemented: false,
    icon: Scissors,
    summary: 'Modular anime hairstyles, bangs, ponytails, and hair shaders.',
  },
  {
    id: 'eyes',
    label: 'Eyes',
    phase: 2,
    implemented: true,
    icon: Eye,
    summary: 'Iris geometry, sclera tint, highlights, and stylized eye shapes.',
  },
  {
    id: 'skin',
    label: 'Skin',
    phase: 2,
    implemented: false,
    icon: Droplets,
    summary: 'Detailed skin texture maps, subsurface tuning, and markings.',
  },
  {
    id: 'upperClothing',
    label: 'Upper Clothing',
    phase: 3,
    implemented: true,
    icon: Shirt,
    summary: 'Skinned shirts, jackets, coats, and upper torso armor.',
  },
  {
    id: 'lowerClothing',
    label: 'Lower Clothing',
    phase: 3,
    implemented: true,
    icon: Layers,
    summary: 'Trousers, skirts, tactical legwear, and waist armor.',
  },
  {
    id: 'footwear',
    label: 'Footwear',
    phase: 3,
    implemented: false,
    icon: Footprints,
    summary: 'Boots, shoes, greaves aligned to humanoid_v1 foot sockets.',
  },
  {
    id: 'accessories',
    label: 'Accessories',
    phase: 3,
    implemented: false,
    icon: Glasses,
    summary: 'Rigid socket attachments: glasses, earrings, packs, belts.',
  },
  {
    id: 'weapons',
    label: 'Weapons',
    phase: 3,
    implemented: false,
    icon: Sword,
    summary: 'Hand-socket and back-holster RPG weapons & shields.',
  },
  {
    id: 'materials',
    label: 'Materials',
    phase: 3,
    implemented: false,
    icon: Palette,
    summary: 'Per-slot PBR/anime shader overrides and color palettes.',
  },
  {
    id: 'animations',
    label: 'Animation',
    phase: 4,
    implemented: false,
    icon: Activity,
    summary: 'Retargeted idle, locomotion, combat clips, and expressions.',
  },
  {
    id: 'physics',
    label: 'Physics',
    phase: 4,
    implemented: false,
    icon: Wind,
    summary: 'Spring-bone chains for hair strands, capes, and skirts.',
  },
];

interface CategorySidebarProps {
  width: number;
}

export const CategorySidebar: React.FC<CategorySidebarProps> = ({ width }) => {
  const library=useCreatorStore(s=>s.libraryOpen),show=useCreatorStore(s=>s.showLibrary);
  const cast = useCreatorStore(s=>s.config.body.assetId.startsWith('cast_'));
  const sharedBody = useCreatorStore(s => import.meta.env.DEV && ['body_male_alex_v2','body_female_anya_v2'].includes(s.config.body.assetId));
  const anya = useCreatorStore((s) => s.config.body.assetId === 'body_female_anya_v2');
  const selectedCategory = useCreatorStore((s) => s.selectedCategory);
  const setSelectedCategory = useCreatorStore((s) => s.setSelectedCategory);

  return (
    <aside
      style={{ width }}
      className="shrink-0 h-full border-r border-[#30333E] bg-[#171920] flex flex-col overflow-hidden select-none"
    >
      <div className="px-3 py-2.5 border-b border-[#30333E] flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9296A5]">
          Customization
        </span>
        <span className="text-[10px] text-[#9296A5]">{CUSTOMIZATION_CATEGORIES.filter((cat) => cat.implemented).length} / {CUSTOMIZATION_CATEGORIES.length}</span>
      </div>

      <nav className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
        {import.meta.env.DEV&&<button className="w-full rounded-lg p-3 text-left bg-[#30283e] aria-pressed:bg-[#644998]" aria-pressed={library} onClick={()=>show(!library)}>Shared library</button>}
        {CUSTOMIZATION_CATEGORIES.map((cat) => {
          const available = cat.implemented || (sharedBody && ['hair','footwear','accessories'].includes(cat.id)) || (cast && (cat.id === 'hair' || cat.id === 'footwear' || cat.id === 'accessories')) || (anya && cat.id === 'hair');
          const Icon = cat.icon;
          const isSelected = !library && selectedCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              data-testid={`category-${cat.id}`}
              onClick={() => {show(false);setSelectedCategory(cat.id)}}
              className={`w-full flex items-center justify-between px-2.5 py-2 rounded text-left text-xs transition-colors cursor-pointer ${
                isSelected
                  ? 'bg-[#9275E8]/18 text-[#F1F1F5] border border-[#9275E8]/50'
                  : 'text-[#9296A5] hover:text-[#F1F1F5] hover:bg-[#1D2029] border border-transparent'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0 truncate">
                <Icon
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isSelected
                      ? 'text-[#B5A2F4]'
                      : available
                        ? 'text-[#F1F1F5]'
                        : 'text-[#9296A5]/60'
                  }`}
                />
                <span className="truncate">{cat.label}</span>
              </span>

              {available ? (
                <span className="text-[9px] font-medium px-1.5 py-0.5 rounded bg-[#9275E8]/20 text-[#B5A2F4] shrink-0">
                  {cat.id === 'hair' ? 'Styles' : cat.id === 'upperClothing' ? 'Shirts' : cat.id === 'lowerClothing' ? 'Pants' : 'P1'}
                </span>
              ) : (
                <span className="text-[9px] px-1.5 py-0.5 rounded bg-[#101116] text-[#9296A5]/70 border border-[#30333E]/60 shrink-0">
                  P{cat.phase}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </aside>
  );
};
