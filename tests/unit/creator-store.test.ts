import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CharacterConfigSchema, createDefaultCharacterConfig } from '@character-studio/shared-types';
import { normalizeSliderValue, useCreatorStore } from '../../apps/creator/src/store/useCreatorStore';

const initial = useCreatorStore.getState();

describe('creator store input handling', () => {
  beforeEach(() => {
    localStorage.clear();
    useCreatorStore.setState(initial, true);
    useCreatorStore.getState().createNewCharacter('male');
  });

  it('requires consent and preserves the original when migrating an archived Alex save', () => {
    const original = createDefaultCharacterConfig('male');
    const before = structuredClone(original);
    const current = useCreatorStore.getState().config;
    const dialog = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    try {
      useCreatorStore.getState().loadNewConfig(original);
      expect(useCreatorStore.getState().config).toBe(current);
      useCreatorStore.getState().loadNewConfig(original);
      const copy = useCreatorStore.getState().config;
      expect(copy.body.assetId).toBe('body_male_alex_v2');
      expect(copy.characterId).not.toBe(original.characterId);
      expect(original).toEqual(before);
      expect(useCreatorStore.getState().hasUnsavedChanges).toBe(true);
      useCreatorStore.getState().undo();
      expect(useCreatorStore.getState().config).toEqual(current);
    } finally {
      dialog.mockRestore();
    }
  });

  it('normalizes slider values and rejects non-finite input', () => {
    expect(normalizeSliderValue(1.23456, 0, 2, 2)).toBe(1.23);
    expect(normalizeSliderValue(5, 0, 1, 3)).toBe(1);
    expect(normalizeSliderValue(-5, 0, 1, 3)).toBe(0);
    expect(normalizeSliderValue(Number.NaN, 0, 1, 3)).toBeNull();
    expect(normalizeSliderValue(Number.POSITIVE_INFINITY, 0, 1, 3)).toBeNull();
  });

  it('ignores NaN slider input without touching config or history', () => {
    const store = useCreatorStore.getState();
    const before = structuredClone(store.config);
    store.setHeight(Number.NaN);
    store.setMorph('muscularity', Number.NaN);
    store.setProportion('legProportion', Number.NaN);
    const after = useCreatorStore.getState();
    expect(after.config).toEqual(before);
    expect(after.undoStack).toHaveLength(0);
    expect(CharacterConfigSchema.safeParse(after.config).success).toBe(true);
  });

  it('clamps out-of-range values to schema limits', () => {
    const store = useCreatorStore.getState();
    store.setHeight(9);
    store.setProportion('armProportion', 4);
    store.setMorph('bodyMass', -1);
    const { config } = useCreatorStore.getState();
    expect(config.body.height).toBe(2.2);
    expect(config.body.proportions.armProportion).toBe(1.3);
    expect(config.body.morphs.bodyMass).toBe(0);
    expect(CharacterConfigSchema.safeParse(config).success).toBe(true);
  });

  it('rejects malformed skin tones and normalizes valid ones', () => {
    const store = useCreatorStore.getState();
    store.setSkinTone('red');
    expect(useCreatorStore.getState().config.appearance.skinTone).toBe(initial.config.appearance.skinTone);
    expect(useCreatorStore.getState().errorMessage).toMatch(/Invalid skin tone/);
    store.setSkinTone(' #abcdef ');
    expect(useCreatorStore.getState().config.appearance.skinTone).toBe('#ABCDEF');
  });

  it('resets a morph the preset does not define to its declared default', () => {
    const store = useCreatorStore.getState();
    store.setMorph('neckThickness', 0.9);
    store.resetMorph('neckThickness');
    expect(useCreatorStore.getState().config.body.morphs.neckThickness).toBe(0.4);
  });

  it('supports undo/redo and coalesces rapid edits to the same control', () => {
    const store = useCreatorStore.getState();
    const startHeight = store.config.body.height;
    store.setHeight(1.8);
    store.setHeight(1.85);
    expect(useCreatorStore.getState().undoStack).toHaveLength(1);
    useCreatorStore.getState().undo();
    expect(useCreatorStore.getState().config.body.height).toBe(startHeight);
    useCreatorStore.getState().redo();
    expect(useCreatorStore.getState().config.body.height).toBe(1.85);
  });

  it('keeps edits made during an in-flight save marked as unsaved', async () => {
    const store = useCreatorStore.getState();
    store.setHeight(1.8);
    const saving = useCreatorStore.getState().saveCurrentCharacter();
    useCreatorStore.getState().setHeight(1.9);
    await saving;
    expect(useCreatorStore.getState().hasUnsavedChanges).toBe(true);
    await useCreatorStore.getState().saveCurrentCharacter();
    expect(useCreatorStore.getState().hasUnsavedChanges).toBe(false);
  });
});
