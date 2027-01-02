import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultCharacterConfig, type CharacterConfig } from '@character-studio/shared-types';
import { WardrobePresets } from '../../apps/creator/src/components/WardrobePresets';

type MockStoreState = {
  config: CharacterConfig;
  patchCharacter: ReturnType<typeof vi.fn>;
};

let storeState: MockStoreState;

vi.mock('../../apps/creator/src/store/useCreatorStore', () => ({
  useCreatorStore: (select: (state: MockStoreState) => unknown) => select(storeState),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

function makeConfig(
  upperId: string | null,
  lowerId: string | null,
  outfitDesign?: CharacterConfig['appearance']['outfitDesign'],
): CharacterConfig {
  const base = createDefaultCharacterConfig('male');
  return {
    ...base,
    appearance: {
      ...base.appearance,
      outfitDesign,
    },
    slots: {
      ...base.slots,
      upperClothing: upperId ? { assetId: upperId, assetVersion: '2.0.0' } : null,
      lowerClothing: lowerId ? { assetId: lowerId, assetVersion: '2.0.0' } : null,
      footwear: null,
      accessories: [],
    },
  };
}

function keyFor(config: CharacterConfig) {
  return ['morphora.wardrobe.v1', config.gender, config.body.assetId, config.body.assetVersion].join(':');
}

function getInput(): HTMLInputElement {
  const input = container.querySelector('input[aria-label="Preset name"]');
  if (!(input instanceof HTMLInputElement)) throw new Error('Missing preset name input');
  return input;
}

function getSubmitButton(): HTMLButtonElement {
  const button = container.querySelector('form button[type="submit"]');
  if (!(button instanceof HTMLButtonElement)) throw new Error('Missing submit button');
  return button;
}

function presetNames(): string[] {
  return [...container.querySelectorAll('button[title^="Equip "]')].map(b => b.textContent?.trim() ?? '');
}

async function typeName(value: string) {
  const input = getInput();
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  await act(async () => {
    setter?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function renderPanel() {
  await act(async () => {
    root.render(createElement(WardrobePresets, { width: 300 }));
  });
}

const sampleDesign: NonNullable<CharacterConfig['appearance']['outfitDesign']> = {
  version: 1,
  top: {
    kind: 'jacket',
    color: '#223344',
    accentColor: '#ccddee',
    collar: 'stand',
    collarHeight: 0.4,
    sleeve: 0.9,
    length: 0.5,
    fit: 0.4,
    closure: 'zip',
  },
};

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
  storeState = {
    config: makeConfig('alex_hoodie_v2', 'alex_trousers_v2'),
    patchCharacter: vi.fn(),
  };
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe('WardrobePresets', () => {
  it('keeps empty and whitespace-only names disabled and ignores empty submits', async () => {
    const key = keyFor(storeState.config);
    localStorage.setItem(key, JSON.stringify([{ name: '', slots: { upperClothing: null, lowerClothing: null, footwear: null, accessories: [] } }]));
    await renderPanel();

    expect(getSubmitButton().disabled).toBe(true);
    expect(getSubmitButton().textContent?.trim()).toBe('Save current outfit');
    expect(container.querySelector('[role="status"]')).toBeNull();
    expect(getInput().getAttribute('aria-describedby')).toBeNull();

    await typeName('   ');
    expect(getSubmitButton().disabled).toBe(true);
    expect(getSubmitButton().textContent?.trim()).toBe('Save current outfit');
    expect(container.querySelector('[role="status"]')).toBeNull();

    const form = container.querySelector('form')!;
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(JSON.parse(localStorage.getItem(key)!)).toHaveLength(1);
  });

  it('adds a new preset at the top and trims surrounding whitespace', async () => {
    const key = keyFor(storeState.config);
    localStorage.setItem(key, JSON.stringify([
      { name: 'Casual', slots: makeConfig('alex_crew_tee_v2', 'alex_shorts_v2').slots },
      { name: 'Formal', slots: makeConfig('alex_gakuran_v2', 'alex_trousers_v2').slots },
    ]));
    await renderPanel();

    await typeName('  Streetwear  ');
    expect(getSubmitButton().disabled).toBe(false);
    expect(getSubmitButton().textContent?.trim()).toBe('Save current outfit');
    expect(container.querySelector('[role="status"]')).toBeNull();

    await act(async () => {
      getSubmitButton().click();
    });

    expect(presetNames()).toEqual(['Streetwear', 'Casual', 'Formal']);
    const saved = JSON.parse(localStorage.getItem(key)!);
    expect(saved.map((item: { name: string }) => item.name)).toEqual(['Streetwear', 'Casual', 'Formal']);
    expect(saved[0].slots.upperClothing?.assetId).toBe('alex_hoodie_v2');
    expect(getInput().value).toBe('');
    expect(getSubmitButton().disabled).toBe(true);
  });

  it('offers to replace when a name is taken, leaves presets untouched before click, and replaces in place on submit', async () => {
    const key = keyFor(storeState.config);
    const initial = [
      { name: 'TopLook', slots: makeConfig('alex_crew_tee_v2', 'alex_shorts_v2').slots },
      { name: 'Weekend', slots: makeConfig('alex_crew_tee_v2', 'alex_trousers_v2').slots, design: sampleDesign },
      { name: 'BottomLook', slots: makeConfig('alex_gakuran_v2', 'alex_trousers_v2').slots },
    ];
    localStorage.setItem(key, JSON.stringify(initial));
    await renderPanel();

    // Typing a used name (even with surrounding whitespace) offers Replace without modifying storage yet.
    await typeName('  Weekend  ');
    expect(getSubmitButton().disabled).toBe(false);
    expect(getSubmitButton().textContent?.trim()).toBe('Replace Weekend');
    const status = container.querySelector('[role="status"]');
    expect(status?.textContent).toContain('Weekend');
    expect(getInput().getAttribute('aria-describedby')).toBe(status?.id);
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual(initial);

    // Changing to an unused name reverts the button without touching Weekend.
    await typeName('Weekend 2');
    expect(getSubmitButton().textContent?.trim()).toBe('Save current outfit');
    expect(container.querySelector('[role="status"]')).toBeNull();
    expect(getInput().getAttribute('aria-describedby')).toBeNull();
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual(initial);

    // Open delete confirmation on Weekend, then type Weekend and confirm Replace.
    const removeWeekend = container.querySelector('button[aria-label="Remove Weekend"]') as HTMLButtonElement;
    await act(async () => removeWeekend.click());
    expect(container.textContent).toContain('Delete “Weekend”?');

    await typeName('Weekend');
    expect(getSubmitButton().textContent?.trim()).toBe('Replace Weekend');

    await act(async () => {
      getSubmitButton().click();
    });

    // Weekend kept its middle position (index 1) with the new outfit and cleared old design.
    expect(presetNames()).toEqual(['TopLook', 'Weekend', 'BottomLook']);
    expect(container.textContent).not.toContain('Delete “Weekend”?');
    const afterMiddle = JSON.parse(localStorage.getItem(key)!);
    expect(afterMiddle.map((item: { name: string }) => item.name)).toEqual(['TopLook', 'Weekend', 'BottomLook']);
    expect(afterMiddle[1].slots.upperClothing?.assetId).toBe('alex_hoodie_v2');
    expect(afterMiddle[1].design).toBeUndefined();
    expect(afterMiddle[0]).toEqual(initial[0]);
    expect(afterMiddle[2]).toEqual(initial[2]);
    expect(getInput().value).toBe('');
    expect(getSubmitButton().disabled).toBe(true);
    expect(getSubmitButton().textContent?.trim()).toBe('Save current outfit');

    // Switch away first so equipping Weekend proves it restores the replaced slots and clears design.
    storeState.config = makeConfig('alex_crew_tee_v2', 'alex_shorts_v2', sampleDesign);
    await renderPanel();

    const equipWeekend = container.querySelector('button[title="Equip Weekend"]') as HTMLButtonElement;
    await act(async () => equipWeekend.click());
    expect(storeState.patchCharacter).toHaveBeenCalledWith(
      'wardrobe:Weekend',
      expect.objectContaining({
        appearance: expect.objectContaining({
          outfitDesign: undefined,
        }),
        slots: expect.objectContaining({
          upperClothing: { assetId: 'alex_hoodie_v2', assetVersion: '2.0.0' },
          lowerClothing: { assetId: 'alex_trousers_v2', assetVersion: '2.0.0' },
        }),
      }),
    );

    // Replacing first and last items via form submit preserves their positions too.
    storeState.config = makeConfig('alex_studio_hoodie', 'alex_shorts_v2', sampleDesign);
    await renderPanel();

    await typeName('TopLook');
    await act(async () => {
      container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(presetNames()).toEqual(['TopLook', 'Weekend', 'BottomLook']);
    expect(JSON.parse(localStorage.getItem(key)!)[0].design).toEqual(sampleDesign);

    // Switch to a different outfit without a custom design so equipping TopLook proves design restoration.
    storeState.config = makeConfig('alex_studio_hoodie', 'alex_trousers_v2');
    await renderPanel();

    const equipTopLook = container.querySelector('button[title="Equip TopLook"]') as HTMLButtonElement;
    await act(async () => equipTopLook.click());
    expect(storeState.patchCharacter).toHaveBeenCalledWith(
      'wardrobe:TopLook',
      expect.objectContaining({
        appearance: expect.objectContaining({
          outfitDesign: sampleDesign,
        }),
        slots: expect.objectContaining({
          upperClothing: { assetId: 'alex_studio_hoodie', assetVersion: '2.0.0' },
          lowerClothing: { assetId: 'alex_shorts_v2', assetVersion: '2.0.0' },
        }),
      }),
    );

    await typeName('BottomLook');
    await act(async () => {
      getSubmitButton().click();
    });
    expect(presetNames()).toEqual(['TopLook', 'Weekend', 'BottomLook']);
    expect(JSON.parse(localStorage.getItem(key)!)[2].slots.upperClothing?.assetId).toBe('alex_studio_hoodie');

    // Adding a brand new name after replacing still inserts at the top.
    await typeName('FreshLook');
    await act(async () => {
      getSubmitButton().click();
    });
    expect(presetNames()).toEqual(['FreshLook', 'TopLook', 'Weekend', 'BottomLook']);
  });

  it('keeps existing presets and typed name when storage write fails during replace', async () => {
    const key = keyFor(storeState.config);
    const initial = [
      { name: 'Weekend', slots: makeConfig('alex_crew_tee_v2', 'alex_shorts_v2').slots },
    ];
    localStorage.setItem(key, JSON.stringify(initial));
    await renderPanel();

    await typeName('Weekend');
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });

    await act(async () => {
      getSubmitButton().click();
    });

    expect(setItemSpy).toHaveBeenCalled();
    expect(container.querySelector('[role="alert"]')?.textContent).toBe('Could not save presets on this device.');
    expect(getInput().value).toBe('Weekend');
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual(initial);
  });

  it('clones saved slots so later mutations do not alter stored presets', async () => {
    const accessory = { assetId: 'acc_glasses', assetVersion: '1.0.0' };
    storeState.config = {
      ...storeState.config,
      slots: {
        ...storeState.config.slots,
        accessories: [accessory],
      },
    };
    await renderPanel();

    await typeName('Snapshot');
    await act(async () => {
      getSubmitButton().click();
    });

    storeState.config.slots.accessories.push({ assetId: 'acc_hat', assetVersion: '1.0.0' });
    const equipBtn = container.querySelector('button[title="Equip Snapshot"]') as HTMLButtonElement;
    await act(async () => equipBtn.click());

    expect(storeState.patchCharacter).toHaveBeenCalledWith(
      'wardrobe:Snapshot',
      expect.objectContaining({
        slots: expect.objectContaining({
          accessories: [accessory],
        }),
      }),
    );
  });
});
