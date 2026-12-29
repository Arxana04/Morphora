import { HairIcon } from '../components/HairIcon';
import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUp,
  Box,
  Camera,
  Code2,
  Eye,
  Image as ImageIcon,
  Scan,
  Layers,
  Lock,
  Menu,
  Shirt,
  Terminal,
  SlidersHorizontal,
  Undo2,
  Wrench,
} from 'lucide-react';
import { BODY_MORPH_DEFINITIONS, BODY_PRESETS, HUMANOID_BONE_COUNT_HINT } from './siteFacts';
import { WORDMARK_WIDTH, WORDMARK_LETTERS, WORDMARK_ACCENTS } from '../brand/wordmarkPaths';
import { MorphoraLineMark } from '../brand/MorphoraLogo';
import { CommunityGallery } from './CommunityGallery';
import { HeroReel } from './HeroReel';
import { REPO_URL, STUDIO_HREF } from './router';
import { useScrollEffects } from './scrollFx';
import '@fontsource-variable/geist';
import '@fontsource-variable/source-serif-4/standard.css';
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
  { id: 'community', label: 'Community' },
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

const Nav: React.FC<{ scrolled: boolean; section: string | null }> = ({ scrolled, section }) => (
  <header
    className={`site-nav fixed inset-x-0 top-0 z-40 transition-[background-color,transform] duration-300 ${
      scrolled ? 'site-nav-light' : ''
    }`}
  >
    <nav aria-label="Main" className="site-shell flex h-20 items-center gap-2 sm:gap-6">
      <a href="#/" onClick={(event) => { event.preventDefault(); scrollToSection('overview'); }} className="flex shrink-0 items-center gap-2.5 rounded-full" aria-label="Morphora home" data-testid="site-home-link">
        <MorphoraLineMark className="vt-brand shrink-0 text-white" />
        <span className="font-serif-display text-[22px] min-[360px]:text-[26px] leading-none tracking-[-0.065em] text-white">Morphora</span>
      </a>
      <ul className="mx-auto hidden items-center gap-7 lg:flex">
        {NAV.filter((n) => n.id !== 'overview').map((n) => (
          <li key={n.id}>
            <a
              href={`#/${n.id}`}
              onClick={(e) => {
                e.preventDefault();
                scrollToSection(n.id);
              }}
              aria-current={section === n.id ? 'true' : undefined}
              className="nav-link whitespace-nowrap text-sm text-white transition-colors hover:text-white aria-[current=true]:text-white"
            >
              {n.label}
            </a>
          </li>
        ))}
      </ul>
      <div className="ml-auto flex items-center gap-2 lg:ml-0">
        <a
          href={REPO_URL}
          target="_blank"
          rel="noreferrer"
          className="hidden h-10 items-center gap-2 whitespace-nowrap px-3 text-sm text-white transition-colors hover:text-white xl:inline-flex"
        >
          <Github className="h-4 w-4" /> GitHub
        </a>
        <a href={STUDIO_HREF} data-testid="nav-studio-tab" className="site-button-lavender inline-flex h-10 items-center whitespace-nowrap rounded-full px-3 text-sm font-medium sm:px-5 sm:text-[15px]">
          Open studio
        </a>
        <button type="button" aria-label="Section menu" popoverTarget="section-menu"
          className="grid size-10 cursor-pointer place-items-center rounded-full border border-white/25 text-white hover:bg-white/15 lg:hidden">
          <Menu size={18} />
        </button>
        <div id="section-menu" popover="auto"
          className="fixed inset-auto right-4 top-[68px] m-0 w-56 rounded-2xl border border-white/15 bg-[#100e18] p-2 text-white shadow-xl lg:hidden">
          {NAV.map(({ id, label }) => (
            <a key={id} href={`#/${id}`} className="block rounded-xl px-4 py-3 text-sm hover:bg-white/10"
              onClick={(event) => {
                event.preventDefault();
                event.currentTarget.closest<HTMLElement>('[popover]')?.hidePopover();
                scrollToSection(id);
              }}>
              {label}
            </a>
          ))}
        </div>
      </div>
    </nav>
  </header>
);

