import React from 'react';
import morphoraIconUrl from '../assets/morphora-icon.png';
import morphoraWordmarkUrl from '../assets/morphora-wordmark.png';

interface MorphoraLogoProps {
  size?: 'sm' | 'md';
  showPhaseBadge?: boolean;
}

/**
 * Horizontal Morphora brand lockup: emblem icon followed by the wordmark.
 */
export const MorphoraLogo: React.FC<MorphoraLogoProps> = ({
  size = 'sm',
  showPhaseBadge = true,
}) => {
  const iconClass = size === 'md' ? 'h-7 w-7' : 'h-6 w-6';
  const wordmarkClass = size === 'md' ? 'h-4' : 'h-3.5';

  return (
    <div className="flex items-center gap-2 shrink-0 select-none">
      <img
        src={morphoraIconUrl}
        alt=""
        aria-hidden="true"
        draggable={false}
        className={`${iconClass} object-contain shrink-0`}
      />
      <img
        src={morphoraWordmarkUrl}
        alt="MORPHORA"
        draggable={false}
        className={`${wordmarkClass} w-auto object-contain shrink-0`}
      />
      {showPhaseBadge && (
        <span className="ml-0.5 text-[10px] px-1.5 py-0.5 rounded bg-[#17141F] border border-[#2A2638] text-[#A19CB5]">
          PHASE 1
        </span>
      )}
    </div>
  );
};
