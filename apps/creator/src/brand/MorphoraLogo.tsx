import React from 'react';
import emblemUrl from '../assets/morphora-icon.png';
import gemUrl from '../assets/morphora-gem.png';
import wingsUrl from '../assets/morphora-wings.png';
import { WORDMARK_ACCENTS, WORDMARK_HEIGHT, WORDMARK_LETTERS, WORDMARK_WIDTH } from './wordmarkPaths';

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

/** The MORPHORA wordmark at a fixed pixel height (vector, so it stays crisp). */
export const MorphoraWordmarkImage: React.FC<{ height?: number; className?: string; alt?: string }> = ({
  height = 14,
  className,
  alt = 'Morphora',
}) => (
  <span role="img" aria-label={alt} className={`inline-flex shrink-0 select-none ${className ?? ''}`}>
    <MorphoraWordmarkArt fade={false} glow={false} style={{ height: height * 1.21, width: 'auto' }} />
  </span>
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

/**
 * Mahi's MORPHORA wordmark as crisp vector art (traced from the PNG), styled
 * for the site: pearl-to-violet letters, glowing violet-to-magenta cuts and a
 * soft lower fade so it melts into the scene behind it. Scales to any width.
 */
export const MorphoraWordmarkArt: React.FC<{
  className?: string;
  style?: React.CSSProperties;
  fade?: boolean;
  glow?: boolean;
}> = ({ className, style, fade = true, glow = true }) => {
  const id = React.useId().replace(/:/g, '');
  return (
    <svg
      viewBox={`-6 -10 ${WORDMARK_WIDTH + 12} ${WORDMARK_HEIGHT + 20}`}
      className={className}
      style={style}
      role="presentation"
      aria-hidden="true"
      data-testid="morphora-wordmark-art"
    >
      <defs>
        <linearGradient id={`${id}fill`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.5" stopColor="#efe6ff" />
          <stop offset="1" stopColor={fade ? '#a88bff' : '#d9ccff'} stopOpacity={fade ? 0.55 : 1} />
        </linearGradient>
        <linearGradient id={`${id}cut`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#c9b8ff" />
          <stop offset="1" stopColor="#e040fb" />
        </linearGradient>
        <linearGradient id={`${id}sheen`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.9" />
          <stop offset="0.35" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <filter id={`${id}glow`} x="-5%" y="-40%" width="110%" height="180%">
          <feGaussianBlur in="SourceAlpha" stdDeviation="5" result="blur" />
          <feFlood floodColor="#b06bff" floodOpacity="0.55" />
          <feComposite in2="blur" operator="in" result="glow" />
          <feMerge>
            <feMergeNode in="glow" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <g filter={glow ? `url(#${id}glow)` : undefined}>
        <path d={WORDMARK_LETTERS} fill={`url(#${id}fill)`} fillRule="evenodd" />
        <path d={WORDMARK_ACCENTS} fill={`url(#${id}cut)`} fillRule="evenodd" />
      </g>
      <path d={WORDMARK_LETTERS} fill={`url(#${id}sheen)`} fillRule="evenodd" opacity="0.35" />
    </svg>
  );
};