const Hero: React.FC = () => (
  <section
    id="overview"
    data-scroll="exit"
    className="site-hero relative isolate overflow-hidden bg-[#18426a] text-white"
    aria-labelledby="hero-title"
  >
    <HeroReel className="hero-reel absolute inset-0 -z-20" />
    <div aria-hidden="true" className="hero-scrim pointer-events-none absolute inset-0 -z-10" />

    <div className="hero-copy site-shell absolute inset-x-0 bottom-0 pb-10 lg:pb-14">
      <div className="min-w-0">
        <h1 id="hero-title" className="font-serif-display">
          Shape anime characters<br /> in real-time 3D.
        </h1>
        <p className="mt-4 max-w-[546px] text-pretty text-base leading-[1.45] tracking-[-0.03em] sm:text-lg sm:leading-[26px]">
          Morphora is a free, open-source 3D studio in your browser. Sculpt a character, try on outfits and preview animations, then export a rigged model for your game.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-1.5">
          <a
            href={STUDIO_HREF}
            data-testid="hero-open-studio"
            className="site-button-lavender inline-flex h-10 items-center rounded-full px-4 text-sm font-medium"
          >
            Open studio
          </a>
          <button
            type="button"
            onClick={() => scrollToSection('community')}
            className="inline-flex h-10 cursor-pointer items-center rounded-full border border-white/30 bg-black/10 px-4 text-sm font-medium text-white transition-colors hover:bg-white/20"
          >
            View gallery
          </button>
        </div>
      </div>
    </div>
  </section>
);

const PILLARS: Array<{ id: string; name: string; title: string; body: string; cta: [string, string]; more: [string, string] }> = [
  {
    id: 'studio',
    name: 'Morphora Studio',
    title: 'Shape your character in real time.',
    body: 'Adjust proportions, swap outfits and preview animations on the same rig. Your work stays in your browser.',
    cta: ['Open the studio', STUDIO_HREF],
    more: ['How it works', '#how-it-works'],
  },
  {
    id: 'image',
    name: 'Image → 3D',
    title: 'Turn a photo into a 3D prop.',
    body: 'Convert your reference to a GLB with a 3D generator, then attach it to a hand or place it in the scene.',
    cta: ['See the demo', '#image-to-3d'],
    more: ['Open studio', STUDIO_HREF],
  },
  {
    id: 'agents',
    name: 'Morphora for agents',
    title: 'Direct your AI assistant.',
    body: 'Connect an assistant through MCP. Describe a change, review a screenshot and undo any edit in one step.',
    cta: ['Connect MCP', '#ai'],
    more: ['Read the docs', `${REPO_URL}/tree/main/packages/morphora-mcp`],
  },
];

const Pillars: React.FC = () => (
  <section id="platform" aria-labelledby="platform-title" className="site-shell site-section">
    <h2 id="platform-title" className="reveal">One studio.<br />Three ways to create.</h2>
    <div className="mt-10 grid gap-x-4 gap-y-14 md:grid-cols-3">
      {PILLARS.map((p, i) => {
        const go = (href: string) => (e: React.MouseEvent) => {
          if (href.startsWith('#') && !href.startsWith('#/')) {
            e.preventDefault();
            scrollToSection(href.slice(1));
          }
        };
        return (
          <article key={p.id} className="reveal flex flex-col" style={{ transitionDelay: `${i * 90}ms` }}>
            <a href={p.cta[1]} onClick={go(p.cta[1])} className="path-art">
              <span>{p.name}</span>
            </a>
            <h3 className="mt-5 text-xl font-medium leading-tight">{p.title}</h3>
            <p className="mt-3 text-base leading-6 text-[#524e5c]">{p.body}</p>
            <div className="mt-auto flex flex-wrap gap-2 pt-6">
              <a href={p.cta[1]} onClick={go(p.cta[1])} className="inline-flex h-10 items-center rounded-full bg-[#272038] px-4 text-sm font-medium text-white transition-colors hover:bg-[#453960]">
                {p.cta[0]}
              </a>
              <a
                href={p.more[1]}
                onClick={go(p.more[1])}
                {...(p.more[1].startsWith('http') ? { target: '_blank', rel: 'noreferrer' } : {})}
                className="inline-flex h-10 items-center rounded-full border border-black/15 px-4 text-sm font-medium transition-colors hover:border-black/50"
              >
                {p.more[0]}
              </a>
            </div>
          </article>
        );
      })}
    </div>
  </section>
);

