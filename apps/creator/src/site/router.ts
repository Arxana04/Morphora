import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';

/**
 * Hash routes keep the site working on static hosts (GitHub Pages) without
 * server rewrites: `#/` is the landing page, `#/studio` the character studio.
 */
export type Route = 'home' | 'studio';

export function parseRoute(hash: string): Route {
  return /^#\/studio(?:[/?]|$)/.test(hash) ? 'studio' : 'home';
}

type ViewTransitionDocument = Document & {
  startViewTransition?: (update: () => Promise<void> | void) => { finished: Promise<void>; ready?: Promise<void>; updateCallbackDone?: Promise<void>; skipTransition?: () => void };
};

/**
 * The current route. Route changes run inside a view transition where the
 * browser supports it: `prepare` (e.g. loading the next page's chunk) finishes
 * before the old page is captured, so the cross-fade never shows a spinner.
 */
export function useRoute(prepare?: (route: Route) => Promise<unknown>): Route {
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash));
  useEffect(() => {
    let current = parseRoute(window.location.hash);
    const onChange = () => {
      const next = parseRoute(window.location.hash);
      if (next === current) return;
      current = next;
      let committed = false;
      const commit = () => {
        if (committed || current !== next) return;
        committed = true;
        flushSync(() => setRoute(next));
        window.scrollTo(0, 0);
      };
      const doc = document as ViewTransitionDocument;
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const ready = prepare ? prepare(next).catch(() => undefined) : Promise.resolve();
      if (!doc.startViewTransition || reduced) {
        void ready.then(commit);
        return;
      }
      void ready.then(() => {
        const transition = doc.startViewTransition!(commit);
        // A hidden tab or a superseded navigation aborts the animation; the page still updates.
        for (const p of [transition.finished, transition.ready, transition.updateCallbackDone]) p?.catch(() => undefined);
        // A busy device can take a while to snapshot the old page; never let the
        // animation hold the navigation back.
        window.setTimeout(() => {
          if (committed) return;
          transition.skipTransition?.();
          commit();
        }, 450);
      });
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, [prepare]);
  return route;
}

export function navigate(route: Route, section?: string): void {
  const hash = route === 'studio' ? '#/studio' : section ? `#/${section}` : '#/';
  if (window.location.hash !== hash) window.location.hash = hash;
}

export const STUDIO_HREF = '#/studio';
export const REPO_URL = 'https://github.com/Arxana04/Morphora';
