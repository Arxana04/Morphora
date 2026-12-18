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

/** Monochrome header variant traced from the wing contours and central facets of morphora-icon.png. */
export const MorphoraLineMark: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    viewBox="-5 -5 350 350"
    width="30"
    height="30"
    fill="none"
    stroke="currentColor"
    strokeWidth="14"
    strokeLinejoin="round"
    strokeLinecap="round"
    aria-hidden="true"
    data-testid="morphora-logo"
    className={className}
  >
    {[0, 180].map((angle) => (
      <g key={angle} transform={`rotate(${angle} 170 170)`}>
        <path d="M157 5 Q131 68 57 94 Q44 137 6 168 Q43 198 54 246 Q112 274 136 335 Q125 228 73 167 Q154 113 157 5Z" />
        <path d="M154 15 Q127 124 6 168 Q102 192 134 322" strokeWidth="11" />
      </g>
    ))}
    <path d="M170 130 201 181 170 212 139 181Z" />
    <path d="M140 181 157 178 170 192 183 178 200 181 M170 192V211" strokeWidth="10" />
  </svg>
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
  /** A quiet, tone-on-tone version for light or lavender backgrounds. */
  ghost?: boolean;
}> = ({ className, style, fade = true, glow = true, ghost = false }) => {
  const id = React.useId().replace(/:/g, '');
  if (ghost) {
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
          <linearGradient id={`${id}ghost`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.62" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0.16" />
          </linearGradient>
        </defs>
        <path d={WORDMARK_LETTERS} fill={`url(#${id}ghost)`} fillRule="evenodd" />
        <path d={WORDMARK_ACCENTS} fill="#5b3df0" fillOpacity="0.28" fillRule="evenodd" />
      </svg>
    );
  }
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
