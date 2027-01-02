import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BodyTab } from '../../apps/creator/src/components/PosePanel';
import { WardrobePresets } from '../../apps/creator/src/components/WardrobePresets';
import { deletePose } from '../../apps/creator/src/runtime/posing';

vi.mock('../../apps/creator/src/runtime/posing', () => ({
  usePoseLibrary: () => ({ poses: [{ id: 'pose-1', name: 'Wave', pose: {} }] }),
  usePosing: (select: (state: unknown) => unknown) => select({ joint: null }),
  currentPose: () => ({ joints: {} }),
  deletePose: vi.fn(),
}));

vi.mock('../../apps/creator/src/store/useCreatorStore', () => ({
  useCreatorStore: (select: (state: unknown) => unknown) => select({
    config: { body: { assetId: 'body', assetVersion: '1' }, gender: 'female', slots: {}, appearance: {} },
    patchCharacter: vi.fn(),
  }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement;
let root: Root;
const storageKey = 'morphora.wardrobe.v1:female:body:1';

function button(label: string) {
  const found = [...container.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === label || b.textContent?.trim() === label);
  if (!found) throw new Error(`Missing button ${label}`);
  return found;
}

const click = (label: string) => act(async () => button(label).click());
const escape = () => act(async () => { document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(storageKey, JSON.stringify([{ name: 'Weekend', slots: {} }]));
  vi.clearAllMocks();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe.each([
  { name: 'pose', item: 'Wave', trigger: 'Delete Wave', component: () => createElement(BodyTab) },
  { name: 'wardrobe preset', item: 'Weekend', trigger: 'Remove Weekend', component: () => createElement(WardrobePresets, { width: 300 }) },
])('$name deletion', ({ item, trigger, component }) => {
  it('asks by name, restores focus on cancel and Escape, and deletes only on confirmation', async () => {
    await act(async () => root.render(component()));
    button(trigger).focus();
    await click(trigger);
    expect(container.textContent).toContain(`Delete “${item}”?`);
    expect(document.activeElement).toBe(button('Cancel'));
    const questionId = button('Cancel').getAttribute('aria-describedby');
    expect(questionId).toBeTruthy();
    expect(document.getElementById(questionId!)?.textContent).toBe(`Delete “${item}”?`);
    expect(button('Delete').getAttribute('aria-describedby')).toBe(questionId);
    expect(deletePose).not.toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem(storageKey)!)).toHaveLength(1);

    await click('Cancel');
    expect(document.activeElement).toBe(button(trigger));
    await click(trigger);
    const dialog = document.createElement('dialog');
    dialog.open = true;
    const input = document.createElement('input');
    dialog.appendChild(input);
    document.body.appendChild(dialog);
    input.focus();
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    await act(async () => { input.dispatchEvent(event); });
    expect(event.defaultPrevented).toBe(false);
    expect(container.textContent).toContain(`Delete “${item}”?`);
    dialog.remove();
    await escape();
    expect(document.activeElement).toBe(button(trigger));
    expect(deletePose).not.toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem(storageKey)!)).toHaveLength(1);

    await click(trigger);
    await click('Delete');
    if (item === 'Wave') expect(deletePose).toHaveBeenCalledWith('pose-1');
    else expect(JSON.parse(localStorage.getItem(storageKey)!)).toEqual([]);
  });
});
