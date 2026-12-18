import React, { useId } from 'react';
import { ArrowLeft } from 'lucide-react';
import { MorphoraMark, MorphoraWordmarkArt } from '../brand/MorphoraLogo';
import { getCreatorRuntime } from '../runtime/runtimeBridge';
import { useMotion } from '../runtime/alexMotion';
import { useCreatorStore } from '../store/useCreatorStore';
import { TerrainBackground } from './home/TerrainBackground';

interface HomeScreenProps {
  onCreateNew: () => void;
  onAnimeModels: () => void;
  onOpenSaved: () => void;
}

/** Faceted diamond bullet; lights up in the brand gradient on hover and focus. */
const Diamond: React.FC = () => {
  const gradId = useId();
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="morphora-diamond h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5">
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#B4A2FF" />
          <stop offset="45%" stopColor="#FFFFFF" />
          <stop offset="70%" stopColor="#A64DFF" />
          <stop offset="100%" stopColor="#E040FB" />
        </linearGradient>
      </defs>
      <polygon points="8,1 15,8 8,15 1,8" fill="#F5F3FB" />
      <polygon points="8,1 15,8 8,15 1,8" fill={`url(#${gradId})`} className="morphora-diamond-metal" />
    </svg>
  );
};

const MenuItem: React.FC<{ testId: string; onClick: () => void; delay: number; children: React.ReactNode; title?: string }> = ({
  testId,
  onClick,
  delay,
  children,
  title,
}) => (
  <button
    type="button"
    data-testid={testId}
    onClick={onClick}
    title={title}
    style={{ '--rise-delay': `${delay}ms` } as React.CSSProperties}
    className="studio-rise group inline-flex cursor-pointer items-center justify-center gap-4 rounded-full border-0 bg-transparent px-5 py-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7C5CFF]/70 sm:gap-5"
  >
    <Diamond />
    <span className="morphora-nav-heading whitespace-nowrap text-[12px] sm:text-sm md:text-base">{children}</span>
    <Diamond />
  </button>
);

/**
 * The studio's front door: live terrain, the Morphora wordmark and the four ways in.
 */
export const HomeScreen: React.FC<HomeScreenProps> = ({ onCreateNew, onAnimeModels, onOpenSaved }) => {
  const savedCount = useCreatorStore((s) => s.savedCharacters.length);
  const enterStudioWithGender = useCreatorStore((s) => s.enterStudioWithGender);
  const setSelectedCategory = useCreatorStore((s) => s.setSelectedCategory);

  const openAnimations = async () => {
    try {
      const runtime = await getCreatorRuntime();
      const bodies = runtime.registry.listAvailableByCategory('body', 'male');
      const preferred = bodies.find((b) => b.id === 'body_male_alex_v2') ?? bodies[0];
      enterStudioWithGender('male', preferred?.id, preferred?.version);
    } catch {
      enterStudioWithGender('male');
    }
    setSelectedCategory('animations');
    useMotion.setState({ clip: 'Idle', playing: true, fraction: 0, seek: 0 });
  };

  return (
    <div data-testid="home-screen" className="relative h-screen w-screen select-none overflow-y-auto bg-[#07060b] text-[#F5F3FB]">
      <TerrainBackground />
      {/* Keep the menu legible over the brightest crests. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{ background: 'radial-gradient(45% 40% at 50% 52%, rgba(7,6,11,0.55), transparent 75%)' }}
      />

      <header className="relative z-10 flex h-16 items-center justify-between px-5 sm:px-8">
        <a
          href="#/"
          data-testid="home-back-to-site"
          className="studio-rise group flex items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.04] py-1.5 pl-2 pr-3.5 text-xs text-[#A19CB5] backdrop-blur-md transition-colors hover:border-[#7C5CFF]/60 hover:text-[#F5F3FB] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#7C5CFF]"
        >
          <ArrowLeft className="h-3.5 w-3.5 transition-transform group-hover:-translate-x-0.5" />
          <MorphoraMark size={20} title="" />
          Website
        </a>
      </header>

      <div className="relative z-10 flex min-h-[calc(100%-4rem)] w-full flex-col items-center px-6 pt-10 sm:pt-16">
        <h1 className="studio-rise w-[min(82vw,560px)]" style={{ '--rise-delay': '60ms' } as React.CSSProperties}>
          <span className="sr-only">Morphora</span>
          <MorphoraWordmarkArt className="block h-auto w-full" />
        </h1>
        <p
          className="studio-rise mt-3 text-center text-xs tracking-[0.3em] text-[#A19CB5] uppercase sm:text-[13px]"
          style={{ '--rise-delay': '140ms' } as React.CSSProperties}
        >
          Character studio
        </p>

        <nav aria-label="Studio menu" className="flex w-full flex-1 flex-col items-center justify-center gap-4 pb-24 text-center sm:gap-5 sm:pb-32">
          <MenuItem testId="home-create-character" onClick={onCreateNew} delay={220}>
            Create new character
          </MenuItem>
          <MenuItem testId="home-anime-models" onClick={onAnimeModels} delay={290}>
            Anime models
          </MenuItem>
          <MenuItem
            testId="home-saved-projects"
            onClick={onOpenSaved}
            delay={360}
            title={savedCount > 0 ? `Saved projects (${savedCount})` : 'Saved projects'}
          >
            Saved projects{savedCount > 0 ? ` · ${savedCount}` : ''}
          </MenuItem>
          <MenuItem testId="home-animations" onClick={() => void openAnimations()} delay={430}>
            Animations
          </MenuItem>
        </nav>
      </div>
    </div>
  );
};
