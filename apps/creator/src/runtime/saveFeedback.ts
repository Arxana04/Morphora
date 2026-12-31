export interface SaveFeedbackTargets {
  saveCurrentCharacter: () => Promise<unknown>;
  setSaveFeedback: (msg: string | null) => void;
  setErrorMessage: (msg: string | null) => void;
  getErrorMessage?: () => string | null;
  hasUnsavedChanges?: () => boolean;
  timeoutMs?: number;
}

let clearTimer: ReturnType<typeof setTimeout> | null = null;
let lastSaveError: string | null = null;

/**
 * Shared save handler used by the Save button, save shortcut, and studio search.
 * Sets transient "Saved" feedback on success (only when no new unsaved edits exist)
 * and surfaces save errors without clearing unrelated runtime errors.
 */
export async function saveWithFeedback(targets: SaveFeedbackTargets): Promise<boolean> {
  // Clear only a prior error created by this save handler so unrelated errors stay visible.
  // Doing it before the save makes a retry that fails the same way a new alert, so it is announced again.
  if (lastSaveError !== null && targets.getErrorMessage?.() === lastSaveError) {
    targets.setErrorMessage(null);
  }
  lastSaveError = null;
  try {
    await targets.saveCurrentCharacter();
    if (targets.hasUnsavedChanges?.()) {
      if (clearTimer !== null) {
        clearTimeout(clearTimer);
        clearTimer = null;
      }
      targets.setSaveFeedback(null);
      return true;
    }
    targets.setSaveFeedback('Saved');
    if (clearTimer !== null) clearTimeout(clearTimer);
    clearTimer = setTimeout(() => {
      targets.setSaveFeedback(null);
      clearTimer = null;
    }, targets.timeoutMs ?? 1600);
    return true;
  } catch (err) {
    if (clearTimer !== null) {
      clearTimeout(clearTimer);
      clearTimer = null;
    }
    const message = err instanceof Error ? err.message : 'Failed to save character.';
    lastSaveError = message;
    targets.setSaveFeedback(null);
    targets.setErrorMessage(message);
    return false;
  }
}
