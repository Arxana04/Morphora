import { useId, useRef } from 'react';
import type React from 'react';

export function nextTabId<T extends string>(ids: readonly T[], activeId: T, key: string): T | null {
  if (ids.length === 0) return null;
  const idx = ids.indexOf(activeId);
  const current = idx >= 0 ? idx : 0;
  if (key === 'ArrowRight') return ids[(current + 1) % ids.length] ?? null;
  if (key === 'ArrowLeft') return ids[(current - 1 + ids.length) % ids.length] ?? null;
  if (key === 'Home') return ids[0] ?? null;
  if (key === 'End') return ids[ids.length - 1] ?? null;
  return null;
}

export function useTabList<T extends string>(
  ids: readonly T[],
  activeId: T,
  onSelect: (id: T) => void,
) {
  const baseId = useId();
  const refs = useRef<Partial<Record<T, HTMLButtonElement | null>>>({});

  const tabId = (id: T) => `${baseId}-tab-${id}`;
  const panelId = (id: T) => `${baseId}-panel-${id}`;

  const tabProps = (id: T) => ({
    ref: (el: HTMLButtonElement | null) => {
      refs.current[id] = el;
    },
    id: tabId(id),
    role: 'tab' as const,
    'aria-selected': activeId === id,
    'aria-controls': panelId(id),
    tabIndex: activeId === id ? 0 : -1,
    onKeyDown: (event: React.KeyboardEvent<HTMLButtonElement>) => {
      // Alt or Cmd with an arrow key is the browser's Back and Forward.
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const next = nextTabId(ids, activeId, event.key);
      if (!next) return;
      event.preventDefault();
      onSelect(next);
      refs.current[next]?.focus();
    },
  });

  const panelProps = (id: T = activeId) => ({
    id: panelId(id),
    role: 'tabpanel' as const,
    'aria-labelledby': tabId(id),
  });

  return { tabProps, panelProps };
}
