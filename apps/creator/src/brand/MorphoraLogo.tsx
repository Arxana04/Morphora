import React from 'react';
import emblemUrl from '../assets/morphora-icon.png';
import gemUrl from '../assets/morphora-gem.png';
import wingsUrl from '../assets/morphora-wings.png';
import wordmarkUrl from '../assets/morphora-wordmark.png';

/**
 * Morphora brand by Mahi: a crystal emblem (two folding wings around a gem)
 * and the MORPHORA wordmark with violet cut accents. Source art lives in
 * src/assets; the favicon is public/favicon.png.
 */

interface MorphoraMarkProps {
  size?: number;
  className?: string;
  title?: string;
}

/** The crystal emblem on its own. */
export const MorphoraMark: React.FC<MorphoraMarkProps> = ({ size = 28, className, title = 'Morphora' }) => (
  <img
    src={emblemUrl}
    width={size}
    height={size}
    alt={title}
    draggable={false}
    data-testid="morphora-logo"
    className={`shrink-0 select-none object-contain drop-shadow-[0_2px_10px_rgba(146,117,232,0.45)] ${className ?? ''}`}
  />
);

/** The MORPHORA wordmark image; `height` is in pixels. */
export const MorphoraWordmarkImage: React.FC<{ height?: number; className?: string; alt?: string }> = ({
  height = 14,
  className,
  alt = 'Morphora',
}) => (
  <img
    src={wordmarkUrl}
    alt={alt}
    draggable={false}
    style={{ height }}
    className={`w-auto shrink-0 select-none object-contain ${className ?? ''}`}
  />
);

/** Emblem + wordmark lockup used in the studio bars. */
export const MorphoraWordmark: React.FC<{ subtitle?: string; size?: number }> = ({ subtitle, size = 26 }) => (
  <div className="flex items-center gap-2.5 shrink-0" data-testid="brand">
    <MorphoraMark size={size} className="vt-brand" title="" />
    <div className="flex flex-col justify-center gap-1 leading-none">
      <MorphoraWordmarkImage height={Math.round(size * 0.46)} />
      {subtitle && <span className="text-[9px] uppercase tracking-[0.18em] text-[#8F89A8]">{subtitle}</span>}
    </div>
  </div>
);

/**
 * Large animated emblem: the wings breathe apart while the gem floats between
 * them. Decorative; motion stops under prefers-reduced-motion.
 */
export const MorphoraEmblem: React.FC<{ size?: number; className?: string }> = ({ size = 120, className }) => (
  <div aria-hidden="true" className={`emblem relative ${className ?? ''}`} style={{ width: size, height: size }}>
    <div className="emblem-halo absolute inset-[-30%]" />
    <img src={wingsUrl} alt="" draggable={false} className="emblem-wings absolute inset-0 h-full w-full object-contain" />
    <img src={gemUrl} alt="" draggable={false} className="emblem-gem absolute inset-0 h-full w-full object-contain" />
  </div>
);
