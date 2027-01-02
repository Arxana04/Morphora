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

/** Cancel any pending clear for the shared top-bar status message. */
export function clearFeedbackTimer(): void {
  if (clearTimer !== null) {
    clearTimeout(clearTimer);
    clearTimer = null;
  }
}

/** Show a transient status message in the shared top-bar live region. */
export function showTransientFeedback(
  setFeedback: (msg: string | null) => void,
  message: string,
  timeoutMs = 1600,
): void {
  setFeedback(message);
  clearFeedbackTimer();
  clearTimer = setTimeout(() => {
    setFeedback(null);
    clearTimer = null;
  }, timeoutMs);
}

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
      clearFeedbackTimer();
      targets.setSaveFeedback(null);
      return true;
    }
    showTransientFeedback(targets.setSaveFeedback, 'Saved', targets.timeoutMs ?? 1600);
    return true;
  } catch (err) {
    clearFeedbackTimer();
    const message = err instanceof Error ? err.message : 'Failed to save character.';
    lastSaveError = message;
    targets.setSaveFeedback(null);
    targets.setErrorMessage(message);
    return false;
  }
}
