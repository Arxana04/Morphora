import React, { useEffect, useRef, useState } from 'react';
import morphoraGemUrl from '../assets/morphora-gem.png';
import morphoraWingsUrl from '../assets/morphora-wings.png';

interface MorphoraIntroSplashProps {
  onComplete: () => void;
}

type SplashPhase = 'flowing' | 'cutting' | 'opening' | 'done';

/**
 * Centerpiece Morphora symbol rendered inside each 50% lift-door half.
 * Keeping both halves identical ensures zero seam before the cut and
 * splits the symbol cleanly down its vertical centerline when the doors part.
 */
const CenteredSymbolHalf: React.FC = () => (
  <div className="h-full w-full relative flex items-center justify-center bg-[#07060b]">
    {/* Soft ambient atmospheric glow */}
    <div
      className="morphora-aura-pulse absolute h-80 w-80 rounded-full pointer-events-none"
      style={{
        background:
          'radial-gradient(circle, rgba(146,117,232,0.22) 0%, rgba(146,117,232,0.06) 44%, rgba(16,17,22,0) 72%)',
      }}
    />

    {/* Symbol stage */}
    <div className="morphora-emerge relative h-44 w-44 sm:h-52 sm:w-52 flex items-center justify-center">
      {/* Subtle flowing orbital energy arcs */}
      <svg
        viewBox="0 0 240 240"
        className="absolute inset-[-18%] h-[136%] w-[136%] pointer-events-none"
        aria-hidden="true"
      >
        <path
          d="M 120 18 C 72 48, 36 88, 28 120 C 36 154, 74 194, 120 222"
          fill="none"
          stroke="url(#morphoraArcLeft)"
          strokeWidth="1.35"
          strokeLinecap="round"
          className="morphora-ribbon-flow"
        />
        <path
          d="M 120 222 C 168 192, 204 152, 212 120 C 204 86, 166 46, 120 18"
          fill="none"
          stroke="url(#morphoraArcRight)"
          strokeWidth="1.35"
          strokeLinecap="round"
          className="morphora-ribbon-flow"
          style={{ animationDelay: '0.12s' }}
        />
        <defs>
          <linearGradient id="morphoraArcLeft" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#E9E4FF" stopOpacity="0.9" />
            <stop offset="50%" stopColor="#7C5CFF" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#7C5CFF" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="morphoraArcRight" x1="0%" y1="100%" x2="0%" y2="0%">
            <stop offset="0%" stopColor="#E9E4FF" stopOpacity="0.9" />
            <stop offset="50%" stopColor="#7C5CFF" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#7C5CFF" stopOpacity="0" />
          </linearGradient>
        </defs>
      </svg>

      {/* Flowing wings + sweeping iridescent light sheen */}
      <div className="morphora-float relative h-full w-full">
        <img
          src={morphoraWingsUrl}
          alt=""
          draggable={false}
          className="h-full w-full object-contain select-none"
        />

        {/* Iridescent flowing sheen masked strictly to wings silhouette */}
        <div
          className="absolute inset-0 overflow-hidden pointer-events-none"
          style={{
            WebkitMaskImage: `url(${morphoraWingsUrl})`,
            WebkitMaskSize: 'contain',
            WebkitMaskRepeat: 'no-repeat',
            WebkitMaskPosition: 'center',
            maskImage: `url(${morphoraWingsUrl})`,
            maskSize: 'contain',
            maskRepeat: 'no-repeat',
            maskPosition: 'center',
          }}
        >
          <div
            className="morphora-flow-sweep h-full w-full"
            style={{
              background:
                'linear-gradient(180deg, rgba(255,255,255,0) 0%, rgba(212,198,255,0.65) 50%, rgba(255,255,255,0) 100%)',
              mixBlendMode: 'screen',
            }}
          />
        </div>

        {/* Center faceted gem with subtle twinkle */}
        <img
          src={morphoraGemUrl}
          alt="Morphora"
          draggable={false}
          className="morphora-gem-twinkle absolute inset-0 h-full w-full object-contain select-none"
        />

        {/* Subtle 4-point star glint over the gem */}
        <svg
          viewBox="0 0 40 40"
          aria-hidden="true"
          className="morphora-star-glint absolute left-1/2 top-[47%] -translate-x-1/2 -translate-y-1/2 h-7 w-7 pointer-events-none"
        >
          <path
            d="M20 2 L22.2 17.8 L38 20 L22.2 22.2 L20 38 L17.8 22.2 L2 20 L17.8 17.8 Z"
            fill="#FFFFFF"
          />
        </svg>
      </div>
    </div>
  </div>
);

