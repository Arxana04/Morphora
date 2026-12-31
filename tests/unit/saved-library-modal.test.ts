import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultCharacterConfig } from '@character-studio/shared-types';
import { SavedLibraryModal } from '../../apps/creator/src/components/Modals';
import * as db from '../../apps/creator/src/storage/characterDb';
import { useCreatorStore } from '../../apps/creator/src/store/useCreatorStore';

vi.mock('../../apps/creator/src/storage/characterDb', async (original) => {
  const actual = await original<typeof import('../../apps/creator/src/storage/characterDb')>();
  return {
    ...actual,
    listSavedCharacters: vi.fn(actual.listSavedCharacters),
    renameCharacterRecord: vi.fn(actual.renameCharacterRecord),
    duplicateCharacterRecord: vi.fn(actual.duplicateCharacterRecord),
    deleteCharacterRecord: vi.fn(actual.deleteCharacterRecord),
  };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const EMPTY = 'No saved characters yet';
const broken = () => Promise.reject(new Error('storage failed'));
const originalShowModal = HTMLDialogElement.prototype.showModal;
const originalClose = HTMLDialogElement.prototype.close;

let container: HTMLDivElement;
let root: Root;

const alertText = () => container.querySelector('[role="alert"]')?.textContent ?? null;
const names = () => useCreatorStore.getState().savedCharacters.map((r) => r.config.name).sort();

function button(label: string): HTMLButtonElement {
  const found = [...container.querySelectorAll('button')].find(
    (b) => b.getAttribute('aria-label') === label || b.textContent?.trim() === label,
  );
  if (!found) throw new Error(`No button "${label}"`);
  return found;
}
const click = (label: string) => act(async () => button(label).click());

async function type(value: string) {
  const input = container.querySelector<HTMLInputElement>('input[type="text"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

const open = () =>
  act(async () => root.render(createElement(SavedLibraryModal, { onClose: () => undefined })));

beforeEach(() => {
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  localStorage.clear();
  useCreatorStore.setState({ savedCharacters: [], savedCharactersStatus: 'loading' });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  HTMLDialogElement.prototype.showModal = originalShowModal;
  HTMLDialogElement.prototype.close = originalClose;
});

describe('Saved Characters: reading the list', () => {
  it('says the library is empty only once it was read', async () => {
    let finish!: (records: []) => void;
    vi.mocked(db.listSavedCharacters).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    await open();
    expect(container.textContent).not.toContain(EMPTY);
    await act(async () => finish([]));
    expect(container.textContent).toContain(EMPTY);
    expect(alertText()).toBeNull();
  });

  it('reports a failed read instead of an empty library', async () => {
    vi.mocked(db.listSavedCharacters).mockImplementationOnce(broken);
    await open();
    expect(alertText()).toContain('Could not read your saved characters');
    expect(container.textContent).not.toContain(EMPTY);
  });
});

describe('Saved Characters: failed actions', () => {
  beforeEach(async () => {
    await db.saveCharacterRecord({ ...createDefaultCharacterConfig('female', 'female_slim'), name: 'Mira' });
    await open();
  });

  it.each([
    ['', 'Enter a name'],
    ['<>', 'Enter a name'],
    ['A'.repeat(65), '64 characters or fewer'],
  ])('explains why the name "%s" is refused, then clears the message', async (name, message) => {
    await click('Rename Mira');
    await type(name);
    await click('Save');
    expect(alertText()).toContain(message);
    expect(names()).toEqual(['Mira']);

    await type('Kai');
    await click('Save');
    expect(alertText()).toBeNull();
    expect(names()).toEqual(['Kai']);
  });

  it('reports a rename that storage refuses and keeps the text', async () => {
    vi.mocked(db.renameCharacterRecord).mockImplementationOnce(broken);
    await click('Rename Mira');
    await type('Kai');
    await click('Save');
    expect(alertText()).toContain('Could not rename');
    expect(container.querySelector<HTMLInputElement>('input[type="text"]')?.value).toBe('Kai');
  });

  it('reports a failed duplicate until one works', async () => {
    vi.mocked(db.duplicateCharacterRecord).mockImplementationOnce(broken).mockResolvedValueOnce(null);
    await click('Duplicate Mira');
    expect(alertText()).toContain('Could not duplicate');
    // The character was removed in another tab.
    await click('Duplicate Mira');
    expect(alertText()).toContain('Could not duplicate');
    await click('Duplicate Mira');
    expect(alertText()).toBeNull();
    expect(names()).toEqual(['Mira', 'Mira (Copy)']);
  });

  it('reports a failed delete until one works', async () => {
    vi.mocked(db.deleteCharacterRecord).mockImplementationOnce(broken);
    await click('Delete Mira');
    await click('Delete');
    expect(alertText()).toContain('Could not delete');
    expect(button('Cancel').disabled).toBe(false);
    await click('Delete');
    expect(alertText()).toBeNull();
    expect(container.textContent).toContain(EMPTY);
  });

  it('leaves Escape to the dialog as soon as the deleted character is gone', async () => {
    const pressEscape = async () => {
      const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      await act(async () => { document.body.dispatchEvent(event); });
      return event;
    };
    await click('Delete Mira');
    expect((await pressEscape()).defaultPrevented).toBe(true);

    // The list is still being read again after the delete.
    let finish!: (records: []) => void;
    vi.mocked(db.listSavedCharacters).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    await click('Delete Mira');
    await click('Delete');
    expect(container.textContent).toContain(EMPTY);
    expect((await pressEscape()).defaultPrevented).toBe(false);
    await act(async () => finish([]));
    expect(alertText()).toBeNull();
  });

  it('removes a deleted character even when the list cannot be read again', async () => {
    vi.stubGlobal('indexedDB', {
      open: () => {
        const req: { error: Error; onerror: (() => void) | null } = { error: new Error('Database is damaged'), onerror: null };
        queueMicrotask(() => req.onerror?.());
        return req;
      },
    });
    try {
      await click('Delete Mira');
      await click('Delete');
      await vi.waitFor(() => expect(useCreatorStore.getState().savedCharactersStatus).toBe('failed'));
      expect(names()).toEqual([]);
      expect(container.querySelector('[data-testid^="saved-item-"]')).toBeNull();
      expect(alertText()).toContain('Could not read your saved characters');
      expect(container.textContent).not.toContain(EMPTY);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
