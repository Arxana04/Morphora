import React, { Suspense, lazy, useEffect } from 'react';
import { type Route, useRoute } from './site/router';

// Each route is its own chunk, so visitors to the landing page don't download
// the studio UI and vice versa.
const loadLanding = () => import('./site/Landing');
const loadStudio = () => import('./Studio');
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
  return <Suspense fallback={<RouteFallback />}>{route === 'studio' ? <Studio /> : <Landing />}</Suspense>;
};
