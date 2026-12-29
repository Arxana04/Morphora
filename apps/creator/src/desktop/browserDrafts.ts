import { create } from 'zustand';
import { sectionsFor, useDocument } from '../document/documentStore';
import { deleteDraftRecord, getTabDraftId, ownDraft, saveDraftRecord } from '../storage/characterDb';
import { useCreatorStore } from '../store/useCreatorStore';
import { inMacApp } from './app';

interface PendingLeavePrompt {
  characterName: string;
  onSave: () => Promise<void>;
  onDontSave: () => Promise<void>;
  onCancel: () => void;
}

export const useUnsavedPromptStore = create<{ pending: PendingLeavePrompt | null }>(() => ({
  pending: null,
}));

export function requestBrowserLeave(next: () => void): void {
  const { hasEnteredStudio, hasUnsavedChanges, config, saveCurrentCharacter } = useCreatorStore.getState();
  if (!hasEnteredStudio || !hasUnsavedChanges) {
    next();
    return;
  }

  let saving = false;
  const current = () => useUnsavedPromptStore.getState().pending === prompt;
  const close = () => useUnsavedPromptStore.setState({ pending: null });
  const prompt: PendingLeavePrompt = {
    characterName: config.name.trim() || 'Untitled character',
    onSave: async () => {
      if (!current() || saving) return;
      saving = true;
      try {
        await saveCurrentCharacter();
        if (!current() || useCreatorStore.getState().hasUnsavedChanges) return;
        close();
        next();
      } catch (err) {
        if (current()) useCreatorStore.getState().setErrorMessage(
          err instanceof Error ? err.message : 'Failed to save character.',
        );
      } finally { saving = false; }
    },
    onDontSave: async () => {
      if (!current() || saving) return;
      close();
      next();
      // Library / import may only open a picker. The original stays dirty
      // until a replacement actually loads or the user leaves the studio.
      if (!useCreatorStore.getState().hasEnteredStudio) {
        useCreatorStore.setState({ hasUnsavedChanges: false });
        await deleteDraftRecord(getTabDraftId());
      }
    },
    onCancel: () => { if (current()) close(); },
  };
  useUnsavedPromptStore.setState({ pending: prompt });
}

let started = false;

export function startBrowserDrafts(): () => void {
  if (inMacApp() || started) return () => {};
  started = true;
  const releaseDraft = ownDraft();

  let timer: ReturnType<typeof setTimeout> | undefined;
  let hadUnsavedInStudio = false;

  const cancelTimer = () => {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
  };

  const onBeforeUnload = (e: BeforeUnloadEvent) => {
    const { hasEnteredStudio, hasUnsavedChanges } = useCreatorStore.getState();
    if (!hasEnteredStudio || !hasUnsavedChanges) return;
    e.preventDefault();
    e.returnValue = '';
  };

  const syncUnloadGuard = () => {
    const { hasEnteredStudio, hasUnsavedChanges } = useCreatorStore.getState();
    if (hasEnteredStudio && hasUnsavedChanges) {
      window.addEventListener('beforeunload', onBeforeUnload);
    } else {
      window.removeEventListener('beforeunload', onBeforeUnload);
    }
  };

  const flushDraft = () => {
    timer = undefined;
    const { hasEnteredStudio, hasUnsavedChanges, config } = useCreatorStore.getState();
    if (!hasEnteredStudio || !hasUnsavedChanges) return;
    void saveDraftRecord(config, sectionsFor(config), getTabDraftId());
  };

  const scheduleDraft = () => {
    const { hasEnteredStudio, hasUnsavedChanges } = useCreatorStore.getState();
    syncUnloadGuard();

    if (hasEnteredStudio && hasUnsavedChanges) {
      hadUnsavedInStudio = true;
      cancelTimer();
      timer = setTimeout(flushDraft, 400);
      return;
    }

    cancelTimer();
    if (hadUnsavedInStudio && hasEnteredStudio && !hasUnsavedChanges) {
      hadUnsavedInStudio = false;
      void deleteDraftRecord(getTabDraftId());
    }
  };

  const unsubStudio = useCreatorStore.subscribe((state, prev) => {
    if (
      state.config !== prev.config ||
      state.hasUnsavedChanges !== prev.hasUnsavedChanges ||
      state.hasEnteredStudio !== prev.hasEnteredStudio
    ) {
      scheduleDraft();
    }
  });

  const unsubDoc = useDocument.subscribe(() => {
    const { hasEnteredStudio, hasUnsavedChanges } = useCreatorStore.getState();
    if (hasEnteredStudio && hasUnsavedChanges) {
      scheduleDraft();
    }
  });

  scheduleDraft();

  return () => {
    releaseDraft();
    started = false;
    cancelTimer();
    window.removeEventListener('beforeunload', onBeforeUnload);
    unsubStudio();
    unsubDoc();
  };
}
