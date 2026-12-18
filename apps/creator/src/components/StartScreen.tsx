import React from 'react';
import { ArrowLeft, ArrowRight, Bot, FolderOpen, LibraryBig, PawPrint, Upload } from 'lucide-react';
import { MorphoraWordmark } from '../brand/MorphoraLogo';
import { GlassPill } from '../site/GlassPill';
import { enterStudio } from '../runtime/studioActions';
import { useCreatorStore } from '../store/useCreatorStore';

const AnimeModels = React.lazy(() => import('../animeModels/AnimeModels'));
const NonHumanLibrary = React.lazy(() => import('../nonHuman/NonHumanLibrary'));

interface StartScreenProps {
  onOpenLibrary: () => void;
  onOpenImport: () => void;
  /** Library to open first (from the home menu). */
  initialLibrary?: 'anime' | 'nonhuman' | null;
  /** Returns to the studio home menu. */
  onBackToHome?: () => void;
}

const ARCHETYPES = [
  {
    gender: 'male' as const,
    title: 'Male',
    blurb: 'Semi-realistic anime male base on the humanoid_v1 rig.',
    presets: ['Slim', 'Lean', 'Athletic', 'Muscular', 'Heavy'],
    image: 'archetype-male.jpg',
  },
  {
    gender: 'female' as const,
    title: 'Female',
    blurb: 'Semi-realistic anime female base on the humanoid_v1 rig.',
    presets: ['Petite', 'Slim', 'Athletic', 'Strong', 'Full-bodied'],
    image: 'archetype-female.jpg',
  },
];

const LIBRARIES = [
  {
    id: 'anime' as const,
    testId: 'choose-anime-models',
    title: 'Anime Models',
    blurb: 'Ready-made anime characters. Sculpt, recolour, pose and export GLB.',
    Icon: LibraryBig,
    backdrop: 'bg-[radial-gradient(70%_120%_at_100%_0%,rgba(224,64,251,0.32),transparent_60%),radial-gradient(70%_120%_at_0%_100%,rgba(124,92,255,0.3),transparent_60%)]',
  },
  {
    id: 'nonhuman' as const,
    testId: 'choose-archetype-nonhuman',
    title: 'Non-human',
    blurb: 'Creatures, mecha, demi-humans and robots. Preview in 3D and download GLB.',
    Icon: PawPrint,
    backdrop: 'bg-[radial-gradient(70%_120%_at_100%_0%,rgba(91,140,255,0.3),transparent_60%),radial-gradient(70%_120%_at_0%_100%,rgba(176,92,255,0.3),transparent_60%)]',
  },
];

/** Real renders of each base body (scripts/capture-site-assets.mjs); hidden if missing. */
const ArchetypeRender: React.FC<{ src: string; alt: string }> = ({ src, alt }) => {
  const [ok, setOk] = React.useState(true);
  if (!ok) {
    return <div className="absolute inset-0 bg-[radial-gradient(60%_60%_at_50%_40%,#3b1d78_0%,#140f22_70%)]" aria-hidden="true" />;
  }
  return (
    <img
      src={`${import.meta.env.BASE_URL}site/${src}`}
      alt={alt}
      onError={() => setOk(false)}
      className="absolute inset-0 h-full w-full object-cover object-[50%_35%] transition-transform duration-700 ease-out group-hover:scale-[1.04]"
    />
  );
};

