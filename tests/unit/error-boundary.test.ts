import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ErrorBoundary } from '../../apps/creator/src/components/ErrorBoundary';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Boom(): never {
  throw new Error('kaboom for the test');
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

describe('ErrorBoundary', () => {
  it('shows a way back when the studio page crashes', async () => {
    await act(async () => {
      root.render(createElement(ErrorBoundary, { variant: 'page', children:  createElement(Boom) }));
    });
    const alert = container.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('The studio hit a snag');
    expect(alert?.textContent).toContain('unsaved work');
    expect(container.querySelector('button')?.textContent).toBe('Reload studio');
    const home = container.querySelector('a');
    expect(home?.textContent).toBe('Back to home');
    expect(home?.getAttribute('href')).toBe('#/');
    const details = container.querySelector('details');
    expect(details?.querySelector('summary')?.textContent).toBe('Details');
    expect(details?.textContent).toContain('kaboom for the test');
  });

  it('lets a crashed dialog close without losing the character behind it', async () => {
    function Harness() {
      const [open, setOpen] = useState(true);
      return createElement(
        'div',
        null,
        createElement('p', null, 'Your character'),
        createElement(
          ErrorBoundary,
          { variant: 'dialog', onClose: () => setOpen(false) , children:
          open ? createElement(Boom) : null },
        ),
      );
    }
    await act(async () => {
      root.render(createElement(Harness));
    });
    expect(container.textContent).toContain('Your character');
    expect(container.textContent).toContain('This dialog hit a snag');
    const close = container.querySelector('button');
    expect(close?.textContent).toBe('Close dialog');
    await act(async () => close?.click());
    expect(container.textContent).toContain('Your character');
    expect(container.textContent).not.toContain('This dialog hit a snag');
  });
});
