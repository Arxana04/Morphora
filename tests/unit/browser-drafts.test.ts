import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDefaultCharacterConfig } from '@character-studio/shared-types';
import {
  deleteDraftRecord,
  listDraftRecords,
  sanitizeDraftRecords,
  saveDraftRecord,
} from '../../apps/creator/src/storage/characterDb';
import { requestBrowserLeave, useUnsavedPromptStore } from '../../apps/creator/src/desktop/browserDrafts';
import { useCreatorStore } from '../../apps/creator/src/store/useCreatorStore';

describe('browser draft persistence and unsaved guard', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    useUnsavedPromptStore.setState({ pending: null });
    useCreatorStore.setState({ hasEnteredStudio: false, hasUnsavedChanges: false });
  });

  it('sanitizes draft records and keeps valid drafts sorted newest first', () => {
    const first = createDefaultCharacterConfig('male');
    first.name = 'Older Hero';
    const second = createDefaultCharacterConfig('female');
    second.name = 'Newer Hero';

    const rows = sanitizeDraftRecords([
      { tabId: 'tab-1', updatedAt: '2026-12-28T10:00:00.000Z', config: first },
      { tabId: 123, updatedAt: '2026-12-28T12:00:00.000Z', config: first },
      { tabId: 'tab-2', updatedAt: '2026-12-28T11:00:00.000Z', config: second },
    ]);

    expect(rows).toHaveLength(2);
    expect(rows[0]!.tabId).toBe('tab-2');
    expect(rows[0]!.config.name).toBe('Newer Hero');
    expect(rows[1]!.tabId).toBe('tab-1');
  });

  it('never throws when IndexedDB is unavailable or blocked', async () => {
    const config = createDefaultCharacterConfig('male');
    vi.stubGlobal('indexedDB', undefined);

    await expect(saveDraftRecord(config, undefined, 'tab-blocked')).resolves.toBe(false);
    await expect(listDraftRecords()).resolves.toEqual([]);
    await expect(deleteDraftRecord('tab-blocked')).resolves.toBeUndefined();
    vi.unstubAllGlobals();
  });

  it('asks before leaving only when there are unsaved changes in studio', async () => {
    const next = vi.fn();
    useCreatorStore.setState({ hasEnteredStudio: true, hasUnsavedChanges: false });
    requestBrowserLeave(next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(useUnsavedPromptStore.getState().pending).toBeNull();

    const nextDirty = vi.fn();
    useCreatorStore.setState({ hasEnteredStudio: true, hasUnsavedChanges: true });
    requestBrowserLeave(nextDirty);
    expect(nextDirty).not.toHaveBeenCalled();

    const pending = useUnsavedPromptStore.getState().pending;
    expect(pending).not.toBeNull();

    // Cancel keeps the current character and closes the prompt.
    pending!.onCancel();
    expect(nextDirty).not.toHaveBeenCalled();
    expect(useUnsavedPromptStore.getState().pending).toBeNull();

    // Opening a picker alone does not discard the current character.
    requestBrowserLeave(nextDirty);
    await useUnsavedPromptStore.getState().pending!.onDontSave();
    expect(nextDirty).toHaveBeenCalledTimes(1);
    expect(useCreatorStore.getState().hasUnsavedChanges).toBe(true);
    requestBrowserLeave(() => useCreatorStore.getState().returnToStartScreen());
    await useUnsavedPromptStore.getState().pending!.onDontSave();
    expect(useCreatorStore.getState().hasUnsavedChanges).toBe(false);
  });

  it('ignores completion from a cancelled save after another prompt opens', async () => {
    const oldSave = useCreatorStore.getState().saveCurrentCharacter;
    let finish!: () => void;
    const waiting = new Promise<void>(resolve => { finish = resolve; });
    useCreatorStore.setState({ hasEnteredStudio: true, hasUnsavedChanges: true,
      saveCurrentCharacter: async () => {
        await waiting;
        useCreatorStore.setState({ hasUnsavedChanges: false });
        return {} as Awaited<ReturnType<typeof oldSave>>;
      } });
    try {
      const next = vi.fn();
      requestBrowserLeave(next);
      const first = useUnsavedPromptStore.getState().pending!;
      const saving = first.onSave();
      first.onCancel();
      requestBrowserLeave(vi.fn());
      const second = useUnsavedPromptStore.getState().pending;
      finish();
      await saving;
      await first.onDontSave();
      expect(next).not.toHaveBeenCalled();
      expect(useUnsavedPromptStore.getState().pending).toBe(second);
    } finally { useCreatorStore.setState({ saveCurrentCharacter: oldSave }); }
  });
});