const ProductShot: React.FC = () => {
  const [ok, setOk] = useState(true);
  const [showProp, setShowProp] = useState(false);
  if (!ok) return null;
  return (
    <div className="product-shot">
      <figure className="overflow-hidden rounded-2xl bg-[#f7f5fc]">
        <div className="flex items-center justify-center gap-1 border-b border-[#ded8ed] p-2" role="group" aria-label="Studio preview">
          {['Character editor', 'Image → 3D'].map((title, i) => (
            <button key={title} type="button" aria-pressed={showProp === (i === 1)}
              onClick={() => setShowProp(i === 1)}
              className="cursor-pointer rounded-full px-4 py-2 text-xs font-medium text-[#514766] hover:bg-[#eee8fc] aria-pressed:bg-[#e3dafa] aria-pressed:text-[#462194]">
              {title}
            </button>
          ))}
        </div>
        <img
          src={`${import.meta.env.BASE_URL}site/${showProp ? 'studio-prop' : 'studio'}.jpg`}
          alt={showProp
            ? 'Morphora Studio in light mode showing the reference image and a crystal prop attached to the right hand.'
            : 'Morphora Studio in light mode showing a purple-haired character alongside body presets and morph sliders.'}
          width={1440} height={900}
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
  <section aria-label="Works with" className="site-band bg-white text-[#120b22]">
    <div className="site-shell flex flex-col gap-4 py-8 md:flex-row md:items-center md:gap-12">
      <p className="shrink-0 text-[15px] leading-5 md:max-w-[14rem]">
        Built for the tools and formats you already use
      </p>
      <div className="site-marquee min-w-0 flex-1">
        <ul className="site-marquee-track items-center">
          {[...WORKS_WITH, ...WORKS_WITH].map((name, i) => (
            <li
              key={i}
              aria-hidden={i >= WORKS_WITH.length}
              className="shrink-0 px-7 text-2xl font-bold tracking-[-0.045em] text-[#2d2d31]"
            >
              {name}
            </li>
          ))}
        </ul>
      </div>
    </div>
  </section>
);

const STATEMENT = 'Start with a silhouette. Shape it, dress it and see it *move* in the studio.';

const Statement: React.FC = () => {
  const words = STATEMENT.split(' ');
  return (
    <section id="statement" data-scroll="sticky" className="relative h-[125vh]" aria-label="What Morphora does">
      <div className="site-shell sticky top-0 flex h-screen flex-col justify-center gap-8 pt-12">
        <p
          className="max-w-3xl text-balance text-[clamp(1.75rem,3.4vw,3rem)] font-medium leading-[1.1] tracking-[-0.04em]"
          style={{ '--n': words.length } as React.CSSProperties}
        >
          {words.map((word, i) => {
            const accent = word.startsWith('*');
            const text = word.replace(/\*/g, '');
            return (
              <React.Fragment key={i}>
                <span className={`statement-word ${accent ? 'text-[#7441de]' : ''}`} style={{ '--i': i } as React.CSSProperties}>
                  {text}
                </span>{' '}
              </React.Fragment>
            );
          })}
        </p>
        <ProductShot />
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
  },
  {
    n: '02',
    icon: Shirt,
    title: 'Dress',
    body: 'Layered clothing fitted to the skeleton, swapped live in the viewport with studio lighting and camera presets.',
  },
  {
    n: '03',
    icon: Box,
    title: 'Ship',
    body: 'Export a validated GLB with its skeleton, a schema-checked JSON config, or copy runtime code that respawns it in your game.',
  },
] as const;

const Story: React.FC = () => (
  <section id="how-it-works" className="site-shell site-section" aria-labelledby="story-title">
    <h2 id="story-title" className="reveal">How it works</h2>
    <ol className="mt-10 grid gap-8 md:grid-cols-3">
      {STEPS.map((step) => (
        <li key={step.n} className="reveal border-t border-black/15 pt-5">
          <div className="flex items-center justify-between">
            <h3 className="text-xl font-medium">{step.n} &nbsp; {step.title}</h3>
            <step.icon className="size-5" aria-hidden="true" />
          </div>
          <p className="mt-3 max-w-md text-base leading-6 text-[#524e5c]">{step.body}</p>
        </li>
      ))}
    </ol>
  </section>
);

const ImageTo3D: React.FC = () => (
  <section id="image-to-3d" className="site-section bg-[#f7f6fa]" aria-labelledby="i23-title">
    <div className="site-shell grid items-center gap-10 lg:grid-cols-2">
      <div>
        <p className="reveal site-kicker">Image → 3D</p>
        <h2 id="i23-title" className="reveal mt-4">
          Turn a reference image into a 3D prop.
        </h2>
        <p className="reveal site-intro">
          Pin a reference photo over the viewport, let your assistant rebuild the object with{' '}
          <a href="https://github.com/img2threejs/img2threejs" target="_blank" rel="noreferrer" className="text-[#4c2fd1] underline decoration-[#4c2fd1]/30 underline-offset-4 hover:decoration-[#4c2fd1]">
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
              <li key={i} className="reveal flex items-start gap-3 text-[14.5px] text-[#2b2440]" style={{ '--reveal-delay': `${i * 90}ms` } as React.CSSProperties}>
                <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-[#7c5cff]/12 text-[#5b3df0]">
                  <I className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                {text as string}
              </li>
            );
          })}
        </ul>
      </div>
      <div className="reveal relative">
        <div data-scroll="through" className="relative grid grid-cols-[1fr_auto_1fr] items-center gap-1 sm:gap-4">
          <div className="parallax-slow">
            <figure className="site-float relative aspect-[3/4] overflow-hidden rounded-[22px] bg-white p-2 shadow-[0_30px_80px_-30px_rgba(40,20,90,0.35)]">
              <img
                src={`${import.meta.env.BASE_URL}site/demo-reference.jpg`}
                alt="Concept image of an original prop: a violet crystal shard circled by two lit metal rings."
                loading="lazy"
                className="h-full w-full rounded-xl object-cover"
              />
            </figure>
          </div>
          <div className="flex flex-col items-center gap-2 text-[11px] text-[#3a3150]">
            <span className="hidden rounded-full border border-[#120b22]/10 bg-white px-3 py-1.5 shadow-sm sm:inline">Studio import</span>
            <ArrowRight className="h-4 w-4 text-[#5b3df0]" />
            <span className="hidden font-mono text-[10px] text-[#6b6385] sm:inline">GLB · 3.2k tris</span>
          </div>
          <div className="parallax-fast">
            <figure className="site-float relative aspect-[3/4] overflow-hidden rounded-[22px] bg-white p-2 shadow-[0_30px_80px_-30px_rgba(40,20,90,0.35)]" style={{ animationDelay: '-3s' }}>
              <div className="h-full w-full overflow-hidden rounded-xl">
                <img
                  src={`${import.meta.env.BASE_URL}site/demo-result.jpg`}
                  alt="The studio viewport: Nyx Vale holding the crystal shard in her right hand."
                  loading="lazy"
                  className="h-full w-full origin-[50%_8%] scale-[1.25] object-cover"
                />
              </div>
            </figure>
          </div>
        </div>
      </div>
    </div>
  </section>
);

