import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { characterFileJson } from '@character-studio/character-document';
import {
  LEFT_PANEL_DEFAULT,
  LEFT_PANEL_MAX,
  LEFT_PANEL_MIN,
  RIGHT_PANEL_DEFAULT,
  RIGHT_PANEL_MAX,
  RIGHT_PANEL_MIN,
  STUDIO_PREFERENCES_KEY,
  defaultStudioPreferences,
  loadStudioPreferences,
  sanitizeStudioPreferences,
} from '../../apps/creator/src/storage/studioPreferences';

describe('studio preferences persistence', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('saves panel widths and viewport settings in one entry and restores them on reload', async () => {
    vi.resetModules();
    const { useCreatorStore } = await import('../../apps/creator/src/store/useCreatorStore');
    const store = useCreatorStore.getState();

    store.setLeftWidth(256);
    store.setRightWidth(390);
    store.setViewportBackground('#232733');
    store.setShowGrid(false);
    store.setGridColor('white');
    store.setLightingPreset('warmIndoor');
    store.setShowShadows(false);
    store.setShowStats(false);
    store.setCameraProjection('orthographic');
    store.setDpr(1.5);

    const raw = localStorage.getItem(STUDIO_PREFERENCES_KEY);
    expect(raw).not.toBeNull();
    expect(JSON.parse(raw!)).toEqual({
      leftWidth: 256,
      rightWidth: 390,
      viewportBackground: '#232733',
      showGrid: false,
      gridColor: 'white',
      lightingPreset: 'warmIndoor',
      showShadows: false,
      showStats: false,
      cameraProjection: 'orthographic',
      dpr: 1.5,
    });

    // Simulate a full page reload by re-importing the store module.
    vi.resetModules();
    const { useCreatorStore: reloadedStore } = await import('../../apps/creator/src/store/useCreatorStore');
    const reloaded = reloadedStore.getState();
    expect(reloaded.leftWidth).toBe(256);
    expect(reloaded.rightWidth).toBe(390);
    expect(reloaded.viewportBackground).toBe('#232733');
    expect(reloaded.showGrid).toBe(false);
    expect(reloaded.gridColor).toBe('white');
    expect(reloaded.lightingPreset).toBe('warmIndoor');
    expect(reloaded.showShadows).toBe(false);
    expect(reloaded.showStats).toBe(false);
    expect(reloaded.cameraProjection).toBe('orthographic');
    expect(reloaded.dpr).toBe(1.5);

    // Reset restores defaults and clears the stored entry.
    reloaded.resetStudioPreferences();
    expect(localStorage.getItem(STUDIO_PREFERENCES_KEY)).toBeNull();
    const afterReset = reloadedStore.getState();
    const defaults = defaultStudioPreferences();
    expect(afterReset.leftWidth).toBe(defaults.leftWidth);
    expect(afterReset.rightWidth).toBe(defaults.rightWidth);
    expect(afterReset.viewportBackground).toBe(defaults.viewportBackground);
    expect(afterReset.showGrid).toBe(defaults.showGrid);
    expect(afterReset.gridColor).toBe(defaults.gridColor);
    expect(afterReset.lightingPreset).toBe(defaults.lightingPreset);
    expect(afterReset.showShadows).toBe(defaults.showShadows);
    expect(afterReset.showStats).toBe(defaults.showStats);
    expect(afterReset.cameraProjection).toBe(defaults.cameraProjection);
    expect(afterReset.dpr).toBe(defaults.dpr);
  });

  it('falls back safely on damaged, malformed, or out-of-range entries', () => {
    const defaults = defaultStudioPreferences();
    for (const bad of ['{not json', 'null', '[]', '"hello"', '42', 'true']) {
      localStorage.setItem(STUDIO_PREFERENCES_KEY, bad);
      expect(loadStudioPreferences()).toEqual(defaults);
    }

    const partial = sanitizeStudioPreferences({
      leftWidth: 9999,
      rightWidth: 10,
      viewportBackground: 'not-a-color',
      showGrid: 'no',
      gridColor: 'purple',
      lightingPreset: 'disco',
      showShadows: 1,
      showStats: false,
      cameraProjection: 'isometric',
      dpr: Number.NaN,
    });
    expect(partial).toEqual({
      ...defaults,
      leftWidth: LEFT_PANEL_MAX,
      rightWidth: RIGHT_PANEL_MIN,
      showStats: false,
    });

    expect(sanitizeStudioPreferences({ leftWidth: 10, rightWidth: 999, dpr: 5 })).toEqual({
      ...defaults,
      leftWidth: LEFT_PANEL_MIN,
      rightWidth: RIGHT_PANEL_MAX,
      dpr: 2,
    });
    expect(sanitizeStudioPreferences({ leftWidth: 'wide', rightWidth: null, dpr: 0.1 })).toEqual({
      ...defaults,
      leftWidth: LEFT_PANEL_DEFAULT,
      rightWidth: RIGHT_PANEL_DEFAULT,
      dpr: 0.75,
    });
  });

  it('works cleanly with no errors when localStorage throws', async () => {
    const blocked = new DOMException('Blocked', 'SecurityError');
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw blocked;
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw blocked;
    });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw blocked;
    });

    vi.resetModules();
    const { useCreatorStore } = await import('../../apps/creator/src/store/useCreatorStore');
    const defaults = defaultStudioPreferences();
    expect(useCreatorStore.getState().leftWidth).toBe(defaults.leftWidth);
    expect(useCreatorStore.getState().viewportBackground).toBe(defaults.viewportBackground);

    expect(() => useCreatorStore.getState().setLeftWidth(280)).not.toThrow();
    expect(useCreatorStore.getState().leftWidth).toBe(280);
    expect(() => useCreatorStore.getState().resetStudioPreferences()).not.toThrow();
    expect(useCreatorStore.getState().leftWidth).toBe(defaults.leftWidth);
  });

  it('never persists temporary grid hiding used during capture', async () => {
    vi.resetModules();
    const { useCreatorStore } = await import('../../apps/creator/src/store/useCreatorStore');
    const store = useCreatorStore.getState();

    store.setShowGrid(true);
    expect(JSON.parse(localStorage.getItem(STUDIO_PREFERENCES_KEY)!).showGrid).toBe(true);

    // Hide temporarily (as takePicture / filmTurntable do).
    store.setShowGrid(false, { persist: false });
    expect(useCreatorStore.getState().showGrid).toBe(false);
    expect(JSON.parse(localStorage.getItem(STUDIO_PREFERENCES_KEY)!).showGrid).toBe(true);

    // Changing another preference while the grid is temporarily hidden still keeps showGrid: true saved.
    store.setShowStats(false);
    expect(JSON.parse(localStorage.getItem(STUDIO_PREFERENCES_KEY)!).showGrid).toBe(true);
    expect(JSON.parse(localStorage.getItem(STUDIO_PREFERENCES_KEY)!).showStats).toBe(false);

    store.setShowGrid(true, { persist: false });
    expect(useCreatorStore.getState().showGrid).toBe(true);
  });

  it('preserves Reset during capture and keeps camera projection isolated from dev-tool overrides', async () => {
    vi.resetModules();
    const { useCreatorStore } = await import('../../apps/creator/src/store/useCreatorStore');
    const store = useCreatorStore.getState();

    store.setShowGrid(false);
    expect(JSON.parse(localStorage.getItem(STUDIO_PREFERENCES_KEY)!).showGrid).toBe(false);

    // Simulate capture hiding grid temporarily, user clicking Reset mid-capture, then capture finishing.
    store.setShowGrid(false, { persist: false });
    store.resetStudioPreferences();
    expect(localStorage.getItem(STUDIO_PREFERENCES_KEY)).toBeNull();
    store.restoreGridPreference();
    expect(useCreatorStore.getState().showGrid).toBe(true);
    expect(localStorage.getItem(STUDIO_PREFERENCES_KEY)).toBeNull();

    // Temporary dev-tool projection change does not leak into localStorage when another preference saves.
    store.setCameraProjection('perspective');
    store.setCameraProjection('orthographic', { persist: false });
    expect(useCreatorStore.getState().cameraProjection).toBe('orthographic');
    store.setLeftWidth(280);
    expect(JSON.parse(localStorage.getItem(STUDIO_PREFERENCES_KEY)!).cameraProjection).toBe('perspective');
    store.restoreCameraProjectionPreference();
    expect(useCreatorStore.getState().cameraProjection).toBe('perspective');

    // Opening dev tool in orthographic, resetting, toggling with persist: false, then restoring keeps reset default.
    store.setCameraProjection('orthographic');
    store.resetStudioPreferences();
    expect(localStorage.getItem(STUDIO_PREFERENCES_KEY)).toBeNull();
    store.setCameraProjection('orthographic', { persist: false });
    store.restoreCameraProjectionPreference();
    expect(useCreatorStore.getState().cameraProjection).toBe('perspective');
    expect(localStorage.getItem(STUDIO_PREFERENCES_KEY)).toBeNull();
  });

  it('keeps character data, undo history, and studio theme isolated', async () => {
    localStorage.setItem('morphora.studio.theme', 'light');
    vi.resetModules();
    const { useCreatorStore } = await import('../../apps/creator/src/store/useCreatorStore');
    const { sectionsFor } = await import('../../apps/creator/src/document/documentStore');
    const store = useCreatorStore.getState();
    const beforeJson = characterFileJson(store.config, sectionsFor(store.config));
    const beforeUnsaved = store.hasUnsavedChanges;
    const beforeUndoLen = store.undoStack.length;

    store.setLeftWidth(260);
    store.setViewportBackground('#232733');
    store.setLightingPreset('nighttime');
    store.resetStudioPreferences();

    const after = useCreatorStore.getState();
    expect(characterFileJson(after.config, sectionsFor(after.config))).toBe(beforeJson);
    expect(after.hasUnsavedChanges).toBe(beforeUnsaved);
    expect(after.undoStack).toHaveLength(beforeUndoLen);
    expect(localStorage.getItem('morphora.studio.theme')).toBe('light');
  });
});
