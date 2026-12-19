import React from 'react';

/** Monochrome header variant traced from the wing contours and central facets of morphora-icon.png. */
export const MorphoraLineMark: React.FC<{ className?: string; size?: number }> = ({ className, size = 30 }) => (
  <svg
    viewBox="-5 -5 350 350"
    width={size}
    height={size}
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

export const MorphoraWordmark = ({ size = 26 }: { size?: number }) => (
  <div data-testid="brand" className="flex shrink-0 items-center gap-2.5"
    style={{ fontFamily: '"Source Serif 4 Variable", Georgia, serif', letterSpacing: '-.06em',
      fontVariationSettings: '"opsz" 60', fontSize: size * .9, lineHeight: 1 }}>
    <MorphoraLineMark className="vt-brand" size={size} /> Morphora
  </div>
);
