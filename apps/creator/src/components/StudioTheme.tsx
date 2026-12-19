import React, { createContext, useContext, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import '@fontsource-variable/geist';
import '@fontsource-variable/source-serif-4/standard.css';
import './studio-theme.css';

const key = 'morphora.studio.theme';
export const Appearance = createContext({ light: false, toggle: () => {} });

export function StudioTheme({ children }: React.PropsWithChildren) {
  const [light, setLight] = useState(() => {
    try { return localStorage.getItem(key) === 'light'; } catch { return false; }
  });
  const toggle = () => {
    setLight(!light);
    try { localStorage.setItem(key, light ? 'dark' : 'light'); } catch { /* Session only */ }
  };
  return (
    <Appearance.Provider value={{ light, toggle }}>
      <div className="studio-shell" data-theme={light ? 'light' : 'dark'}>{children}</div>
    </Appearance.Provider>
  );
}

export function ThemeToggle() {
  const { light, toggle } = useContext(Appearance);
  const label = light ? 'Switch to dark mode' : 'Switch to light mode';
  return (
    <button type="button" aria-label={label} title={label} onClick={toggle} className="theme-toggle">
      {light ? <Moon size={17} /> : <Sun size={17} />}
    </button>
  );
}
