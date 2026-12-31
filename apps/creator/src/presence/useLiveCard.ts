import React from 'react';
import { director } from './director';

/** A stable portal target keeps the WebGL canvas and rig alive between slots. */
export function useLiveCard(entered: boolean, sculpting: boolean) {
  const [host] = React.useState(() => {
    const node = document.createElement('div');
    node.className = 'live-viewport';
    return node;
  });
  const [card, setCard] = React.useState<HTMLDivElement | null>(null);
  const studio = React.useRef<HTMLDivElement>(null);
  const slot = entered ? studio : card;
  React.useLayoutEffect(() => {
    const destination = slot instanceof HTMLElement ? slot : slot?.current;
    if (!destination || sculpting) return;
    const source = entered && card && director.intro && !director.reduced ? card.getBoundingClientRect() : null;
    destination.appendChild(host);
    let flight: Animation | undefined;
    if (source && source.height) {
      const target = host.getBoundingClientRect();
      const toolbar = host.querySelector('.viewport-bar')?.getBoundingClientRect().height ?? 0;
      const height = Math.max(1, target.height - toolbar);
      const scale = source.height / height;
      const x = target.x + target.width / 2;
      const y = target.y + target.height / 2;
      const crop = Math.max(0, (target.width - source.width / scale) / 2);
      const frame = (cx: number, cy: number, size: number, inset: number, bar: number) => ({
        transform: 'translate(' + (cx - x) + 'px,' + (cy - y - (bar * size) / 2) + 'px) scale(' + size + ')',
        clipPath: 'inset(' + bar + 'px ' + inset + 'px 0px round 16px)',
      });
      // Center the live card before opening its edges into the editor.
      flight = host.animate(
        [
          { ...frame(source.x + source.width / 2, source.y + source.height / 2, scale, crop, toolbar), offset: 0 },
          {
            ...frame(innerWidth / 2, innerHeight / 2, scale + (1 - scale) * 0.48, crop * 0.66, toolbar),
            offset: 0.56,
          },
          frame(x, y, 1, 0, 0),
        ],
        { duration: 740, easing: 'cubic-bezier(.32,0,.18,1)' },
      );
    }
    return () => {
      flight?.cancel();
      host.remove();
    };
  }, [host, slot, entered, sculpting]);
  return { host, studio, setCard, mounted: !sculpting && (entered || !!card) };
}
