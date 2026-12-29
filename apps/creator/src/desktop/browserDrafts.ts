import { create } from 'zustand';
import { sectionsFor, useDocument } from '../document/documentStore';
import { deleteDraftRecord, getTabDraftId, saveDraftRecord } from '../storage/characterDb';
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

  const close = () => useUnsavedPromptStore.setState({ pending: null });

  useUnsavedPromptStore.setState({
    pending: {
      characterName: config.name.trim() || 'Untitled character',
      onSave: async () => {
        try {
          await saveCurrentCharacter();
          if (useCreatorStore.getState().hasUnsavedChanges || !useUnsavedPromptStore.getState().pending) return;
          close();
          next();
        } catch (err) {
          useCreatorStore
            .getState()
            .setErrorMessage(err instanceof Error ? err.message : 'Failed to save character.');
        }
      },
      onDontSave: async () => {
        await deleteDraftRecord(getTabDraftId());
        useCreatorStore.setState({ hasUnsavedChanges: false });
        close();
        next();
      },
      onCancel: () => {
        close();
      },
    },
  });
}

let started = false;

export function startBrowserDrafts(): () => void {
  if (inMacApp() || started) return () => {};
  started = true;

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
    started = false;
    cancelTimer();
    window.removeEventListener('beforeunload', onBeforeUnload);
    unsubStudio();
    unsubDoc();
  };
}
