import { useRef, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { REPO_URL, STUDIO_HREF } from './router';

// Pairs form a column. Keep each original uncropped for the viewer.
const works = [
  { id: 'coast', title: 'Coastal Line', alt: 'A woman in a straw hat beside a seaside railway' },
  { id: 'knight', title: 'The Last Oath', alt: 'A knight kneeling among white lilies' },
  { id: 'solar', title: 'Solar', alt: 'Ink portrait of a man against a vermilion sky' },
  { id: 'cloud', title: 'Cloud Nine', alt: 'A miniature figure in a cat hoodie on a lilac cloud' },
  { id: 'maple', title: 'October Moon', alt: 'A woman in a floral kimono beneath red maple leaves' },
  { id: 'alpine', title: 'Above the Valley', alt: 'A hiker in a yellow jacket crossing the mountains' },
  { id: 'stereo', title: 'In Stereo', alt: 'A smiling man wearing mint green headphones' },
  { id: 'visor', title: 'Night Shift', alt: 'A pilot adjusting a glowing orange visor' },
].map((work) => ({ ...work, src: `${import.meta.env.BASE_URL}site/gallery/${work.id}.webp` }));

export function CommunityGallery() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(0);
  const current = works[index]!;
  const step = (delta: number) => setIndex((i) => (i + delta + works.length) % works.length);

  return (
    <section id="community" aria-labelledby="community-title" className="bg-white text-[#120b22]">
      <div className="site-shell site-section">
        <h2 id="community-title">
          Morphora community gallery
        </h2>
        <p className="site-intro">
          Explore eight AI-generated portraits inspired by Morphora’s two base models.
        </p>
        <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[14px] text-[#4a4261]">
          <a
            href="https://woc.codesocial.tech"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center rounded-full border border-[#5b3df0]/25 bg-[#f5f2ff] px-3 py-1 text-[12.5px] font-medium text-[#3d25a8] transition-colors hover:border-[#5b3df0]/50 hover:bg-[#ece6ff]"
          >
            Winter of Code Social 2026
          </a>
          <a
            href={`${REPO_URL}/issues?q=is%3Aissue+is%3Aopen+label%3Awocs`}
            target="_blank"
            rel="noreferrer"
            className="underline decoration-[#120b22]/30 underline-offset-4 transition-colors hover:text-[#120b22] hover:decoration-[#120b22]"
          >
            Browse open WOCS issues
          </a>
          <a
            href={`${REPO_URL}/blob/main/CONTRIBUTING.md`}
            target="_blank"
            rel="noreferrer"
            className="underline decoration-[#120b22]/30 underline-offset-4 transition-colors hover:text-[#120b22] hover:decoration-[#120b22]"
          >
            Contributing guide
          </a>
        </p>
        <div className="relative mt-8">
          <div className="grid grid-cols-2 gap-1.5 overflow-hidden rounded-t-2xl sm:gap-2 md:grid-cols-4">
            {works.map((work, i) => i % 2 === 0 && (
              <div key={work.id} className="gallery-column flex flex-col gap-1.5 sm:gap-2">
                {works.slice(i, i + 2).map((item, offset) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-label={`View ${item.title}`}
                    aria-haspopup="dialog"
                    className="gallery-tile group w-full cursor-zoom-in overflow-hidden bg-[#f3f0fa]"
                    onClick={() => {
                      setIndex(i + offset);
                      dialog.current?.showModal();
                    }}
                  >
                    <img src={item.src} alt={item.alt} loading="lazy" decoding="async"
                      className="h-full w-full object-cover object-[50%_35%] motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-[1.03]" />
                  </button>
                ))}
              </div>
            ))}
          </div>
          <div className="gallery-fade pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-center">
            <a href={STUDIO_HREF} className="pointer-events-auto inline-flex h-12 items-center gap-2 rounded-full bg-[#120b22] px-6 text-[15px] font-medium text-white transition-colors hover:bg-[#39246b]">
              Create a character <ArrowRight size={16} />
            </a>
          </div>
        </div>
      </div>
      <dialog
        ref={dialog}
        aria-label="Character artwork"
        className="m-auto w-[min(92vw,76dvh,640px)] overflow-hidden rounded-2xl bg-[#121018] text-white backdrop:bg-black/85"
        onClick={(event) => { if (event.target === event.currentTarget) dialog.current?.close(); }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft') step(-1);
          if (event.key === 'ArrowRight') step(1);
        }}
      >
        <button type="button" aria-label="Close artwork" onClick={() => dialog.current?.close()}
          className="absolute right-3 top-3 grid size-10 cursor-pointer place-items-center rounded-full bg-black/65 hover:bg-black">
          <X size={20} />
        </button>
        <img src={current.src} alt={current.alt} loading="lazy" className="aspect-square w-full object-contain" />
        <div className="flex items-center gap-2 p-3">
          <p aria-live="polite" className="mr-auto pl-2 text-sm">{current.title} <span className="ml-2 text-white/65">{index + 1} / {works.length}</span></p>
          <button type="button" aria-label="Previous artwork" onClick={() => step(-1)} className="grid size-11 cursor-pointer place-items-center rounded-full hover:bg-white/15">
            <ChevronLeft size={20} />
          </button>
          <button type="button" aria-label="Next artwork" onClick={() => step(1)} className="grid size-11 cursor-pointer place-items-center rounded-full hover:bg-white/15">
            <ChevronRight size={20} />
          </button>
        </div>
      </dialog>
    </section>
  );
}
