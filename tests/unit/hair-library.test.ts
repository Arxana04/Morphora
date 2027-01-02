import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HairLibrary } from '../../apps/creator/src/components/HairLibrary';

const store = vi.hoisted(() => ({ setUniversalHairDesign: vi.fn() }));

vi.mock('../../apps/creator/src/store/useCreatorStore', () => {
  const useCreatorStore = (select: (state: unknown) => unknown) => select({
    config: { appearance: { universalHairDesign: null } },
  });
  useCreatorStore.getState = () => ({ setUniversalHairDesign: store.setUniversalHairDesign });
  return { useCreatorStore };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement;
let root: Root;
const key = 'morphora.hairLibrary.v1.1700000000000saved-id';

function button(label: string) {
  const found = [...container.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === label || b.textContent?.trim() === label);
  if (!found) throw new Error(`Missing button ${label}; saw ${[...container.querySelectorAll('button')].map(b => b.getAttribute('aria-label') ?? b.textContent?.trim()).join(', ')}`);
  return found;
}

const click = (label: string) => act(async () => button(label).click());

async function openLibrary() {
  await act(async () => root.render(createElement(HairLibrary)));
  const details = container.querySelector('details')!;
  await act(async () => {
    details.open = true;
    details.dispatchEvent(new Event('toggle'));
  });
}

function renameInput() {
  const input = container.querySelector<HTMLInputElement>('input[aria-label^="Rename "]');
  if (!input) throw new Error('Missing rename input');
  return input;
}

async function typeRename(value: string) {
  const input = renameInput();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(key, JSON.stringify({ version: 2, id: 'saved-id', label: 'Weekend waves' }));
  vi.clearAllMocks();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe('hair library rename and delete', () => {
  it('renames a saved hairstyle from the keyboard, rejecting blank names and keeping the 80 character limit', async () => {
    await openLibrary();
    button('Rename Weekend waves').focus();
    await click('Rename Weekend waves');
    expect(document.activeElement).toBe(renameInput());
    expect(renameInput().value).toBe('Weekend waves');
    expect(renameInput().maxLength).toBe(80);

    await typeRename('   ');
    expect(button('Save name').disabled).toBe(true);
    await act(async () => {
      renameInput().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    });
    expect(JSON.parse(localStorage.getItem(key)!).label).toBe('Weekend waves');

    await typeRename('  Evening waves  ');
    await act(async () => {
      renameInput().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    });
    expect(JSON.parse(localStorage.getItem(key)!).label).toBe('Evening waves');
    expect(container.textContent).toContain('Use Evening waves');
    expect(document.activeElement).toBe(button('Rename Evening waves'));
    expect(store.setUniversalHairDesign).not.toHaveBeenCalled();
  });

  it('cancels a rename with Escape without changing the saved name', async () => {
    await openLibrary();
    await click('Rename Weekend waves');
    await typeRename('Discarded name');
    await act(async () => {
      renameInput().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    });
    expect(JSON.parse(localStorage.getItem(key)!).label).toBe('Weekend waves');
    expect(container.querySelector('input[aria-label^="Rename "]')).toBeNull();
    expect(document.activeElement).toBe(button('Rename Weekend waves'));
  });

  it('does not save or cancel a rename while an IME composition is active', async () => {
    await openLibrary();
    await click('Rename Weekend waves');
    await typeRename('Composed name');
    for (const eventKey of ['Enter', 'Escape']) {
      await act(async () => {
        renameInput().dispatchEvent(new KeyboardEvent('keydown', { key: eventKey, bubbles: true, cancelable: true, isComposing: true }));
      });
      expect(JSON.parse(localStorage.getItem(key)!).label).toBe('Weekend waves');
      expect(renameInput().value).toBe('Composed name');
    }
  });

  it('asks by name before deleting and does not change the hair on the character', async () => {
    await openLibrary();
    button('Delete Weekend waves').focus();
    await click('Delete Weekend waves');
    expect(container.textContent).toContain('Delete “Weekend waves”?');
    expect(document.activeElement).toBe(button('Cancel'));
    expect(localStorage.getItem(key)).not.toBeNull();

    await click('Cancel');
    expect(document.activeElement).toBe(button('Delete Weekend waves'));
    expect(localStorage.getItem(key)).not.toBeNull();

    await click('Delete Weekend waves');
    await click('Delete');
    expect(localStorage.getItem(key)).toBeNull();
    expect(container.textContent).not.toContain('Use Weekend waves');
    expect(container.textContent).toContain('Deleted Weekend waves.');
    const summary = container.querySelector('summary')!;
    expect(summary.tabIndex).toBe(0);
    expect(document.activeElement).toBe(summary);
    expect(store.setUniversalHairDesign).not.toHaveBeenCalled();
  });
});
