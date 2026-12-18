import React from 'react';

export interface GlassPillItem {
  id: string;
  label: React.ReactNode;
  /** A link (route change) when set, otherwise a button calling onSelect. */
  href?: string;
  testId?: string;
  accent?: boolean;
}

interface GlassPillProps {
  items: readonly GlassPillItem[];
  /** The item the highlight rests on; null leaves it hidden until hover. */
  active: string | null;
  onSelect?: (id: string) => void;
  label: string;
  className?: string;
}

/**
 * Liquid-glass segmented pill. A single highlight slides (spring easing) to the
 * hovered or focused item and settles back on the active one, so moving across
 * the bar feels like one continuous surface rather than separate buttons.
 */
export const GlassPill: React.FC<GlassPillProps> = ({ items, active, onSelect, label, className = '' }) => {
  const track = React.useRef<HTMLDivElement>(null);
  const refs = React.useRef(new Map<string, HTMLElement>());
  const [hover, setHover] = React.useState<string | null>(null);
  const [box, setBox] = React.useState<{ x: number; w: number } | null>(null);
  const target = hover ?? active;

  const measure = React.useCallback(() => {
    const el = target ? refs.current.get(target) : undefined;
    setBox(el ? { x: el.offsetLeft, w: el.offsetWidth } : null);
  }, [target]);

  React.useLayoutEffect(measure, [measure]);
  React.useEffect(() => {
    const node = track.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    void document.fonts?.ready.then(measure);
    return () => observer.disconnect();
  }, [measure]);

  return (
    <div
      ref={track}
      role="navigation"
      aria-label={label}
      className={`glass-pill relative flex items-center gap-0.5 rounded-full p-1 ${className}`}
      onPointerLeave={() => setHover(null)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHover(null);
      }}
    >
      <span
        aria-hidden="true"
        className="glass-pill-thumb"
        data-visible={box ? 'true' : 'false'}
        data-accent={items.find((i) => i.id === target)?.accent ? 'true' : 'false'}
        style={box ? { transform: `translateX(${box.x}px)`, width: box.w } : undefined}
      />
      {items.map((item) => {
        const common = {
          ref: (el: HTMLElement | null) => {
            if (el) refs.current.set(item.id, el);
            else refs.current.delete(item.id);
          },
          onPointerEnter: () => setHover(item.id),
          onFocus: () => setHover(item.id),
          'data-testid': item.testId,
          'data-active': item.id === target ? 'true' : 'false',
          className: 'glass-pill-item relative z-[1] inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] cursor-pointer',
        };
        return item.href ? (
          <a key={item.id} href={item.href} aria-current={item.id === active ? 'page' : undefined} {...common}>
            {item.label}
          </a>
        ) : (
          <button key={item.id} type="button" onClick={() => onSelect?.(item.id)} {...common}>
            {item.label}
          </button>
        );
      })}
    </div>
  );
};
