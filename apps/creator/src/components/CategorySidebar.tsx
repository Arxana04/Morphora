import { isRiggedBody } from '@character-studio/shared-types';
import { HairIcon } from './HairIcon';
import { Trousers } from "./Trousers";
import React, { useState } from 'react';
import type { AssetCategory } from '@character-studio/shared-types';
import {
  Clapperboard,
  ChevronDown,
  ChevronRight,
  Layers,
  Layers2,
  Shield,
  Check,
  SwatchBook,
  Eye,
  Footprints,
  Glasses,
  Palette,
  PersonStanding,
  Shirt,
  Smile,
  Sword,
  User,
  ScanLine,
  Wind,
} from 'lucide-react';
import { StatusDot } from './tools/ui';
import { useCreatorStore, type StudioTool } from '../store/useCreatorStore';

export interface CategoryMeta {
  id: AssetCategory | 'outfits';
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
    label: 'Head & Face',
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
    icon: HairIcon,
    summary: 'Modular anime hairstyles, bangs, ponytails, and hair shaders.',
  },
  {
    id: 'eyes',
    label: 'Eyes',
    phase: 2,
    implemented: false,
    icon: Eye,
    summary: 'Iris geometry, sclera tint, highlights, and stylized eye shapes.',
  },
  {
    id: 'skin',
    label: 'Skin',
    phase: 2,
    implemented: false,
    icon: SwatchBook,
    summary: 'Detailed skin texture maps, subsurface tuning, and markings.',
  },
  {
    id: 'outfits',
    label: 'Outfits',
    phase: 3,
    implemented: false,
    icon: Layers,
    summary: 'Equip a complete look in one click.',
  },
  {
    id: 'upperClothing',
    label: 'Tops',
    phase: 3,
    implemented: true,
    icon: Shirt,
    summary: 'Skinned shirts, jackets, coats, and upper torso armor.',
  },
  {
    id: 'lowerClothing',
    label: 'Bottoms',
    phase: 3,
    implemented: true,
    icon: Trousers,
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
    summary: 'Gloves, jewelry, belts and other accessories.',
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
    icon: Clapperboard,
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

/** Studio tools that are not asset categories. */
export const TOOLS: Array<{ id: StudioTool; label: string; icon: CategoryMeta['icon']; summary: string }> = [
  { id: 'imageTo3d', label: 'From pictures', icon: ScanLine, summary: 'Build a character or prop from pictures, here or with an AI assistant.' },
  { id: 'pose', label: 'Pose & rig', icon: PersonStanding, summary: 'Move every joint, finger and part of the face, and animate with keys.' },
  { id: 'puppet', label: '2D puppet', icon: Layers2, summary: 'Turn the character into layered 2D art that turns, blinks and talks.' },
];
const GROUPS: Array<{ title: string; ids: string[] }> = [
  { title: 'Create', ids: ['imageTo3d'] },
  { title: 'Character', ids: ['body', 'face', 'eyes', 'hair', 'skin'] },
  { title: 'Wardrobe', ids: ['outfits', 'upperClothing', 'lowerClothing', 'footwear', 'accessories', 'weapons', 'materials'] },
  { title: 'Motion', ids: ['pose', 'puppet', 'animations', 'physics'] },
];

interface CategorySidebarProps {
  width: number;
}

const COMING_SOON_KEY = 'morphora.sidebar.comingSoonOpen';

const SectionLabel: React.FC<{ children: React.ReactNode; aside?: React.ReactNode }> = ({ children, aside }) => (
  <div className="flex items-center justify-between px-2.5 pt-3 pb-1">
    <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6C6782]">{children}</span>
    {aside}
  </div>
);

