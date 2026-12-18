import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Bot,
  FileJson,
  Box,
  Camera,
  Code2,
  Eye,
  Image as ImageIcon,
  Scan,
  Scissors,
  Layers,
  Lock,
  Shirt,
  Sparkles,
  SlidersHorizontal,
  Undo2,
  Wand2,
} from 'lucide-react';
import { BODY_MORPH_DEFINITIONS, BODY_PRESETS, HUMANOID_BONE_COUNT_HINT } from './siteFacts';
import { MorphoraEmblem, MorphoraMark, MorphoraWordmarkArt } from '../brand/MorphoraLogo';
import dunesUrl from '../assets/morphora-hero-bg.jpg';
import { GlassPill, type GlassPillItem } from './GlassPill';
import { HeroBackdrop } from './HeroBackdrop';
import { REPO_URL, STUDIO_HREF } from './router';
import { useScrollEffects } from './scrollFx';
import './site.css';

const Github: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 16 16" fill="currentColor" className={className} aria-hidden="true">
    <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
  </svg>
);

const NAV = [
  { id: 'overview', label: 'Overview' },
  { id: 'image-to-3d', label: 'Image → 3D' },
  { id: 'characters', label: 'Characters' },
  { id: 'ai', label: 'AI' },
  { id: 'developers', label: 'Developers' },
] as const;

function scrollToSection(id: string, behavior: ScrollBehavior = 'smooth') {
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  document.getElementById(id)?.scrollIntoView({ behavior: reduce ? 'auto' : behavior, block: 'start' });
}

/** Adds `.is-visible` to `.reveal` children as they scroll into view. */
function useReveal(root: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const host = root.current;
    if (!host) return;
    const targets = host.querySelectorAll<HTMLElement>('.reveal');
    if (!('IntersectionObserver' in window)) {
      targets.forEach((t) => t.classList.add('is-visible'));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            io.unobserve(entry.target);
          }
        }
      },
      { root: host, threshold: 0.15, rootMargin: '0px 0px -40px 0px' },
    );
    targets.forEach((t) => io.observe(t));
    return () => io.disconnect();
  }, [root]);
}

const NAV_PILL: GlassPillItem[] = [
  ...NAV.map((n) => ({ id: n.id, label: n.label })),
  {
    id: 'studio',
    href: STUDIO_HREF,
    testId: 'nav-studio-tab',
    accent: true,
    label: (
      <>
        <span className="h-1.5 w-1.5 rounded-full bg-[#e040fb] shadow-[0_0_8px_#e040fb]" aria-hidden="true" />
        Studio
      </>
    ),
  },
];

const Nav: React.FC<{ scrolled: boolean; section: string | null }> = ({ scrolled, section }) => (
  <header
    className={`site-nav fixed inset-x-0 top-0 z-40 transition-[background-color,transform] duration-300 ${
      scrolled ? 'bg-[#07060b]/70 backdrop-blur-xl border-b border-white/5' : ''
    }`}
  >
    <div className="site-progress" aria-hidden="true" />
    <nav aria-label="Main" className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-5 sm:px-8">
      <a href="#/" className="flex items-center gap-2.5 rounded-full" aria-label="Morphora home" data-testid="site-home-link">
        <MorphoraMark size={36} className="vt-brand" title="Morphora" />
      </a>
      <GlassPill
        label="Sections"
        items={NAV_PILL}
        active={section}
        onSelect={(id) => scrollToSection(id)}
        className="vt-pill mx-auto hidden md:flex"
      />
      <div className="ml-auto flex items-center gap-2 md:ml-0">
        <a
          href={REPO_URL}
          target="_blank"
          rel="noreferrer"
          className="hidden h-9 w-9 place-items-center rounded-full text-[#cfc9e3] hover:bg-white/8 hover:text-white sm:grid"
          aria-label="Morphora on GitHub"
        >
          <Github className="h-[18px] w-[18px]" />
        </a>
        <a
          href={STUDIO_HREF}
          className="site-button-primary inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold text-white"
        >
          Open studio <ArrowRight className="h-3.5 w-3.5" />
        </a>
      </div>
    </nav>
  </header>
);

const STATS: Array<[string, string]> = [
  [`${HUMANOID_BONE_COUNT_HINT}`, 'bone humanoid rig'],
  ['glTF 2.0', 'validated export'],
  ['100%', 'runs on your device'],
];

