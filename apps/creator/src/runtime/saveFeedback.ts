export interface SaveFeedbackTargets {
  saveCurrentCharacter: () => Promise<unknown>;
  setSaveFeedback: (msg: string | null) => void;
  setErrorMessage: (msg: string | null) => void;
  timeoutMs?: number;
}

let clearTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Shared save handler used by the Save button, save shortcut, and studio search.
 * Sets transient "Saved" feedback on success and surfaces errors on failure.
 */
export async function saveWithFeedback(targets: SaveFeedbackTargets): Promise<boolean> {
  try {
    await targets.saveCurrentCharacter();
    targets.setErrorMessage(null);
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
    targets.setSaveFeedback(null);
    targets.setErrorMessage(err instanceof Error ? err.message : 'Failed to save character.');
    return false;
  }
}
