import React, { Suspense, lazy, useEffect } from 'react';
import { type Route, useRoute } from './site/router';
import { ErrorBoundary } from './components/ErrorBoundary';

// Each route is its own chunk, so visitors to the landing page don't download
// the studio UI and vice versa.
// A chunk can fail to download (a CDN hiccup, or a tab left open across a
// redeploy whose old file names are gone): retry once, then reload the page
// once to pick up the current build instead of leaving a blank screen.
const RELOAD_KEY = 'morphora.chunk-reload';
function resilient<T>(load: () => Promise<T>): () => Promise<T> {
  return () =>
    load()
      .catch(() => new Promise((resolve) => setTimeout(resolve, 800)).then(load))
      .then(
        (module) => {
          sessionStorage.removeItem(RELOAD_KEY);
          return module;
        },
        (error: unknown) => {
          if (!sessionStorage.getItem(RELOAD_KEY)) {
            sessionStorage.setItem(RELOAD_KEY, '1');
            window.location.reload();
          }
          throw error;
        },
      );
}
const loadLanding = resilient(() => import('./site/Landing'));
const loadStudio = resilient(() => import('./Studio'));
const Landing = lazy(() => loadLanding().then((m) => ({ default: m.Landing })));
const Studio = lazy(loadStudio);
const preload = (route: Route) => (route === 'studio' ? loadStudio() : loadLanding());

const RouteFallback: React.FC = () => (
  <div className="h-full w-full bg-[#0A0910]" role="status" aria-live="polite">
    <span className="sr-only">Loading Morphora…</span>
  </div>
);

export const App: React.FC = () => {
  const route = useRoute(preload);
  useEffect(() => {
    if (route === 'studio') document.title = 'Morphora Studio';
  }, [route]);
  return (
    <Suspense fallback={<RouteFallback />}>
      {route === 'studio' ? (
        <ErrorBoundary variant="page">
          <Studio />
        </ErrorBoundary>
      ) : (
        <Landing />
      )}
    </Suspense>
  );
};