/**
 * Full-screen intro splash:
 * 1) Morphora symbol appears in center with flowing light & slight gem twinkle.
 * 2) Vertical blade slices down the centerline, parting the screen like lift doors
 *    and splitting the symbol cleanly in half.
 */
export const MorphoraIntroSplash: React.FC<MorphoraIntroSplashProps> = ({ onComplete }) => {
  const [phase, setPhase] = useState<SplashPhase>('flowing');
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion) {
      const fastTimer = window.setTimeout(() => {
        setPhase('done');
        onCompleteRef.current();
      }, 220);
      return () => window.clearTimeout(fastTimer);
    }

    // Any key or click skips straight to the doors opening.
    let skipped = false;
    const skip = () => {
      if (skipped) return;
      skipped = true;
      window.clearTimeout(cutTimer);
      window.clearTimeout(openTimer);
      window.clearTimeout(doneTimer);
      setPhase('opening');
      window.setTimeout(() => {
        setPhase('done');
        onCompleteRef.current();
      }, 720);
    };
    window.addEventListener('keydown', skip);
    window.addEventListener('pointerdown', skip);

    const cutTimer = window.setTimeout(() => setPhase('cutting'), 1280);
    const openTimer = window.setTimeout(() => setPhase('opening'), 1560);
    const doneTimer = window.setTimeout(() => {
      setPhase('done');
      onCompleteRef.current();
    }, 2300);

    return () => {
      window.removeEventListener('keydown', skip);
      window.removeEventListener('pointerdown', skip);
      window.clearTimeout(cutTimer);
      window.clearTimeout(openTimer);
      window.clearTimeout(doneTimer);
    };
  }, []);

  if (phase === 'done') return null;

  const isOpening = phase === 'opening';
  const doorTransition = 'transform 720ms cubic-bezier(0.76, 0, 0.24, 1)';

  return (
    <div
      data-testid="morphora-intro-splash"
      aria-hidden="true"
      className={`fixed inset-0 z-50 overflow-hidden select-none ${
        isOpening ? 'pointer-events-none' : 'pointer-events-auto'
      }`}
    >
      {/* Left lift door carrying the left 50% of the symbol */}
      <div
        className="absolute inset-y-0 left-0 w-1/2 overflow-hidden will-change-transform"
        style={{
          transform: isOpening ? 'translate3d(-100%, 0, 0)' : 'translate3d(0, 0, 0)',
          transition: doorTransition,
          boxShadow: isOpening ? 'inset -1px 0 0 rgba(181, 162, 244, 0.35)' : 'none',
        }}
      >
        <div className="absolute inset-y-0 left-0 w-[200%]">
          <CenteredSymbolHalf />
        </div>
      </div>

      {/* Right lift door carrying the right 50% of the symbol */}
      <div
        className="absolute inset-y-0 right-0 w-1/2 overflow-hidden will-change-transform"
        style={{
          transform: isOpening ? 'translate3d(100%, 0, 0)' : 'translate3d(0, 0, 0)',
          transition: doorTransition,
          boxShadow: isOpening ? 'inset 1px 0 0 rgba(181, 162, 244, 0.35)' : 'none',
        }}
      >
        <div className="absolute inset-y-0 -left-full w-[200%]">
          <CenteredSymbolHalf />
        </div>
      </div>

      {/* Center vertical energy cut seam before/as the lift doors split */}
      {phase === 'cutting' && (
        <div className="morphora-cut-line absolute inset-y-0 left-1/2 -translate-x-1/2 w-[2px] pointer-events-none">
          <div
            className="h-full w-full"
            style={{
              background:
                'linear-gradient(180deg, rgba(146,117,232,0) 5%, rgba(181,162,244,0.85) 30%, #FFFFFF 50%, rgba(181,162,244,0.85) 70%, rgba(146,117,232,0) 95%)',
              boxShadow: '0 0 14px 2px rgba(181, 162, 244, 0.75)',
            }}
          />
        </div>
      )}
    </div>
  );
};
