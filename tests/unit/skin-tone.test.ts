import React, { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SKIN_TONE_SWATCHES } from '@character-studio/shared-types';
import { SkinTonePicker } from '../../apps/creator/src/components/SkinTonePicker';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

function Harness({ initialTone }: { initialTone: string }) {
  const [skinTone, setSkinTone] = React.useState(initialTone);
  return createElement(SkinTonePicker, { skinTone, onChange: setSkinTone });
}

function getGroup(): HTMLElement {
  const group = container.querySelector('[role="group"][aria-label="Skin tone"]');
  if (!(group instanceof HTMLElement)) throw new Error('Missing Skin tone group');
  return group;
}

function getSwatchButtons(): HTMLButtonElement[] {
  return [...getGroup().querySelectorAll('button')];
}

function getSwatchButton(hex: string): HTMLButtonElement {
  const button = container.querySelector(`button[data-testid="skin-swatch-${hex.slice(1)}"]`);
  if (!(button instanceof HTMLButtonElement)) throw new Error(`Missing swatch button for ${hex}`);
  return button;
}

function getCustomPicker(): HTMLInputElement {
  const input = container.querySelector('input[data-testid="skin-color-picker"]');
  if (!(input instanceof HTMLInputElement)) throw new Error('Missing custom skin tone picker');
  return input;
}

async function pickCustomColor(value: string) {
  const input = getCustomPicker();
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  await act(async () => {
    setter?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe('SkinTonePicker', () => {
  it('groups swatches and announces every tone name and the selected state', async () => {
    const initial = SKIN_TONE_SWATCHES[0]!;
    await act(async () => {
      root.render(createElement(Harness, { initialTone: initial.hex }));
    });

    const buttons = getSwatchButtons();
    expect(buttons).toHaveLength(SKIN_TONE_SWATCHES.length);
    for (const swatch of SKIN_TONE_SWATCHES) {
      const button = getSwatchButton(swatch.hex);
      expect(button.getAttribute('aria-label')).toBe(swatch.name);
      expect(button.getAttribute('title')).toBe(swatch.name);
      expect(button.getAttribute('aria-pressed')).toBe(swatch.hex === initial.hex ? 'true' : 'false');
    }
  });

  it('moves aria-pressed when choosing another skin tone swatch', async () => {
    const first = SKIN_TONE_SWATCHES[0]!;
    const second = SKIN_TONE_SWATCHES[2]!;
    await act(async () => {
      root.render(createElement(Harness, { initialTone: first.hex }));
    });

    await act(async () => {
      getSwatchButton(second.hex).click();
    });

    expect(getSwatchButton(first.hex).getAttribute('aria-pressed')).toBe('false');
    expect(getSwatchButton(second.hex).getAttribute('aria-pressed')).toBe('true');
    expect(getSwatchButtons().filter((b) => b.getAttribute('aria-pressed') === 'true')).toHaveLength(1);
  });

  it('leaves all swatches unpressed for a custom color and selects a swatch when matched case-insensitively', async () => {
    const initial = SKIN_TONE_SWATCHES[1]!;
    const target = SKIN_TONE_SWATCHES[4]!;
    await act(async () => {
      root.render(createElement(Harness, { initialTone: initial.hex.toLowerCase() }));
    });

    expect(getSwatchButton(initial.hex).getAttribute('aria-pressed')).toBe('true');

    await pickCustomColor('#123456');
    for (const button of getSwatchButtons()) {
      expect(button.getAttribute('aria-pressed')).toBe('false');
    }

    await pickCustomColor(target.hex.toLowerCase());
    expect(getSwatchButton(target.hex).getAttribute('aria-pressed')).toBe('true');
    expect(getSwatchButtons().filter((b) => b.getAttribute('aria-pressed') === 'true')).toHaveLength(1);
  });
});