const V2_FEATURES: Array<[typeof Eye, string, string]> = [
  [HairIcon, 'Hair with motion', 'Twin tails swing with the body, with presets and live tuning.'],
  [Eye, 'Faces that blink', 'Natural blink timing and facial animation on the V2 heads.'],
  [Shirt, 'Garments that fit', 'Modular tops and bottoms fitted to each body revision by ClothEngine.'],
  [Scan, 'Anatomy View', 'Skeleton, weights, normals, clearance and measurements, side by side.'],
];

const V2Characters: React.FC = () => (
  <section id="characters" className="site-section site-shell" aria-labelledby="v2-title">
    <div className="max-w-2xl">
      <p className="reveal flex items-center gap-2.5 site-kicker">
        V2 characters
        <span
          data-testid="v2-status"
          className="rounded-full border border-[#c084fc]/30 bg-[#c084fc]/10 px-2 py-0.5 text-[10px] tracking-[0.14em] text-[#62349b]"
        >
          In review
        </span>
      </p>
      <h2 id="v2-title" className="reveal mt-4">
        Bodies that move, clothes that fit.
      </h2>
      <p className="reveal site-intro">
        The V2 bodies bring illustrated anime faces, hair that follows the motion and garments fitted to the exact body
        revision. Under the hood, every body is measured and every garment is checked for clearance against it.
      </p>
      <p className="reveal mt-4 text-[13px] leading-relaxed text-[#5c5766]">
        Anya V2 and Alex V2 are live in the{' '}
        <a href="#/studio" className="text-[#6633aa] underline decoration-[#c9b8ff]/40 underline-offset-2 hover:decoration-[#c9b8ff]">
          web studio
        </a>{' '}
        as previews while their StyleGuard review finishes. The approved V1 bodies stay available beside them.
      </p>
    </div>

    <div data-scroll="through" className="mt-10 grid gap-4 md:grid-cols-[0.8fr_1.2fr]">
      <figure className="reveal relative aspect-square overflow-hidden rounded-2xl md:aspect-auto">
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
      <figure className="reveal relative overflow-hidden rounded-2xl" style={{ '--reveal-delay': '90ms' } as React.CSSProperties}>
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

    <ul className="mt-8 grid gap-x-5 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
      {V2_FEATURES.map(([Icon, title, text], i) => (
        <li key={title} className="reveal border-t border-black/10 pt-6" style={{ '--reveal-delay': `${i * 80}ms` } as React.CSSProperties}>
          <Icon className="mb-4 size-6 text-[#6136ba]" strokeWidth={1.5} aria-hidden="true" />
          <h3 className="text-[18px] font-medium">{title}</h3>
          <p className="mt-1.5 text-[15px] leading-6 text-[#524e5c]">{text}</p>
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
  <section id="ai" className="site-section site-shell" aria-labelledby="ai-title">
    <div className="grid items-center gap-10 lg:grid-cols-[1fr_1.1fr]">
      <div className="lg:order-2">
        <p className="reveal site-kicker">AI assistant</p>
        <h2 id="ai-title" className="reveal mt-4">
          Your AI, inside the studio.
        </h2>
        <p className="reveal site-intro">
          Connect your assistant to Morphora through MCP. Describe a change, check the result from any angle and undo individual edits.
        </p>
        <div className="reveal mt-6 flex flex-wrap gap-2">
          {['Claude Code', 'Codex', 'Antigravity', 'Any MCP client'].map((name) => (
            <span key={name} className="rounded-full border border-black/15 px-3 py-1.5 text-sm">
              {name}
            </span>
          ))}
        </div>
        <dl className="mt-9 grid grid-cols-2 gap-5">
          {[
            [Wrench, '12 tools', 'Edit, screenshot, import, export'],
            [Undo2, 'One undo', 'Every AI edit is a single step'],
            [Camera, 'Sees its work', 'Viewport screenshots from any angle'],
            [Lock, 'Local bridge', 'Token-protected studio connection'],
          ].map(([Icon, title, body], i) => {
            const I = Icon as typeof Wrench;
            return (
              <div key={i} className="reveal" style={{ '--reveal-delay': `${i * 80}ms` } as React.CSSProperties}>
                <dt className="flex items-center gap-2 text-[14px] font-semibold">
                  <I className="h-4 w-4 text-[#6136ba]" aria-hidden="true" /> {title as string}
                </dt>
                <dd className="mt-1 text-[13px] text-[#524e5c]">{body as string}</dd>
              </div>
            );
          })}
        </dl>
      </div>
      <figure className="reveal site-card overflow-hidden rounded-2xl text-white lg:order-1">
        <div className="flex items-center gap-2 border-b border-white/5 px-4 py-2.5 text-[11px] text-[#b6afc7]">
          <Terminal className="h-3.5 w-3.5 text-[#c9b8ff]" aria-hidden="true" /> assistant · morphora (MCP)
        </div>
        <div className="space-y-4 p-5 font-mono text-[12.5px] leading-relaxed">
          {TRANSCRIPT.map(([who, text], i) => (
            <div key={i} className="flex gap-3">
              <span
                className={`w-10 shrink-0 text-[11px] uppercase tracking-wider ${
                  who === 'you' ? 'text-[#b6afc7]' : who === 'tool' ? 'text-[#aa98ff]' : 'text-[#b89cff]'
                }`}
              >
                {who}
              </span>
              <span className={who === 'tool' ? 'text-[#b9b3cf]' : 'text-[#f1ecff]'}>{text}</span>
            </div>
          ))}
          <div className="flex gap-3">
            <span className="w-10 shrink-0 text-[11px] uppercase tracking-wider text-[#b6afc7]">you</span>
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
  <section id="developers" className="site-section bg-[#f7f6fa]" aria-labelledby="dev-title">
    <div className="site-shell grid items-center gap-10 lg:grid-cols-2">
      <div>
        <p className="reveal site-kicker">Developers</p>
        <h2 id="dev-title" className="reveal mt-4">
          Load your character into a Three.js scene.
        </h2>
        <p className="reveal site-intro">
          Use the same Three.js runtime in the studio and your game. Morphora validates character files and checks assets before loading them.
        </p>
        <p className="reveal mt-8 text-[12px] text-[#6b6385]">
          Packages under <code className="text-[#4c2fd1]">@character-studio/*</code>
        </p>
        <div className="reveal mt-3 flex flex-wrap gap-2 text-[12.5px]">
          {['shared-types', 'asset-registry', 'asset-loader', 'character-assembler', 'character-exporter', 'character-runtime'].map((pkg) => (
            <code key={pkg} className="rounded-lg border border-[#120b22]/10 bg-white px-3 py-2 text-[#2b2440]">
              {pkg}
            </code>
          ))}
        </div>
      </div>
      <figure className="reveal overflow-hidden rounded-[22px] bg-[#0c0916] text-white">
        <div className="flex items-center gap-2 border-b border-white/5 px-4 py-2.5 text-[11px] text-[#b6afc7]">
          <Code2 className="h-3.5 w-3.5 text-[#c9b8ff]" aria-hidden="true" /> game.ts
        </div>
        <pre className="overflow-x-auto p-5 text-[12.5px] leading-relaxed text-[#e5defa]">
          <code>{SNIPPET}</code>
        </pre>
        <figcaption className="border-t border-white/5 px-5 py-3 text-[12px] text-[#b6afc7]">
          Or click <b className="text-[#d9ccff]">Copy runtime code</b> in the studio to get this with your character filled in.
        </figcaption>
      </figure>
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
      { label: 'Characters', href: '#/characters', section: 'characters' },
      { label: 'AI assistant', href: '#/ai', section: 'ai' },
    ],
  },
  {
    title: 'Developers',
    links: [
      { label: 'Architecture', href: doc('docs/ARCHITECTURE.md'), external: true },
      { label: 'Runtime SDK', href: doc('docs/RUNTIME_SDK.md'), external: true },
      { label: 'Character schema', href: doc('docs/CHARACTER_SCHEMA.md'), external: true },
      { label: 'Skeleton spec', href: doc('docs/SKELETON_SPEC.md'), external: true },
      { label: 'MCP server', href: doc('packages/morphora-mcp/README.md'), external: true },
    ],
  },
  {
    title: 'Quality',
    links: [
      { label: 'StyleGuard validation', href: doc('docs/STYLEGUARD_VALIDATION.md'), external: true },
      { label: 'Asset compatibility', href: doc('docs/ASSET_COMPATIBILITY.md'), external: true },
      { label: 'Runtime report', href: doc('docs/RUNTIME_REPORT.md'), external: true },
      { label: 'Security', href: doc('SECURITY.md'), external: true },
    ],
  },
  {
    title: 'Community',
    links: [
      { label: 'Gallery', href: '#/community', section: 'community' },
      { label: 'GitHub', href: REPO_URL, external: true },
      { label: 'Contributing', href: doc('CONTRIBUTING.md'), external: true },
      { label: 'Open WOCS issues', href: `${REPO_URL}/issues?q=is%3Aissue+is%3Aopen+label%3Awocs`, external: true },
      { label: 'Winter of Code Social', href: 'https://woc.codesocial.tech', external: true },
      { label: 'Code of conduct', href: doc('CODE_OF_CONDUCT.md'), external: true },
      { label: 'Report an issue', href: `${REPO_URL}/issues/new/choose`, external: true },
    ],
  },
];

const Footer: React.FC<{ onBackToTop: () => void }> = ({ onBackToTop }) => (
  <footer className="site-footer relative overflow-hidden text-[#120b22]" aria-labelledby="footer-title">
    <h2 id="footer-title" className="sr-only">Morphora</h2>
    <div className="relative site-shell pt-16">
      <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <a
            href="#/"
            onClick={(e) => {
              e.preventDefault();
              onBackToTop();
            }}
            className="inline-flex items-center gap-3 rounded-full"
            aria-label="Back to the top of the Morphora home page"
          >
            <MorphoraLineMark size={40} />
            <span className="font-serif-display text-[34px] leading-none tracking-[-0.01em]">Morphora</span>
          </a>
          <p className="mt-4 max-w-[30ch] text-[16px] leading-snug text-[#3a3150]">
            One open studio, from silhouette to a rigged character you can ship.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <a href={STUDIO_HREF} className="inline-flex h-11 items-center gap-1.5 rounded-full bg-[#140d24] px-6 text-[14px] font-medium text-white transition-colors hover:bg-[#2a1b52]">
            Launch the studio <ArrowRight className="h-3.5 w-3.5" />
          </a>
          <a href="#/ai" onClick={(e) => { e.preventDefault(); scrollToSection('ai'); }} className="inline-flex h-11 items-center rounded-full border border-[#120b22]/12 bg-white px-5 text-[14px] text-[#120b22] transition-colors hover:border-[#120b22]/30">
            Connect your AI
          </a>
          <a href={REPO_URL} target="_blank" rel="noreferrer" className="inline-flex h-11 items-center gap-2 rounded-full border border-[#120b22]/12 bg-white px-5 text-[14px] text-[#120b22] transition-colors hover:border-[#120b22]/30">
            <Github className="h-4 w-4" /> Star on GitHub
          </a>
        </div>
      </div>

      <div className="mt-16 grid grid-cols-2 gap-x-8 gap-y-12 sm:grid-cols-4">
        {FOOTER_COLUMNS.map((column) => (
          <nav key={column.title} aria-label={column.title}>
            <h3 className="text-[14px] font-medium text-[#120b22]">{column.title}</h3>
            <ul className="mt-4 space-y-2.5">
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
                    className="footer-link text-[13.5px] text-[#4a4261] transition-colors hover:text-[#120b22]"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>

      <div className="mt-16 flex flex-col gap-5 border-t border-[#120b22]/10 pt-8 sm:flex-row sm:items-start sm:justify-between">
        <p className="max-w-xl text-[17px] leading-snug text-[#2b2440]">
          © 2026 Morphora contributors. Released under the{' '}
          <a href={doc('LICENSE')} target="_blank" rel="noreferrer" className="underline decoration-[#120b22]/30 underline-offset-4 hover:decoration-[#120b22]">
            MIT License
          </a>
          .
        </p>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-[14px] text-[#3a3150]">
          <span>Built with Three.js, React and glTF</span>
          <button
            type="button"
            onClick={onBackToTop}
            className="inline-flex cursor-pointer items-center gap-1.5 underline decoration-[#120b22]/30 underline-offset-4 hover:decoration-[#120b22]"
          >
            Back to top <ArrowUp className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>

    <div data-scroll="in-view" aria-hidden="true" className="footer-wordmark pointer-events-none select-none px-4 sm:px-8">
      <svg
        viewBox={`-6 -10 ${WORDMARK_WIDTH + 12} 102.69`}
        className="footer-wordmark-img mx-auto block h-auto w-full max-w-[1600px]"
        role="presentation"
        aria-hidden="true"
        data-testid="morphora-wordmark-art"
      >
        <defs>
          <linearGradient id="footer-wordmark-fade" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.62" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0.16" />
          </linearGradient>
        </defs>
        <path d={WORDMARK_LETTERS} fill="url(#footer-wordmark-fade)" fillRule="evenodd" />
        <path d={WORDMARK_ACCENTS} fill="#5b3df0" fillOpacity="0.28" fillRule="evenodd" />
      </svg>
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
    // Section links can also arrive while the landing page is already mounted.
    const jumpToHash = () => {
      const id = /^#\/([a-z0-9-]+)$/.exec(window.location.hash)?.[1];
      if (id && id !== 'studio') scrollToSection(id, 'instant');
      else if (window.location.hash === '#/') scrollToSection('overview', 'instant');
    };
    window.addEventListener('hashchange', jumpToHash);
    let frame = requestAnimationFrame(jumpToHash);
    // Web fonts can change the heights of earlier sections.
    void document.fonts.ready.then(() => {
      if (root.isConnected) frame = requestAnimationFrame(jumpToHash);
    });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('hashchange', jumpToHash);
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
        <Marquee />
        <Pillars />
        <Statement />
        <Story />
        <ImageTo3D />
        <V2Characters />
        <AiSection />
        <Developers />
        <CommunityGallery />
      </main>
      <Footer onBackToTop={() => rootRef.current?.scrollTo({ top: 0, behavior: 'smooth' })} />
    </div>
  );
};