const Hero: React.FC = () => (
  <section
    id="overview"
    data-scroll="exit"
    className="relative isolate h-[100svh] min-h-[640px] overflow-hidden"
    aria-labelledby="hero-title"
  >
    {/* Layers, back to front: sky and distant city, wordmark, near towers and fog. */}
    <HeroBackdrop className="hero-back absolute inset-0 -z-40" layer="back" />
    <div
      aria-hidden="true"
      className="hero-wordmark pointer-events-none absolute inset-x-0 bottom-[19%] -z-30 flex select-none justify-center px-[3vw]"
    >
      {/* Width capped by height too (the art is ~6.8:1), so it never climbs into the copy. */}
      <MorphoraWordmarkArt className="block h-auto w-[min(92vw,102vh,1500px)]" />
    </div>
    <HeroBackdrop className="pointer-events-none absolute inset-x-0 bottom-0 -z-20 h-[44%]" layer="front" heightFraction={0.44} />
    <div className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-[16%] bg-gradient-to-t from-[#07060b] to-transparent" />

    <div className="hero-copy mx-auto flex max-w-4xl flex-col items-center px-5 pt-[clamp(5.75rem,14vh,10rem)] text-center sm:px-8">
      <a
        href="#/ai"
        onClick={(e) => {
          e.preventDefault();
          scrollToSection('ai');
        }}
        className="site-glass mb-6 inline-flex items-center gap-2 rounded-full py-1 pl-1 pr-3 text-[12px] text-[#e6defc] transition-colors hover:border-[#c9b8ff]/40"
      >
        <span className="rounded-full bg-gradient-to-r from-[#7c5cff] to-[#e040fb] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white">
          New
        </span>
        Works with Claude, Codex &amp; Antigravity
        <ArrowRight className="h-3 w-3 opacity-70" />
      </a>
      <h1
        id="hero-title"
        className="font-display text-balance text-[clamp(2.1rem,min(5.2vw,7.6vh),4.6rem)] font-semibold leading-[1.02] tracking-tight"
      >
        Shape anime characters <span className="site-gradient-text">in real-time 3D.</span>
      </h1>
      <p className="mt-5 max-w-xl text-pretty text-[15.5px] leading-relaxed text-[#c4bed8]">
        A browser studio for rigged, game-ready characters. Sculpt by hand or let your AI assistant drive, then export
        clean glTF in one click.
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <a
          href={STUDIO_HREF}
          data-testid="hero-open-studio"
          className="site-button-primary inline-flex h-12 items-center gap-2 rounded-full px-6 text-[15px] font-semibold text-white"
        >
          Launch the studio <ArrowRight className="h-4 w-4" />
        </a>
        <button
          type="button"
          onClick={() => scrollToSection('ai')}
          className="site-glass inline-flex h-12 items-center gap-2 rounded-full px-5 text-[15px] text-[#efe9ff] transition-colors hover:bg-white/10 cursor-pointer"
        >
          <Bot className="h-4 w-4" /> Connect your AI
        </button>
      </div>
    </div>

    <div className="hero-copy absolute inset-x-0 bottom-0 mx-auto flex max-w-7xl items-end justify-end px-5 pb-[9vh] sm:px-8">
      <dl className="hidden gap-8 text-right md:flex">
        {STATS.map(([value, label]) => (
          <div key={label}>
            <dt className="sr-only">{label}</dt>
            <dd className="font-display text-lg font-semibold">{value}</dd>
            <dd className="text-[11.5px] text-[#a49ebb]">{label}</dd>
          </div>
        ))}
      </dl>
    </div>
  </section>
);

const ProductShot: React.FC = () => {
  const [ok, setOk] = useState(true);
  if (!ok) return null;
  return (
    <div data-scroll="enter" className="product-shot relative z-10 mx-auto -mt-[6vh] max-w-6xl px-5 sm:px-8">
      <div className="absolute inset-x-16 -top-6 h-40 rounded-full bg-[#a64dff]/30 blur-3xl" aria-hidden="true" />
      <figure className="product-shot-frame relative overflow-hidden rounded-2xl border border-white/10 bg-[#0d0b14] shadow-[0_40px_120px_-30px_rgba(124,92,255,0.6)]">
        <div className="flex items-center gap-1.5 border-b border-white/5 px-4 py-2.5">
          <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
          <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
          <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
          <span className="ml-3 text-[11px] text-[#8e88a6]">Morphora Studio</span>
        </div>
        <img
          src={`${import.meta.env.BASE_URL}site/studio.jpg`}
          alt="The Morphora studio: an original netrunner character in the 3D viewport, with body presets, height and morph sliders, and live render stats."
          className="block w-full"
          loading="lazy"
          onError={() => setOk(false)}
        />
      </figure>
    </div>
  );
};

const WORKS_WITH = ['Claude Code', 'Codex', 'Antigravity', 'Three.js', 'glTF 2.0', 'Blender', 'img2threejs', 'TRELLIS', 'Tripo', 'Hyper3D', 'Model Context Protocol', 'WebGL'];

const Marquee: React.FC = () => (
  <section aria-label="Works with" className="mx-auto mt-24 max-w-7xl px-5 sm:mt-28 sm:px-8">
    <p className="text-center text-[11.5px] font-semibold uppercase tracking-[0.24em] text-[#7e7896]">Works with the tools you already use</p>
    <div className="site-marquee mt-6">
      <ul className="site-marquee-track">
        {[...WORKS_WITH, ...WORKS_WITH].map((name, i) => (
          <li key={i} aria-hidden={i >= WORKS_WITH.length} className="font-display shrink-0 px-7 text-[17px] font-medium text-[#8f89a8]">
            {name}
          </li>
        ))}
      </ul>
    </div>
  </section>
);

const STATEMENT =
  'Every character begins as a silhouette. Morphora turns it into a *rigged,* *dressed,* *game-ready* hero, shaped by hand or by the AI you already use.';

const Statement: React.FC = () => {
  const words = STATEMENT.split(' ');
  return (
    <section id="statement" data-scroll="sticky" className="relative h-[190vh] scroll-mt-0" aria-label="What Morphora does">
      <div className="sticky top-0 flex h-[100svh] items-center">
        <p
          className="font-display mx-auto max-w-5xl px-5 text-center text-[clamp(1.7rem,4.2vw,3.6rem)] font-semibold leading-[1.18] tracking-tight sm:px-8"
          style={{ '--n': words.length } as React.CSSProperties}
        >
          {words.map((word, i) => {
            const accent = word.startsWith('*');
            const text = word.replace(/\*/g, '');
            return (
              <React.Fragment key={i}>
                <span className={`statement-word ${accent ? 'site-gradient-text' : ''}`} style={{ '--i': i } as React.CSSProperties}>
                  {text}
                </span>{' '}
              </React.Fragment>
            );
          })}
        </p>
      </div>
    </section>
  );
};

const STEPS = [
  {
    n: '01',
    icon: SlidersHorizontal,
    title: 'Shape',
    body: `${BODY_PRESETS.length} body presets, ${BODY_MORPH_DEFINITIONS.length} morph sliders, limb proportions and height in real metres, on a shared ${HUMANOID_BONE_COUNT_HINT}-bone rig.`,
    visual: 'sliders',
  },
  {
    n: '02',
    icon: Shirt,
    title: 'Dress',
    body: 'Layered clothing fitted to the skeleton, swapped live in the viewport with studio lighting and camera presets.',
    visual: 'outfits',
  },
  {
    n: '03',
    icon: Box,
    title: 'Ship',
    body: 'Export a validated GLB with its skeleton, a schema-checked JSON config, or copy runtime code that respawns it in your game.',
    visual: 'files',
  },
] as const;

const StepVisual: React.FC<{ kind: (typeof STEPS)[number]['visual'] }> = ({ kind }) => {
  if (kind === 'sliders') {
    return (
      <div className="space-y-3.5" aria-hidden="true">
        {[
          ['Height', 0.62, '1.68 m'],
          ['Muscularity', 0.35, '0.35'],
          ['Shoulder width', 0.56, '0.56'],
        ].map(([label, value, shown]) => (
          <div key={label as string}>
            <div className="flex justify-between text-[11.5px] text-[#a8a3bd]">
              <span>{label}</span>
              <span className="font-mono text-[#e6defc]">{shown}</span>
            </div>
            <div className="mt-1.5 h-1.5 rounded-full bg-white/8">
              <div className="h-full rounded-full bg-gradient-to-r from-[#7c5cff] to-[#e040fb]" style={{ width: `${(value as number) * 100}%` }} />
            </div>
          </div>
        ))}
      </div>
    );
  }
  if (kind === 'outfits') {
    return (
      <div className="flex flex-wrap gap-2" aria-hidden="true">
        {['Hoodie', 'Crew tee', 'Academy shirt', 'Gakuran', 'Shorts', 'Trousers'].map((item, i) => (
          <span
            key={item}
            className={`rounded-full border px-3 py-1.5 text-[12px] ${
              i === 0 || i === 4 ? 'border-[#c9b8ff]/40 bg-[#7c5cff]/25 text-white' : 'border-white/10 text-[#a8a3bd]'
            }`}
          >
            {item}
          </span>
        ))}
      </div>
    );
  }
  return (
    <div className="grid grid-cols-3 gap-2" aria-hidden="true">
      {[
        [Box, 'nyx.glb', 'rig + skin'],
        [FileJson, 'nyx.json', 'schema v1'],
        [Code2, 'game.ts', 'runtime'],
      ].map(([Icon, name, note]) => {
        const I = Icon as typeof Box;
        return (
          <div key={name as string} className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <I className="h-4 w-4 text-[#e040fb]" />
            <div className="mt-3 truncate font-mono text-[11.5px] text-[#efe9ff]">{name as string}</div>
            <div className="text-[10.5px] text-[#8e88a6]">{note as string}</div>
          </div>
        );
      })}
    </div>
  );
};

const Story: React.FC = () => (
  <section
    id="how-it-works"
    data-scroll="through"
    className="relative mx-auto max-w-7xl scroll-mt-20 px-5 pt-10 sm:px-8"
    aria-labelledby="story-title"
  >
    <div className="grid gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:gap-20">
      <div className="self-start lg:sticky lg:top-32">
        <p className="reveal text-[12px] font-semibold uppercase tracking-[0.22em] text-[#c084fc]">How it works</p>
        <h2 id="story-title" className="reveal font-display mt-4 text-[clamp(2rem,4.4vw,3.8rem)] font-semibold leading-[1.02] tracking-tight">
          From a silhouette to a character you can <span className="site-gradient-text">ship.</span>
        </h2>
        <p className="reveal mt-5 max-w-md text-[15px] leading-relaxed text-[#a8a3bd]">
          Three steps, one shared rig. Everything you change is a single undo step, and nothing leaves your browser.
        </p>
        <div className="story-rail mt-10 hidden lg:block" aria-hidden="true">
          <span />
        </div>
      </div>
      <ol className="space-y-6 lg:space-y-[18vh] lg:py-[12vh]">
        {STEPS.map((step) => (
          <li key={step.n} data-scroll="through" className="story-step site-card rounded-3xl p-7 sm:p-9">
            <div className="flex items-center justify-between">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#7c5cff]/15 text-[#c9b8ff]">
                <step.icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="font-display text-[13px] text-[#6f6987]">{step.n} / 03</span>
            </div>
            <h3 className="font-display mt-8 text-3xl font-semibold">{step.title}</h3>
            <p className="mt-3 max-w-md text-[15px] leading-relaxed text-[#a8a3bd]">{step.body}</p>
            <div className="mt-8 border-t border-white/8 pt-6">
              <StepVisual kind={step.visual} />
            </div>
          </li>
        ))}
      </ol>
    </div>
  </section>
);

const ImageTo3D: React.FC = () => (
  <section id="image-to-3d" className="relative mx-auto max-w-7xl scroll-mt-20 px-5 pt-32 sm:px-8 sm:pt-40" aria-labelledby="i23-title">
    <div className="grid items-center gap-14 lg:grid-cols-2">
      <div>
        <p className="reveal text-[12px] font-semibold uppercase tracking-[0.22em] text-[#c084fc]">Image → 3D</p>
        <h2 id="i23-title" className="reveal font-display mt-4 text-[clamp(1.9rem,3.8vw,3.2rem)] font-semibold leading-[1.05] tracking-tight">
          Drop a photo. <br />
          Hold the prop.
        </h2>
        <p className="reveal mt-5 max-w-lg text-[15px] leading-relaxed text-[#a8a3bd]">
          Pin a reference photo over the viewport, let your assistant rebuild the object with{' '}
          <a href="https://github.com/img2threejs/img2threejs" target="_blank" rel="noreferrer" className="text-[#d9ccff] underline decoration-white/20 underline-offset-4 hover:decoration-white/60">
            img2threejs
          </a>
          , and it lands in your character's hand, on their back or beside them. Every model is checked before it
          loads: no external files, sane size limits.
        </p>
        <ul className="mt-8 space-y-3">
          {[
            [ImageIcon, 'Reference card or translucent overlay to match silhouettes'],
            [Layers, 'Attach to hands, back, head or hips, scaled in real metres'],
            [Box, 'Bring GLBs from img2threejs, TRELLIS, Tripo, Hyper3D or Blender'],
          ].map(([Icon, text], i) => {
            const I = Icon as typeof ImageIcon;
            return (
              <li key={i} className="reveal flex items-start gap-3 text-[14.5px] text-[#d6d0ea]" style={{ '--reveal-delay': `${i * 90}ms` } as React.CSSProperties}>
                <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-[#7c5cff]/15 text-[#c9b8ff]">
                  <I className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                {text as string}
              </li>
            );
          })}
        </ul>
      </div>
      <div className="reveal relative" aria-hidden="true">
        <div className="site-grid-bg absolute inset-0 sm:-inset-10" />
        <div data-scroll="through" className="relative grid grid-cols-[1fr_auto_1fr] items-center gap-4">
          <div className="parallax-slow">
            <figure className="site-card site-float relative aspect-[3/4] overflow-hidden rounded-2xl p-2">
              <img
                src={`${import.meta.env.BASE_URL}site/demo-reference.jpg`}
                alt="Concept image of an original prop: a violet crystal shard circled by two lit metal rings."
                loading="lazy"
                className="h-full w-full rounded-xl object-cover"
              />
              <figcaption className="absolute bottom-4 left-4 rounded-full bg-black/50 px-2.5 py-1 text-[10.5px] text-white/85 backdrop-blur">
                concept.jpg
              </figcaption>
            </figure>
          </div>
          <div className="flex flex-col items-center gap-2 text-[11px] text-[#bdb4dc]">
            <span className="site-glass rounded-full px-3 py-1.5">img2threejs</span>
            <ArrowRight className="h-4 w-4 text-[#e040fb]" />
            <span className="font-mono text-[10px] text-[#8e88a6]">GLB · 3.2k tris</span>
          </div>
          <div className="parallax-fast">
            <figure className="site-card site-float relative aspect-[3/4] overflow-hidden rounded-2xl p-2" style={{ animationDelay: '-3s' }}>
              <div className="h-full w-full overflow-hidden rounded-xl">
                <img
                  src={`${import.meta.env.BASE_URL}site/demo-result.jpg`}
                  alt="The studio viewport: Nyx Vale holding the crystal shard in her right hand."
                  loading="lazy"
                  className="h-full w-full origin-[42%_32%] scale-[1.45] object-cover object-[42%_50%]"
                />
              </div>
              <figcaption className="absolute bottom-4 left-4 rounded-full bg-black/50 px-2.5 py-1 text-[10.5px] text-white/85 backdrop-blur">
                data-shard.glb · right hand
              </figcaption>
            </figure>
          </div>
        </div>
      </div>
    </div>
  </section>
);

const V2_FEATURES: Array<[typeof Eye, string, string]> = [
  [Scissors, 'Hair with motion', 'Twin tails swing with the body, with presets and live tuning.'],
  [Eye, 'Faces that blink', 'Natural blink timing and facial animation on the V2 heads.'],
  [Shirt, 'Garments that fit', 'Modular tops and bottoms fitted to each body revision by ClothEngine.'],
  [Scan, 'Anatomy View', 'Skeleton, weights, normals, clearance and measurements, side by side.'],
];

const V2Characters: React.FC = () => (
  <section id="characters" className="relative mx-auto max-w-7xl scroll-mt-20 px-5 pt-32 sm:px-8 sm:pt-40" aria-labelledby="v2-title">
    <div className="max-w-2xl">
      <p className="reveal flex items-center gap-2.5 text-[12px] font-semibold uppercase tracking-[0.22em] text-[#c084fc]">
        V2 characters
        <span
          data-testid="v2-status"
          className="rounded-full border border-[#c084fc]/30 bg-[#c084fc]/10 px-2 py-0.5 text-[10px] tracking-[0.14em] text-[#e9d5ff]"
        >
          In review
        </span>
      </p>
      <h2 id="v2-title" className="reveal font-display mt-4 text-[clamp(1.9rem,3.8vw,3.2rem)] font-semibold leading-[1.05] tracking-tight">
        Bodies that move, <br />
        clothes that fit.
      </h2>
      <p className="reveal mt-5 text-[15px] leading-relaxed text-[#a8a3bd]">
        The V2 bodies bring illustrated anime faces, hair that follows the motion and garments fitted to the exact body
        revision. Under the hood, every body is measured and every garment is checked for clearance against it.
      </p>
      <p className="reveal mt-4 text-[13px] leading-relaxed text-[#8f89a6]">
        V2 runs in the{' '}
        <a
          href="https://github.com/Arxana04/Morphora#-quick-start"
          target="_blank"
          rel="noreferrer"
          className="text-[#c9b8ff] underline decoration-[#c9b8ff]/40 underline-offset-2 hover:decoration-[#c9b8ff]"
        >
          local development studio
        </a>{' '}
        today. It joins the web studio once its models pass StyleGuard review; until then the web studio uses the approved
        V1 bodies.
      </p>
    </div>

    <div data-scroll="through" className="mt-14 grid gap-5 lg:grid-cols-[0.8fr_1.2fr]">
      <figure className="reveal parallax-slow site-card relative aspect-[4/5] overflow-hidden rounded-2xl p-2 lg:aspect-auto">
        <img
          src={`${import.meta.env.BASE_URL}site/v2-hair.jpg`}
          alt="A V2 female character from a three-quarter view, with purple twin tails, a white tee and dark shorts."
          loading="lazy"
          className="h-full w-full rounded-xl object-cover object-[50%_30%]"
        />
        <figcaption className="absolute bottom-4 left-4 rounded-full bg-black/50 px-2.5 py-1 text-[10.5px] text-white/85 backdrop-blur">
          Anya V2 · twin tails
        </figcaption>
      </figure>
      <figure className="reveal parallax-fast site-card relative overflow-hidden rounded-2xl p-2" style={{ '--reveal-delay': '90ms' } as React.CSSProperties}>
        <img
          src={`${import.meta.env.BASE_URL}site/v2-anatomy.jpg`}
          alt="The studio with the Anatomy View open: visualisation modes, camera presets and an ortho-sheet export beside the character."
          loading="lazy"
          className="h-full w-full rounded-xl object-cover object-left-top"
        />
        <figcaption className="absolute bottom-4 left-4 rounded-full bg-black/50 px-2.5 py-1 text-[10.5px] text-white/85 backdrop-blur">
          Anatomy View · developer mode
        </figcaption>
      </figure>
    </div>

    <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {V2_FEATURES.map(([Icon, title, text], i) => (
        <li
          key={title}
          className="reveal site-glass rounded-2xl p-5"
          style={{ '--reveal-delay': `${i * 80}ms` } as React.CSSProperties}
        >
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#7c5cff]/15 text-[#c9b8ff]">
            <Icon className="h-4 w-4" aria-hidden="true" />
          </span>
          <h3 className="mt-4 text-[15px] font-semibold text-[#f3f0fb]">{title}</h3>
          <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#a8a3bd]">{text}</p>
        </li>
      ))}
    </ul>
  </section>
);

const TRANSCRIPT: Array<[string, string]> = [
  ['you', 'Make my character an athletic 1.82 m swordsman with tanned skin, then show me a 3/4 view.'],
  ['tool', 'morphora_update_character  preset → male_athletic · height → 1.82 m · skinTone → #C68B59'],
  ['tool', 'morphora_screenshot  threeQuarterRight · 675×1024'],
  ['ai', 'Done. He reads athletic now; want a darker hoodie or a sword in his right hand?'],
];

const AiSection: React.FC = () => (
  <section id="ai" className="relative mx-auto max-w-7xl scroll-mt-20 px-5 pt-32 sm:px-8 sm:pt-40" aria-labelledby="ai-title">
    <div className="grid items-center gap-14 lg:grid-cols-[1fr_1.1fr]">
      <div className="lg:order-2">
        <p className="reveal text-[12px] font-semibold uppercase tracking-[0.22em] text-[#c084fc]">AI assistant</p>
        <h2 id="ai-title" className="reveal font-display mt-4 text-[clamp(1.9rem,3.8vw,3.2rem)] font-semibold leading-[1.05] tracking-tight">
          Your AI, <span className="site-gradient-text">inside the studio.</span>
        </h2>
        <p className="reveal mt-5 max-w-lg text-[15px] leading-relaxed text-[#a8a3bd]">
          Morphora ships an MCP server. Connect Claude Code, Codex, Antigravity or any MCP client and describe the
          character you want; it edits, looks at the result and iterates with you.
        </p>
        <div className="reveal mt-6 flex flex-wrap gap-2">
          {['Claude Code', 'Codex', 'Antigravity', 'Any MCP client'].map((name) => (
            <span key={name} className="site-glass rounded-full px-3 py-1.5 text-[12.5px] text-[#e6defc]">
              {name}
            </span>
          ))}
        </div>
        <dl className="mt-9 grid grid-cols-2 gap-5">
          {[
            [Wand2, '12 tools', 'Edit, screenshot, import, export'],
            [Undo2, 'One undo', 'Every AI edit is a single step'],
            [Camera, 'Sees its work', 'Viewport screenshots from any angle'],
            [Lock, 'Local only', 'Token-protected, never leaves your machine'],
          ].map(([Icon, title, body], i) => {
            const I = Icon as typeof Wand2;
            return (
              <div key={i} className="reveal" style={{ '--reveal-delay': `${i * 80}ms` } as React.CSSProperties}>
                <dt className="flex items-center gap-2 text-[14px] font-semibold">
                  <I className="h-4 w-4 text-[#e040fb]" aria-hidden="true" /> {title as string}
                </dt>
                <dd className="mt-1 text-[13px] text-[#9f99b6]">{body as string}</dd>
              </div>
            );
          })}
        </dl>
      </div>
      <figure className="reveal site-card overflow-hidden rounded-2xl shadow-[0_30px_100px_-40px_rgba(224,64,251,0.55)] lg:order-1">
        <div className="flex items-center gap-2 border-b border-white/5 px-4 py-2.5 text-[11px] text-[#8e88a6]">
          <Sparkles className="h-3.5 w-3.5 text-[#c9b8ff]" aria-hidden="true" /> assistant · morphora (MCP)
        </div>
        <div className="space-y-4 p-5 font-mono text-[12.5px] leading-relaxed">
          {TRANSCRIPT.map(([who, text], i) => (
            <div key={i} className="flex gap-3">
              <span
                className={`w-10 shrink-0 text-[11px] uppercase tracking-wider ${
                  who === 'you' ? 'text-[#8e88a6]' : who === 'tool' ? 'text-[#7c5cff]' : 'text-[#e040fb]'
                }`}
              >
                {who}
              </span>
              <span className={who === 'tool' ? 'text-[#b9b3cf]' : 'text-[#f1ecff]'}>{text}</span>
            </div>
          ))}
          <div className="flex gap-3">
            <span className="w-10 shrink-0 text-[11px] uppercase tracking-wider text-[#8e88a6]">you</span>
            <span className="site-caret inline-block h-4 w-2 bg-[#c9b8ff]" />
          </div>
        </div>
        <figcaption className="sr-only">An example assistant session editing a Morphora character.</figcaption>
      </figure>
    </div>
  </section>
);

const SNIPPET = `import { spawnCharacter } from '@character-studio/character-runtime';

const hero = await spawnCharacter({
  config,                 // exported from the studio
  position: [0, 0, 0],
});
scene.add(hero.object3D);  // rigged, skinned, ready to animate`;

const Developers: React.FC = () => (
  <section id="developers" className="relative mx-auto max-w-7xl scroll-mt-20 px-5 pt-32 sm:px-8 sm:pt-40" aria-labelledby="dev-title">
    <div className="grid items-start gap-14 lg:grid-cols-2">
      <div>
        <p className="reveal text-[12px] font-semibold uppercase tracking-[0.22em] text-[#c084fc]">Developers</p>
        <h2 id="dev-title" className="reveal font-display mt-4 text-[clamp(1.9rem,3.8vw,3.2rem)] font-semibold leading-[1.05] tracking-tight">
          Characters as data. <br /> Runtime as a package.
        </h2>
        <p className="reveal mt-5 max-w-lg text-[15px] leading-relaxed text-[#a8a3bd]">
          A typed TypeScript monorepo on Three.js. Configs are versioned and validated; assets are checked before they
          load; the same runtime powers the studio and your game.
        </p>
        <p className="reveal mt-8 text-[12px] text-[#8e88a6]">
          Packages under <code className="text-[#c9b8ff]">@character-studio/*</code>
        </p>
        <div className="reveal mt-3 grid grid-cols-2 gap-2 text-[12.5px] sm:grid-cols-3">
          {['shared-types', 'asset-registry', 'asset-loader', 'character-assembler', 'character-exporter', 'character-runtime'].map((pkg) => (
            <code key={pkg} className="site-glass truncate rounded-lg px-3 py-2 text-[#d9ccff]">
              {pkg}
            </code>
          ))}
        </div>
      </div>
      <figure className="reveal site-card overflow-hidden rounded-2xl">
        <div className="flex items-center gap-2 border-b border-white/5 px-4 py-2.5 text-[11px] text-[#8e88a6]">
          <Code2 className="h-3.5 w-3.5 text-[#c9b8ff]" aria-hidden="true" /> game.ts
        </div>
        <pre className="overflow-x-auto p-5 text-[12.5px] leading-relaxed text-[#e5defa]">
          <code>{SNIPPET}</code>
        </pre>
        <figcaption className="border-t border-white/5 px-5 py-3 text-[12px] text-[#8e88a6]">
          Or click <b className="text-[#d9ccff]">Copy runtime code</b> in the studio to get this with your character filled in.
        </figcaption>
      </figure>
    </div>
  </section>
);

const FinalCta: React.FC = () => (
  <section className="mx-auto max-w-7xl px-5 pt-32 sm:px-8 sm:pt-40">
    <div
      data-scroll="enter"
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`);
        e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`);
      }}
      className="cta-band reveal site-glow-band relative isolate overflow-hidden rounded-[32px] border border-white/10 px-8 py-20 text-center sm:py-28"
    >
      <img src={dunesUrl} alt="" aria-hidden="true" className="cta-dunes absolute inset-0 -z-10 h-full w-full object-cover" />
      <div className="cta-orb cta-orb-a" aria-hidden="true" />
      <div className="cta-orb cta-orb-b" aria-hidden="true" />
      <div className="site-grid-bg absolute inset-0 opacity-60" aria-hidden="true" />
      <div className="cta-sweep" aria-hidden="true" />
      <div className="cta-spotlight" aria-hidden="true" />
      <div className="relative">
        <MorphoraEmblem size={112} className="mx-auto mb-8" />
        <h2 className="font-display mx-auto max-w-3xl text-balance text-[clamp(2rem,5vw,4rem)] font-semibold leading-[1.02] tracking-tight">
          Your next protagonist starts here.
        </h2>
        <p className="mx-auto mt-5 max-w-md text-[15px] text-[#efe6ff]/85">Free, open source, and running in your browser in seconds.</p>
        <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
          <a
            href={STUDIO_HREF}
            className="cta-shine relative inline-flex h-12 items-center gap-2 overflow-hidden rounded-full bg-white px-7 text-[15px] font-semibold text-[#160f26] shadow-[0_10px_40px_-10px_rgba(255,255,255,0.6)] transition-transform duration-300 hover:-translate-y-0.5 active:scale-[0.97]"
          >
            Launch the studio <ArrowRight className="h-4 w-4" />
          </a>
          <a
            href={REPO_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-12 items-center gap-2 rounded-full border border-white/25 bg-black/20 px-6 text-[15px] text-white backdrop-blur transition-colors hover:bg-black/35"
          >
            <Github className="h-4 w-4" /> Star on GitHub
          </a>
        </div>
      </div>
    </div>
  </section>
);

const doc = (path: string) => `${REPO_URL}/blob/main/${path}`;

const FOOTER_COLUMNS: Array<{ title: string; links: Array<{ label: string; href: string; section?: string; external?: boolean }> }> = [
  {
    title: 'Product',
    links: [
      { label: 'Studio', href: STUDIO_HREF },
      { label: 'How it works', href: '#/how-it-works', section: 'how-it-works' },
      { label: 'Image → 3D', href: '#/image-to-3d', section: 'image-to-3d' },
      { label: 'AI assistant', href: '#/ai', section: 'ai' },
    ],
  },
  {
    title: 'Developers',
    links: [
      { label: 'Architecture', href: doc('docs/ARCHITECTURE.md'), external: true },
      { label: 'Character schema', href: doc('docs/CHARACTER_SCHEMA.md'), external: true },
      { label: 'Skeleton spec', href: doc('docs/SKELETON_SPEC.md'), external: true },
      { label: 'MCP server', href: doc('packages/morphora-mcp/README.md'), external: true },
    ],
  },
  {
    title: 'Community',
    links: [
      { label: 'GitHub', href: REPO_URL, external: true },
      { label: 'Contributing', href: doc('CONTRIBUTING.md'), external: true },
      { label: 'Code of conduct', href: doc('CODE_OF_CONDUCT.md'), external: true },
      { label: 'Report an issue', href: `${REPO_URL}/issues/new/choose`, external: true },
    ],
  },
];

const Footer: React.FC<{ onBackToTop: () => void }> = ({ onBackToTop }) => (
  <footer className="site-footer relative mt-32 overflow-hidden border-t border-white/[0.06]" aria-labelledby="footer-title">
    <h2 id="footer-title" className="sr-only">Morphora</h2>
    <div className="footer-glow" aria-hidden="true" />
    <div className="relative mx-auto grid max-w-7xl grid-cols-2 gap-x-8 gap-y-12 px-5 pt-20 sm:px-8 lg:grid-cols-[1.5fr_1fr_1fr_1fr]">
      <div className="col-span-2 max-w-sm lg:col-span-1">
        <a href="#/" onClick={(e) => { e.preventDefault(); onBackToTop(); }} className="inline-flex items-center gap-2.5 rounded-full" aria-label="Back to the top of the Morphora home page">
          <MorphoraMark size={48} title="Morphora" />
        </a>
        <p className="mt-5 text-[14.5px] leading-relaxed text-[#a8a3bd]">
          The open character studio for anime-style 3D. Shape, dress and ship rigged characters, by hand or with your AI.
        </p>
        <div className="mt-7 flex flex-wrap gap-2.5">
          <a href={STUDIO_HREF} className="site-button-primary inline-flex h-10 items-center gap-1.5 rounded-full px-5 text-[13.5px] font-semibold text-white">
            Open studio <ArrowRight className="h-3.5 w-3.5" />
          </a>
          <a href={REPO_URL} target="_blank" rel="noreferrer" className="site-glass inline-flex h-10 items-center gap-2 rounded-full px-4 text-[13.5px] text-[#efe9ff] transition-colors hover:bg-white/10">
            <Github className="h-4 w-4" /> Star on GitHub
          </a>
        </div>
        <p className="mt-7 inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/[0.06] px-3 py-1 text-[12px] text-emerald-200/90">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" aria-hidden="true" />
          Runs entirely in your browser
        </p>
      </div>
      {FOOTER_COLUMNS.map((column) => (
        <nav key={column.title} aria-label={column.title}>
          <h3 className="text-[12px] font-semibold uppercase tracking-[0.18em] text-[#7e7896]">{column.title}</h3>
          <ul className="mt-5 space-y-3">
            {column.links.map((link) => (
              <li key={link.label}>
                <a
                  href={link.href}
                  {...(link.external ? { target: '_blank', rel: 'noreferrer' } : {})}
                  onClick={
                    link.section
                      ? (e) => {
                          e.preventDefault();
                          scrollToSection(link.section!);
                        }
                      : undefined
                  }
                  className="group inline-flex items-center gap-1 text-[14px] text-[#cfc9e3] transition-colors hover:text-white"
                >
                  {link.label}
                  {link.external && <ArrowUpRight className="h-3 w-3 opacity-50 transition-transform group-hover:-translate-y-px group-hover:translate-x-px group-hover:opacity-100" aria-hidden="true" />}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      ))}
    </div>

    <div className="relative mx-auto mt-16 flex max-w-7xl flex-col gap-4 border-t border-white/[0.06] px-5 py-6 text-[12.5px] text-[#7e7896] sm:flex-row sm:items-center sm:px-8">
      <p>© 2026 Morphora contributors. Released under the MIT License.</p>
      <p className="sm:ml-auto">Built with Three.js, React and glTF.</p>
      <button
        type="button"
        onClick={onBackToTop}
        className="inline-flex items-center gap-1.5 self-start rounded-full border border-white/10 px-3 py-1.5 text-[#cfc9e3] transition-colors hover:border-white/25 hover:text-white cursor-pointer sm:self-auto"
      >
        Back to top <ArrowUp className="h-3.5 w-3.5" />
      </button>
    </div>

    <div data-scroll="in-view" aria-hidden="true" className="footer-wordmark pointer-events-none select-none px-4 sm:px-8">
      {/* Mahi's wordmark as vector art: crisp at any width. */}
      <MorphoraWordmarkArt className="footer-wordmark-img mx-auto block h-auto w-full max-w-[1600px]" />
    </div>
  </footer>
);

export const Landing: React.FC = () => {
  const rootRef = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const [section, setSection] = useState<string | null>(null);
  useReveal(rootRef);
  useScrollEffects(rootRef);

  useEffect(() => {
    document.title = 'Morphora — Shape anime characters in real-time 3D';
    const root = rootRef.current;
    if (!root) return;
    const onScroll = () => {
      setScrolled(root.scrollTop > 24);
      // The nav highlight rests on the section that owns the upper part of the screen.
      let current: string | null = null;
      for (const item of NAV) {
        const el = document.getElementById(item.id);
        if (el && el.getBoundingClientRect().top <= window.innerHeight * 0.4) current = item.id;
      }
      setSection(current);
    };
    onScroll();
    root.addEventListener('scroll', onScroll, { passive: true });
    // Deep links such as #/ai scroll to their section.
    const section = /^#\/([a-z0-9-]+)$/.exec(window.location.hash)?.[1];
    let cancelled = false;
    if (section) {
      const jump = () => !cancelled && scrollToSection(section, 'auto');
      requestAnimationFrame(jump);
      // Web fonts change section heights; land on the section again once they are in.
      void document.fonts?.ready.then(() => requestAnimationFrame(jump));
    }
    return () => {
      cancelled = true;
      root.removeEventListener('scroll', onScroll);
    };
  }, []);

  return (
    <div ref={rootRef} className="site" data-testid="landing-page">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-white focus:px-4 focus:py-2 focus:text-black">
        Skip to content
      </a>
      <Nav scrolled={scrolled} section={section} />
      <main id="main">
        <Hero />
        <ProductShot />
        <Marquee />
        <Statement />
        <Story />
        <ImageTo3D />
        <V2Characters />
        <AiSection />
        <Developers />
        <FinalCta />
      </main>
      <Footer onBackToTop={() => rootRef.current?.scrollTo({ top: 0, behavior: 'smooth' })} />
    </div>
  );
};
