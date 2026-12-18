import { useEffect } from 'react';

/**
 * Scroll-linked effects for the landing page, driven by CSS custom properties.
 *
 * One rAF-throttled scroll handler writes progress values; CSS turns them into
 * motion, so React never re-renders while scrolling. Every element with a
 * `data-scroll` attribute gets `--p` between 0 and 1:
 *
 * - `exit`:    0 while the element's top is at the top of the viewport, 1 once
 *              it has scrolled its own height out (the hero).
 * - `enter`:   0 when the element's top reaches the bottom of the viewport,
 *              1 when its top is a quarter of the way down (cards rising in).
 * - `in-view`: 0 when the element's top reaches the bottom of the viewport,
 *              1 once the whole element is on screen (things at the page end).
 * - `sticky`:  0..1 across a tall container whose child is `position: sticky`.
 * - `through`: 0 when it enters at the bottom, 1 when it leaves at the top,
 *              0.5 when centred (parallax, focus).
 *
 * Each also gets `data-on-screen` while any part of it is visible, so CSS can
 * pause decorative loops that would otherwise repaint off screen.
 *
 * The scroller itself gets `--page-p` (reading progress) and
 * `data-nav-hidden` while the reader scrolls down past the hero.
 * With reduced motion the CSS ignores these values (see site.css).
 */
export function useScrollEffects(rootRef: React.RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let lastTop = root.scrollTop;

    const update = () => {
      frame = 0;
      const vh = root.clientHeight || window.innerHeight;
      const top = root.scrollTop;
      const max = root.scrollHeight - vh;
      root.style.setProperty('--page-p', (max > 0 ? clamp01(top / max) : 0).toFixed(4));

      // Hide the nav while reading down, bring it back on any upward scroll.
      const delta = top - lastTop;
      if (Math.abs(delta) > 4) {
        root.dataset.navHidden = String(delta > 0 && top > vh * 0.6);
        lastTop = top;
      }

      root.querySelectorAll<HTMLElement>('[data-scroll]').forEach((el) => {
        const r = el.getBoundingClientRect();
        const onScreen = r.bottom > 0 && r.top < vh;
        if ((el.dataset.onScreen === 'true') !== onScreen) el.dataset.onScreen = String(onScreen);
        if (reduce.matches) return;
        let p: number;
        switch (el.dataset.scroll) {
          case 'exit':
            p = -r.top / Math.max(1, r.height);
            break;
          case 'enter':
            p = (vh - r.top) / (vh * 0.75);
            break;
          case 'in-view':
            p = (vh - r.top) / Math.max(1, Math.min(r.height, vh));
            break;
          case 'sticky':
            p = -r.top / Math.max(1, r.height - vh);
            break;
          default:
            p = (vh - r.top) / (vh + r.height);
        }
        el.style.setProperty('--p', clamp01(p).toFixed(4));
      });
    };

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    root.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    reduce.addEventListener?.('change', schedule);
    update();
    // Fonts and lazy images change layout after the first paint.
    void document.fonts?.ready.then(schedule);

    return () => {
      cancelAnimationFrame(frame);
      root.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      reduce.removeEventListener?.('change', schedule);
    };
  }, [rootRef]);
}

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}
