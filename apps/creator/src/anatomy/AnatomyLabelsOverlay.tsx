import React from 'react';
import { useAnatomyStore } from './useAnatomyStore';

/**
 * Lightweight viewport-space overlay rendering projected bone names and landmark labels.
 * Pointer-events-none so orbiting/panning/picking are completely unobstructed.
 */
export const AnatomyLabelsOverlay: React.FC = () => {
  const labels = useAnatomyStore((s) => s.screenLabels);
  if (labels.length === 0) return null;

  // Compute approximate horizontal midpoint to fan labels away from the centerline cleanly
  const minX = Math.min(...labels.map((l) => l.x));
  const maxX = Math.max(...labels.map((l) => l.x));
  const midX = (minX + maxX) * 0.5;

  // Simple greedy vertical de-overlap per side
  const leftLabels: typeof labels = [];
  const rightLabels: typeof labels = [];
  for (const l of labels) {
    const isLeftSide = l.text.endsWith(' R') || (l.x < midX - 2 && !l.text.endsWith(' L'));
    if (isLeftSide) leftLabels.push(l);
    else rightLabels.push(l);
  }

  const layout = (items: typeof labels, side: 'left' | 'right') => {
    const sorted = [...items].sort((a, b) => a.y - b.y);
    const placed: Array<{ label: (typeof labels)[number]; x: number; y: number }> = [];
    let lastY = -999;
    const minGap = 15;
    for (const l of sorted) {
      const y = l.y - lastY < minGap ? lastY + minGap : l.y;
      lastY = y;
      const anchorX = side === 'left' ? Math.min(l.x - 10, midX - 110) : Math.max(l.x + 10, midX + 110);
      placed.push({ label: l, x: anchorX, y });
    }
    return placed;
  };

  const placedLeft = layout(leftLabels, 'left');
  const placedRight = layout(rightLabels, 'right');

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden z-20">
      <svg className="absolute inset-0 w-full h-full">
        {[...placedLeft, ...placedRight].map(({ label: l, x, y }) => (
          <line
            key={`ln:${l.id}`}
            x1={l.x}
            y1={l.y}
            x2={x}
            y2={y}
            stroke={l.color}
            strokeOpacity={0.35}
            strokeWidth={1}
          />
        ))}
      </svg>
      {placedLeft.map(({ label: l, x, y }) => (
        <div
          key={l.id}
          style={{
            transform: `translate(${Math.round(x)}px, ${Math.round(y - 7)}px) translateX(-100%)`,
            color: l.color,
          }}
          className="absolute top-0 left-0 px-1 py-0.5 rounded bg-[#07060b]/85 border border-[#2A2638]/80 text-[8.5px] font-mono leading-none whitespace-nowrap"
        >
          <span>{l.text}</span>
          {l.subtext && <span className="ml-1 text-[7.5px] text-[#A19CB5]">{l.subtext}</span>}
        </div>
      ))}
      {placedRight.map(({ label: l, x, y }) => (
        <div
          key={l.id}
          style={{
            transform: `translate(${Math.round(x)}px, ${Math.round(y - 7)}px)`,
            color: l.color,
          }}
          className="absolute top-0 left-0 px-1 py-0.5 rounded bg-[#07060b]/85 border border-[#2A2638]/80 text-[8.5px] font-mono leading-none whitespace-nowrap"
        >
          <span>{l.text}</span>
          {l.subtext && <span className="ml-1 text-[7.5px] text-[#A19CB5]">{l.subtext}</span>}
        </div>
      ))}
    </div>
  );
};

export default AnatomyLabelsOverlay;
