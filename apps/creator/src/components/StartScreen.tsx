import {director} from '../presence/director';
import { ThemeToggle } from './StudioTheme';
import React from 'react';
import { ArrowLeft, ArrowRight, FolderOpen, Upload } from 'lucide-react';
import { MorphoraWordmark } from '../brand/MorphoraLogo';
import { GlassPill } from '../site/GlassPill';
import { pickerBodies } from '../store/newStudioConfig';
import { useCreatorStore } from '../store/useCreatorStore';

const AnimeModels = React.lazy(() => import('../animeModels/AnimeModels'));
const NonHumanLibrary = React.lazy(() => import('../nonHuman/NonHumanLibrary'));

interface StartScreenProps {
  cardRefs: Record<keyof typeof pickerBodies, React.Ref<HTMLDivElement>>;
  selectCard: (gender: keyof typeof pickerBodies) => void;
  onOpenLibrary: () => void;
  onOpenImport: () => void;
  /** Library to open first (from the home menu). */
  motion?: boolean;
  initialLibrary?: 'anime' | 'nonhuman' | null;
  /** Returns to the studio home menu. */
  onBackToHome?: () => void;
}

const choices = [
  {id:'male', title:'Male', description:'Shape Alex and style his outfit.', testId:'choose-archetype-male'},
  {id:'female', title:'Female', description:'Customize Anya’s look and hair.', testId:'choose-archetype-female'},
  {id:'anime', title:'Anime models', description:'Edit the cast and try out moves.', testId:'choose-anime-models'},
  {id:'nonhuman', title:'Non-human', description:'Explore Orbit, a robotic companion.', testId:'choose-archetype-nonhuman'},
] as const;

export const StartScreen: React.FC<StartScreenProps> = ({ cardRefs, selectCard, onOpenLibrary, onOpenImport, motion, initialLibrary = null, onBackToHome }) => {
  const savedCount = useCreatorStore((s) => s.savedCharacters.length);

  const [library, setLibrary] = React.useState<'anime' | 'nonhuman' | null>(initialLibrary);
  // A library opened from the home menu closes back to the menu.
  const closeLibrary = () => (initialLibrary && onBackToHome ? onBackToHome() : setLibrary(null));
  if (library) {
    return (
      <React.Suspense
        fallback={
          <div className="grid h-screen w-screen place-items-center bg-[#07060b] text-sm text-[#A19CB5]" role="status">
            Loading library…
          </div>
        }
      >
        {library === 'anime' ? <AnimeModels motion={motion} close={closeLibrary} /> : <NonHumanLibrary close={closeLibrary} />}
      </React.Suspense>
    );
  }

  return (
    <div data-testid="start-screen" className="relative h-screen w-screen overflow-auto bg-[#07060b] text-[#F5F3FB]">
      <div aria-hidden="true" className="studio-start-glow pointer-events-none absolute inset-x-0 top-0 h-[70vh]" />
      <div aria-hidden="true" className="studio-grid pointer-events-none absolute inset-x-0 top-0 h-[70vh]" />

      <header className="relative mx-auto flex h-16 max-w-6xl items-center justify-between gap-1 px-2 sm:px-6">
        <div className="flex items-center gap-5">
          {onBackToHome && (
            <button
              type="button"
              data-testid="start-back-home-btn"
              onClick={onBackToHome}
              className="flex h-9 items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-3 text-xs text-[#A19CB5] transition-colors hover:border-[#7C5CFF]/60 hover:text-[#F5F3FB] cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Menu
            </button>
          )}
          <a
            href="#/"
            aria-label="Morphora home"
            data-testid="studio-home-link"
            className="hidden sm:block rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#7C5CFF]"
          >
            <MorphoraWordmark />
          </a>
          <GlassPill
            label="Site"
            active="studio"
            items={[
              { id: 'home', label: 'Home', href: '#/' },
              { id: 'studio', label: 'Studio', href: '#/studio', accent: true },
            ]}
            className="vt-pill hidden lg:flex"
          />
        </div>

        <div className="flex items-center gap-2">
          <ThemeToggle />
        <button
            type="button"
            data-testid="start-open-library-btn"
            onClick={onOpenLibrary}
            className="flex h-9 items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-3.5 text-xs text-[#F5F3FB] transition-colors hover:border-[#7C5CFF]/60 cursor-pointer"
          >
            <FolderOpen className="h-3.5 w-3.5 text-[#B4A2FF]" />
            <span className="sr-only min-[450px]:not-sr-only">Open saved {savedCount > 0 ? `(${savedCount})` : ''}</span>
          </button>
          <button
            type="button"
            data-testid="start-import-btn"
            onClick={onOpenImport}
            className="flex h-9 items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-3.5 text-xs text-[#F5F3FB] transition-colors hover:border-[#7C5CFF]/60 cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5 text-[#B4A2FF]" />
            <span className="sr-only min-[450px]:not-sr-only">Import JSON</span>
          </button>
        </div>
      </header>

      <main className="studio-choices">
        <h1>Who are you creating today?</h1>
        <p>Choose a starting point for your character.</p>
        <div className="studio-choice-grid">
          {choices.map(({ id, title, description, testId }) => (
            <button type="button" key={id} data-testid={testId}
              onClick={(event) => {
                if(director.intro)return;
                if (id === 'male' || id === 'female') {
                  const button = event.currentTarget;
                  selectCard(id);
                  button.dataset.selected = 'true';
                  const rect = button.getBoundingClientRect();
                  button.style.setProperty('--center-x', (innerWidth/2 - rect.x - rect.width/2) + 'px');
                  button.style.setProperty('--center-y', (innerHeight/2 - rect.y - rect.height/2) + 'px');
                  director.start(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
                  useCreatorStore.getState().enterStudioWithGender(id, pickerBodies[id], '2.0.0');
                } else setLibrary(id);
              }}>
              {id === 'male' || id === 'female' ? <div className="character-card" inert aria-hidden="true" ref={cardRefs[id]} /> :
              <img src={import.meta.env.BASE_URL+'site/studio/'+(id==='nonhuman'?'orbit':id)+'.webp'} alt="" />}
              <span>{title}<ArrowRight size={18}/></span>
              <small>{description}</small>
            </button>
          ))}
        </div>
      </main>
    </div>
  );
};
