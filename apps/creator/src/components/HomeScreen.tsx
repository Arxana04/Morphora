import React, { useId } from 'react';
import heroBgPosterUrl from '../assets/morphora-hero-bg.jpg';
import heroBgVideoUrl from '../assets/morphora-hero-bg.mp4';
import morphoraWordmarkUrl from '../assets/morphora-wordmark.png';
import { getCreatorRuntime } from '../runtime/runtimeBridge';
import { useMotion } from '../runtime/alexMotion';
import { useCreatorStore } from '../store/useCreatorStore';

interface HomeScreenProps {
  onCreateNew: () => void;
  onAnimeModels: () => void;
  onOpenSaved: () => void;
}

const WhiteDiamond: React.FC = () => {
  const gradId = useId();
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      className="morphora-diamond h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0"
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#7C8298" />
          <stop offset="28%" stopColor="#FFFFFF" />
          <stop offset="52%" stopColor="#949AB2" />
          <stop offset="76%" stopColor="#F4F6FF" />
          <stop offset="100%" stopColor="#6D738A" />
        </linearGradient>
      </defs>
      {/* Rest crisp pure white diamond */}
      <polygon points="8,1 15,8 8,15 1,8" fill="#FFFFFF" />
      {/* Hover metallic beveled chrome overlay */}
      <polygon
        points="8,1 15,8 8,15 1,8"
        fill={`url(#${gradId})`}
        className="morphora-diamond-metal"
      />
    </svg>
  );
};

/**
 * Hero landing page shown immediately after the boot lift-door intro.
 * Features the pulsing wireframe mountain loop background, centered MORPHORA wordmark,
 * and clean upright serif headings enclosed in white diamonds with metallic hover.
 */
export const HomeScreen: React.FC<HomeScreenProps> = ({
  onCreateNew,
  onAnimeModels,
  onOpenSaved,
}) => {
  const savedCount = useCreatorStore((s) => s.savedCharacters.length);
  const enterStudioWithGender = useCreatorStore((s) => s.enterStudioWithGender);
  const setSelectedCategory = useCreatorStore((s) => s.setSelectedCategory);

  const handleOpenAnimations = async () => {
    try {
      const runtime = await getCreatorRuntime();
      const bodies = runtime.registry.listAvailableByCategory('body', 'male');
      const preferred =
        bodies.find((b) => b.id === 'body_male_alex_v2') ?? bodies[0];
      enterStudioWithGender('male', preferred?.id, preferred?.version);
    } catch {
      enterStudioWithGender('male');
    }
    setSelectedCategory('animations');
    useMotion.setState({
      clip: 'Idle',
      playing: true,
      fraction: 0,
      seek: 0,
    });
  };

  return (
    <div
      data-testid="home-screen"
      className="relative h-screen w-screen overflow-y-auto bg-[#0E0B18] text-[#F1F1F5] select-none"
    >
      {/* Seamless looping mountain topology pulse background */}
      <video
        autoPlay
        loop
        muted
        playsInline
        poster={heroBgPosterUrl}
        aria-hidden="true"
        className="absolute inset-0 h-full w-full object-cover pointer-events-none"
      >
        <source src={heroBgVideoUrl} type="video/mp4" />
      </video>

      {/* Atmospheric gradient overlay preserving mountain wireframe visibility */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(180deg, rgba(14,11,24,0.58) 0%, rgba(14,11,24,0.18) 48%, rgba(14,11,24,0.32) 100%)',
        }}
      />

      {/* Centered Top Hero Content */}
      <div className="relative z-10 min-h-full w-full flex flex-col items-center px-6 pt-28 sm:pt-36">
        {/* Exact MORPHORA logo wordmark at top center */}
        <header className="flex flex-col items-center">
          <img
            src={morphoraWordmarkUrl}
            alt="MORPHORA"
            draggable={false}
            className="h-11 sm:h-14 md:h-16 w-auto object-contain drop-shadow-[0_0_26px_rgba(146,117,232,0.35)]"
          />
        </header>

        {/* Clean upright serif headings enclosed in white diamonds */}
        <nav
          aria-label="Primary actions"
          className="flex-1 w-full flex flex-col items-center justify-center gap-6 sm:gap-7 pb-28 sm:pb-36 text-center"
        >
          <button
            type="button"
            data-testid="home-create-character"
            onClick={onCreateNew}
            className="group inline-flex items-center justify-center gap-4 sm:gap-5 px-4 py-1.5 bg-transparent border-0 cursor-pointer focus:outline-none"
          >
            <WhiteDiamond />
            <span className="morphora-nav-heading text-sm sm:text-base md:text-lg">
              Create new character
            </span>
            <WhiteDiamond />
          </button>

          <button
            type="button"
            data-testid="home-anime-models"
            onClick={onAnimeModels}
            className="group inline-flex items-center justify-center gap-4 sm:gap-5 px-4 py-1.5 bg-transparent border-0 cursor-pointer focus:outline-none"
          >
            <WhiteDiamond />
            <span className="morphora-nav-heading text-sm sm:text-base md:text-lg">
              Anime models
            </span>
            <WhiteDiamond />
          </button>

          <button
            type="button"
            data-testid="home-saved-projects"
            onClick={onOpenSaved}
            title={
              savedCount > 0 ? `Saved projects (${savedCount})` : 'Saved projects'
            }
            className="group inline-flex items-center justify-center gap-4 sm:gap-5 px-4 py-1.5 bg-transparent border-0 cursor-pointer focus:outline-none"
          >
            <WhiteDiamond />
            <span className="morphora-nav-heading text-sm sm:text-base md:text-lg">
              Saved projects
            </span>
            <WhiteDiamond />
          </button>

          <button
            type="button"
            data-testid="home-animations"
            onClick={() => void handleOpenAnimations()}
            className="group inline-flex items-center justify-center gap-4 sm:gap-5 px-4 py-1.5 bg-transparent border-0 cursor-pointer focus:outline-none"
          >
            <WhiteDiamond />
            <span className="morphora-nav-heading text-sm sm:text-base md:text-lg">
              Animations
            </span>
            <WhiteDiamond />
          </button>
        </nav>
      </div>
    </div>
  );
};
