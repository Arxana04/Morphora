import React, { useId } from 'react';

interface MorphoraMarkProps {
  size?: number;
  className?: string;
  title?: string;
}

/**
 * Morphora mark: a glassy violet-to-magenta tile holding a white "M" whose
 * centre V forms a collar under a head, so the letter doubles as a character
 * bust. The softer right stroke folds over the left like a morphing surface.
 * Mirrors /morphora-logo.svg.
 */
export const MorphoraMark: React.FC<MorphoraMarkProps> = ({ size = 28, className, title = 'Morphora' }) => {
  const id = useId().replace(/:/g, '');
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      className={className}
      role="img"
      aria-label={title}
      data-testid="morphora-logo"
    >
      <defs>
        <linearGradient id={`${id}bg`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#9A7BFF" /><stop offset="0.5" stopColor="#6A3DF5" /><stop offset="1" stopColor="#D23CF2" /></linearGradient>
        <radialGradient id={`${id}glow`} cx="0.78" cy="0.95" r="0.75"><stop offset="0" stopColor="#FF7AE6" stopOpacity="0.75" /><stop offset="1" stopColor="#FF7AE6" stopOpacity="0" /></radialGradient>
        <linearGradient id={`${id}sheen`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFFFFF" stopOpacity="0.38" /><stop offset="0.5" stopColor="#FFFFFF" stopOpacity="0" /></linearGradient>
        <linearGradient id={`${id}r`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFFFFF" /><stop offset="1" stopColor="#F1E4FF" /></linearGradient>
        <filter id={`${id}sh`} x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="1.6" stdDeviation="1.6" floodColor="#2A0B6B" floodOpacity="0.45" /></filter>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="17" fill={`url(#${id}bg)`} />
      <rect x="2" y="2" width="60" height="60" rx="17" fill={`url(#${id}glow)`} />
      <rect x="2" y="2" width="60" height="60" rx="17" fill={`url(#${id}sheen)`} />
      <rect x="2.6" y="2.6" width="58.8" height="58.8" rx="16.4" fill="none" stroke="#FFFFFF" strokeOpacity="0.32" strokeWidth="1.2" />
      <g filter={`url(#${id}sh)`}>
        <path d="M32 40.5 L49.5 23 V47" fill="none" stroke={`url(#${id}r)`} strokeOpacity="0.82" strokeWidth="7.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M14.5 47 V23 L32 40.5" fill="none" stroke="#FFFFFF" strokeWidth="7.5" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="32" cy="21" r="5.6" fill="#FFFFFF" />
      </g>
    </svg>
  );
};

export const MorphoraWordmark: React.FC<{ subtitle?: string; size?: number }> = ({
  subtitle = 'Character Studio',
  size = 26,
}) => (
  <div className="flex items-center gap-2.5 shrink-0" data-testid="brand">
    <MorphoraMark size={size} className="vt-brand" />
    <div className="flex flex-col leading-none">
      <span className="text-[13px] font-semibold tracking-tight text-[#F5F3FB]">Morphora</span>
      {subtitle && (
        <span className="text-[9.5px] uppercase tracking-[0.14em] text-[#8F89A8] mt-0.5">{subtitle}</span>
      )}
    </div>
  </div>
);
