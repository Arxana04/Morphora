import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { writePuppet, type LayerInput, type PuppetInput } from '@character-studio/puppet';
import { PuppetPanel } from '../../apps/creator/src/components/PuppetPanel';
import { closePuppet, isPuppetModified, posePuppet, restorePuppet, usePuppet } from '../../apps/creator/src/puppet/session';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const PNG = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);

function makePuppetBuffer(): ArrayBuffer {
  const points = Float32Array.of(0, 1.5, 0, 0.1, 1.5, 0, 0, 1.7, 0);
  const normals = Int8Array.of(0, 0, 127, 0, 0, 127, 0, 0, 127);
  const uvs = Float32Array.of(0, 0, 1, 0, 0, 1);
  const triangles = Uint32Array.of(0, 1, 2);
  const weights = Uint8Array.of(0, 0, 255, 0, 0, 255, 0, 0, 255);
  const face: LayerInput = { id: 'Face', role: 'face', texture: 0, points, normals, uvs, triangles, weights, shapes: [] };
  const input: PuppetInput = {
    name: 'Test Puppet',
    canvas: { left: -0.5, right: 0.5, bottom: 1, top: 1.9 },
    joints: [[0, 1, 0], [0, 1.42, 0], [0, 1.5, 0]],
    eyes: [[0.03, 1.61, 0.07], [-0.03, 1.61, 0.07]],
    limits: { yaw: 30, pitch: 20 },
    layers: [face],
    pictures: [{ type: 'image/png', bytes: PNG, size: PNG.byteLength }],
  };
  return writePuppet(input).buffer;
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  closePuppet();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  closePuppet();
});

describe('puppet dirty tracking for pose and expression', () => {
  it('marks a saved puppet modified after a pose-only slider change and clean when restored', () => {
    restorePuppet(makePuppetBuffer(), {}, []);
    expect(isPuppetModified()).toBe(false);

    posePuppet({ values: { 'head.yaw': 15 } });
    expect(isPuppetModified()).toBe(true);

    posePuppet({ values: { 'head.yaw': 0 } });
    expect(isPuppetModified()).toBe(false);
  });

  it('marks a saved puppet modified after an expression-only change', () => {
    restorePuppet(makePuppetBuffer(), {}, []);
    expect(isPuppetModified()).toBe(false);

    posePuppet({ expression: 'happy' });
    expect(isPuppetModified()).toBe(true);

    // Overriding the expression's active parameters back to 0 matches the saved rest pose.
    posePuppet({ values: { 'mouth.smile': 0, 'brow.up': 0 } });
    expect(isPuppetModified()).toBe(false);

    posePuppet({ expression: 'neutral', values: {} });
    expect(isPuppetModified()).toBe(false);
  });

  it('keeps a saved pose clean on restore and detects reset or edits away from it', () => {
    const saved = { 'head.yaw': 15 };
    restorePuppet(makePuppetBuffer(), saved, []);
    // Mutating the caller's object must not corrupt the saved snapshot.
    saved['head.yaw'] = 0;
    expect(isPuppetModified()).toBe(false);

    posePuppet({ values: { 'head.yaw': 10 } });
    expect(isPuppetModified()).toBe(true);

    posePuppet({ values: { 'head.yaw': 15 } });
    expect(isPuppetModified()).toBe(false);

    posePuppet({ values: {}, expression: 'neutral' });
    expect(isPuppetModified()).toBe(true);
  });

  it('does not treat drive, microphone, or gesture changes as unsaved pose edits', () => {
    restorePuppet(makePuppetBuffer(), {}, []);
    expect(isPuppetModified()).toBe(false);

    posePuppet({ drive: 'idle', microphone: true, gesture: { id: 'nod', count: 1 } });
    expect(isPuppetModified()).toBe(false);
  });

  it('prompts before closing the puppet after a pose-only or expression-only edit', async () => {
    restorePuppet(makePuppetBuffer(), {}, []);
    await act(async () => {
      root.render(createElement(PuppetPanel, { standalone: true }));
    });

    await act(async () => {
      posePuppet({ values: { 'head.yaw': 15 } });
    });

    const closeBtn = () => container.querySelector<HTMLButtonElement>('[data-testid="puppet-close"]')!;
    await act(async () => {
      closeBtn().click();
    });

    const alert = container.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('Discard unsaved pose, layer and timeline edits?');
    expect(usePuppet.getState().puppet).not.toBeNull();

    const keepBtn = [...alert!.querySelectorAll('button')].find((b) => b.textContent === 'Keep puppet')!;
    await act(async () => {
      keepBtn.click();
    });
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(usePuppet.getState().puppet).not.toBeNull();

    await act(async () => {
      posePuppet({ values: {}, expression: 'happy' });
    });
    await act(async () => {
      closeBtn().click();
    });
    const discardAlert = container.querySelector('[role="alert"]')!;
    const discardBtn = [...discardAlert.querySelectorAll('button')].find((b) => b.textContent === 'Discard edits')!;
    await act(async () => {
      discardBtn.click();
    });
    expect(usePuppet.getState().puppet).toBeNull();
  });
});