const NavItem: React.FC<{
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  selected: boolean;
  dimmed?: boolean;
  trailing?: React.ReactNode;
  title?: string;
  onClick: React.MouseEventHandler<HTMLButtonElement>;
}> = ({ id, label, icon: Icon, selected, dimmed, trailing, title, onClick }) => (
  <button
    type="button"
    data-testid={`category-${id}`}
    popoverTarget={id === 'upperClothing' || id === 'accessories' ? 'tops-layers' : undefined}
    aria-current={selected ? 'page' : undefined}
    title={title}
    onClick={onClick}
    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-left text-xs transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#7C5CFF] ${
      selected
        ? 'bg-[#7C5CFF]/18 text-[#F5F3FB] shadow-[inset_2px_0_0] shadow-[#7C5CFF]'
        : dimmed
          ? 'text-[#6C6782] hover:text-[#A19CB5] hover:bg-[#1A1724]'
          : 'text-[#BDB9CC] hover:text-[#F5F3FB] hover:bg-[#1A1724]'
    }`}
  >
    <span className="flex items-center gap-2 min-w-0">
      <Icon
        className={`w-3.5 h-3.5 shrink-0 ${selected ? 'text-[#B4A2FF]' : dimmed ? 'text-[#575270]' : 'text-[#A19CB5]'}`}
      />
      <span className="truncate">{label}</span>
    </span>
    {trailing}
  </button>
);

export const CategorySidebar: React.FC<CategorySidebarProps> = ({ width }) => {
  const alex = useCreatorStore(s => s.config.body.assetId === 'body_male_alex_v2');
  const supportsV2 = useCreatorStore((s) => isRiggedBody(s.config.body.assetId));
  const selectedCategory = useCreatorStore((s) => s.selectedCategory);
  const setSelectedCategory = useCreatorStore((s) => s.setSelectedCategory);
  const group = useCreatorStore(s => s.accessoryGroup);
  const setGroup = useCreatorStore(s => s.setAccessoryGroup);
  const topLayer = useCreatorStore(s => s.topLayer);
  const setTopLayer = useCreatorStore(s => s.setTopLayer);
  const layers = React.useRef<HTMLDivElement>(null);
  const agentBridge = useCreatorStore((s) => s.agentBridge);
  const propCount = useCreatorStore((s) => s.props.length);
  const [comingSoonOpen, setComingSoonOpen] = useState(() => {
    try {
      return localStorage.getItem(COMING_SOON_KEY) === '1';
    } catch {
      return false;
    }
  });

  const toggleComingSoon = () => {
    setComingSoonOpen((open) => {
      try {
        localStorage.setItem(COMING_SOON_KEY, open ? '0' : '1');
      } catch {
        // Storage disabled: keep the choice for this session only.
      }
      return !open;
    });
  };

  const isAvailable = (cat: CategoryMeta) => cat.implemented || (alex && cat.id === 'eyes') || (supportsV2 && (cat.id === 'outfits' || cat.id === 'footwear')) || (supportsV2 && (cat.id === 'hair' || cat.id === 'animations' || cat.id === 'accessories'));
  const available = CUSTOMIZATION_CATEGORIES.filter(isAvailable);
  const upcoming = CUSTOMIZATION_CATEGORIES.filter((cat) => !isAvailable(cat));
  const selectedIsUpcoming = upcoming.some((cat) => cat.id === selectedCategory);
  const showUpcoming = comingSoonOpen || selectedIsUpcoming;

  return (
    <aside
      style={{ width }}
      aria-label="Studio sections"
      className="shrink-0 h-full rounded-2xl border border-white/[0.06] bg-[#0F0D16] flex flex-col overflow-hidden select-none"
    >
      <nav className="flex-1 overflow-y-auto px-1.5 pb-2">
        {GROUPS.map(({ title, ids }) => {
          const items = [...TOOLS, ...available].filter((item) => ids.includes(item.id) && ((item.id !== 'pose' && item.id !== 'puppet') || supportsV2));
          items.sort((x, y) => ids.indexOf(x.id) - ids.indexOf(y.id));
          return items.length > 0 && (
            <div key={title}>
              <SectionLabel>{title}</SectionLabel>
              <div className="space-y-0.5">
                {items.map((item) => (
                  <NavItem
                    key={item.id}
                    id={item.id}
                    label={item.label}
                    icon={item.icon}
                    title={item.summary}
                    selected={selectedCategory === item.id || (item.id === 'imageTo3d' && selectedCategory === 'assistant')}
                    trailing={
                      item.id === 'imageTo3d' ? (
                        <span className="flex items-center gap-1.5">
                          {propCount > 0 && <span title={`${propCount} imported`} className="text-[9px] px-1.5 py-0.5 rounded bg-[#7C5CFF]/20 text-[#B4A2FF]">{propCount}</span>}
                          {agentBridge === 'connected' && <span data-testid="mcp-connected" role="img" title="MCP connected" aria-label="MCP connected"><StatusDot tone="ok" /></span>}
                        </span>
                      ) : item.id === 'upperClothing' || item.id === 'accessories' ? <ChevronRight className="size-3.5" /> : undefined
                    }
                    onClick={event => {
                      if ((item.id === 'upperClothing' || item.id === 'accessories') && layers.current) {
                        const button = event.currentTarget;
                        const sidebar = button.closest('aside')!.getBoundingClientRect();
                        layers.current.style.left = Math.min(sidebar.right + 8, window.innerWidth - 192) + 'px';
                        layers.current.style.top = Math.max(8, Math.min(button.getBoundingClientRect().top - 8, window.innerHeight - (item.id === 'accessories' ? 274 : 180))) + 'px';
                      }
                      setSelectedCategory(item.id);
                    }}
                  />
                ))}
              </div>
            </div>
          );
        })}

        <SectionLabel
          aside={
            <button
              type="button"
              data-testid="sidebar-coming-soon-toggle"
              aria-expanded={showUpcoming}
              onClick={toggleComingSoon}
              className="flex items-center gap-0.5 text-[10px] text-[#6C6782] hover:text-[#BDB9CC] cursor-pointer"
            >
              {upcoming.length}
              <ChevronDown className={`w-3 h-3 transition-transform ${showUpcoming ? '' : '-rotate-90'}`} />
            </button>
          }
        >
          Coming soon
        </SectionLabel>
        {showUpcoming && (
          <div className="space-y-0.5">
            {upcoming.map((cat) => (
              <NavItem
                key={cat.id}
                id={cat.id}
                label={cat.label}
                icon={cat.icon}
                dimmed
                title={cat.summary}
                selected={selectedCategory === cat.id}
                onClick={() => setSelectedCategory(cat.id)}
                trailing={<span className="text-[9px] whitespace-nowrap text-[#575270]">Phase {cat.phase}</span>}
              />
            ))}
          </div>
        )}
      </nav>
      <div id="tops-layers" ref={layers} popover="auto" role="group" aria-label={selectedCategory === 'accessories' ? 'Accessory groups' : 'Tops layers'}
        className="fixed m-0 w-46 rounded-xl border border-[#383249] bg-[#13111C] p-1.5 text-[#DDD9ED] shadow-xl">
        {selectedCategory === 'accessories' ? (
          ['Hands','Neck','Face','Belt','Head','Wrists','Back'] as const
        ).map(name => (
          <button key={name} type="button" data-testid={`accessory-${name}`}
            aria-pressed={group === name}
            className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs cursor-pointer hover:bg-[#252134] aria-pressed:bg-[#34294D]"
            onClick={() => { setGroup(name); layers.current?.hidePopover(); }}>
            {name}
            {group === name && <Check className="size-4 text-[#C5B5FF]" />}
          </button>
        )) : ([
          [1, 'Shirts', Shirt],
          [2, 'Jacket', Shield],
          [3, 'Extra', Layers],
        ] as const).map(([layer,label,Icon]) => (
          <button key={layer} type="button" data-testid={`tops-layer-${layer}`}
            aria-pressed={topLayer === layer}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-xs cursor-pointer hover:bg-[#252134] aria-pressed:bg-[#34294D] focus-visible:outline-[#AD91FF]"
            onClick={() => {
              setTopLayer(layer);
              layers.current?.hidePopover();
            }}>
            <Icon className="size-4 text-[#BEAAFF]" />
            <span className="flex-1">
              <span className="block text-[10px] uppercase tracking-wider text-[#ADA3C4]">Layer {layer}</span>
              {label}
            </span>
            {topLayer === layer && <Check className="size-4 text-[#C5B5FF]" />}
          </button>
        ))}
      </div>
    </aside>
  );
};