export const StartScreen: React.FC<StartScreenProps> = ({ onOpenLibrary, onOpenImport, initialLibrary = null, onBackToHome }) => {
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
        {library === 'anime' ? <AnimeModels close={closeLibrary} /> : <NonHumanLibrary close={closeLibrary} />}
      </React.Suspense>
    );
  }

  return (
    <div data-testid="start-screen" className="relative h-screen w-screen overflow-auto bg-[#07060b] text-[#F5F3FB]">
      <div aria-hidden="true" className="studio-start-glow pointer-events-none absolute inset-x-0 top-0 h-[70vh]" />
      <div aria-hidden="true" className="studio-grid pointer-events-none absolute inset-x-0 top-0 h-[70vh]" />

      <header className="relative mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-6">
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
            className="rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#7C5CFF]"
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
            className="vt-pill hidden sm:flex"
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="start-open-library-btn"
            onClick={onOpenLibrary}
            className="flex h-9 items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-3.5 text-xs text-[#F5F3FB] transition-colors hover:border-[#7C5CFF]/60 cursor-pointer"
          >
            <FolderOpen className="h-3.5 w-3.5 text-[#B4A2FF]" />
            Open saved {savedCount > 0 ? `(${savedCount})` : ''}
          </button>
          <button
            type="button"
            data-testid="start-import-btn"
            onClick={onOpenImport}
            className="flex h-9 items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-3.5 text-xs text-[#F5F3FB] transition-colors hover:border-[#7C5CFF]/60 cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5 text-[#B4A2FF]" />
            Import JSON
          </button>
        </div>
      </header>

      <main className="relative mx-auto max-w-6xl px-6 pb-16 pt-10 sm:pt-14">
        <div className="studio-rise max-w-2xl">
          <p className="text-[11.5px] font-semibold uppercase tracking-[0.22em] text-[#C084FC]">New character</p>
          <h1 className="font-display mt-3 text-[clamp(1.9rem,4vw,3.1rem)] font-semibold leading-[1.05] tracking-tight">
            Who are you creating <span className="bg-gradient-to-r from-[#C9B8FF] via-[#F06BF5] to-[#FF9AD5] bg-clip-text text-transparent">today?</span>
          </h1>
          <p className="mt-3 text-[14.5px] leading-relaxed text-[#A19CB5]">
            Pick a base body to open the studio. You can change presets, proportions, height and clothing at any time.
          </p>
        </div>

        <div className="mt-10 grid gap-5 md:grid-cols-2">
          {ARCHETYPES.map((a, i) => (
            <button
              key={a.gender}
              style={{ '--rise-delay': `${80 + i * 90}ms` } as React.CSSProperties}
              type="button"
              data-testid={`choose-archetype-${a.gender}`}
              onClick={() => void enterStudio(a.gender)}
              className="studio-rise group relative isolate flex min-h-[380px] flex-col justify-end overflow-hidden rounded-3xl border border-white/[0.08] bg-[#0F0D16] p-6 text-left transition-[border-color,box-shadow] duration-300 hover:border-[#7C5CFF]/60 hover:shadow-[0_30px_80px_-30px_rgba(124,92,255,0.6)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B4A2FF] cursor-pointer sm:min-h-[440px]"
            >
              <span className="absolute inset-0 -z-10">
                <ArchetypeRender src={a.image} alt="" />
              </span>
              <span aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-t from-[#07060b] via-[#07060b]/55 to-transparent" />
              <span className="font-display text-2xl font-semibold">{a.title}</span>
              <span className="mt-2 max-w-sm text-[13.5px] leading-relaxed text-[#CCC9DA]">{a.blurb}</span>
              <span className="mt-4 flex flex-wrap gap-1.5">
                {a.presets.map((preset) => (
                  <span key={preset} className="rounded-full border border-white/10 bg-black/30 px-2.5 py-1 text-[11px] text-[#DEDBEA] backdrop-blur">
                    {preset}
                  </span>
                ))}
              </span>
              <span className="mt-6 flex items-center justify-between border-t border-white/10 pt-4 text-[13px] font-medium text-[#DCD3FF]">
                Open the studio
                <span className="grid h-9 w-9 place-items-center rounded-full bg-white/10 transition-colors group-hover:bg-[#7C5CFF]">
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </span>
              </span>
            </button>
          ))}
        </div>

        <div className="mt-5 grid gap-5 md:grid-cols-2">
          {LIBRARIES.map((lib, i) => (
            <button
              key={lib.id}
              style={{ '--rise-delay': `${260 + i * 90}ms` } as React.CSSProperties}
              type="button"
              data-testid={lib.testId}
              onClick={() => setLibrary(lib.id)}
              className="studio-rise group relative isolate flex min-h-[260px] flex-col justify-end overflow-hidden rounded-3xl border border-white/[0.08] bg-[#0F0D16] p-6 text-left transition-[border-color,box-shadow] duration-300 hover:border-[#7C5CFF]/60 hover:shadow-[0_30px_80px_-30px_rgba(124,92,255,0.6)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B4A2FF] cursor-pointer"
            >
              <span aria-hidden="true" className={`absolute inset-0 -z-10 ${lib.backdrop}`} />
              <span aria-hidden="true" className="studio-grid absolute inset-0 -z-10 opacity-60" />
              <span
                aria-hidden="true"
                className="absolute right-6 top-6 grid h-20 w-20 place-items-center rounded-[24px] border border-white/10 bg-white/[0.06] shadow-[0_20px_60px_-20px_rgba(224,64,251,0.55)] backdrop-blur transition-transform duration-500 ease-out group-hover:-translate-y-1 group-hover:rotate-[-4deg]"
              >
                <lib.Icon className="h-9 w-9 text-[#F2D6FF]" strokeWidth={1.4} />
              </span>
              <span className="font-display text-2xl font-semibold">{lib.title}</span>
              <span className="mt-2 max-w-md pr-2 text-[13.5px] leading-relaxed text-[#CCC9DA]">{lib.blurb}</span>
              <span className="mt-6 flex items-center justify-between border-t border-white/10 pt-4 text-[13px] font-medium text-[#DCD3FF]">
                Open the library
                <span className="grid h-9 w-9 place-items-center rounded-full bg-white/10 transition-colors group-hover:bg-[#7C5CFF]">
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </span>
              </span>
            </button>
          ))}
        </div>

        <p className="mt-10 flex items-center gap-2 text-[12.5px] text-[#7E7994]">
          <Bot className="h-4 w-4 text-[#B4A2FF]" aria-hidden="true" />
          Tip: connect Claude Code, Codex or Antigravity from the studio's AI Assistant panel and describe the character you want.
        </p>
      </main>
    </div>
  );
};
