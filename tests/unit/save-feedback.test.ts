import { describe, expect, it, vi } from 'vitest';
import { saveWithFeedback } from '../../apps/creator/src/runtime/saveFeedback';

describe('shared save feedback', () => {
  it('sets Saved feedback on success and clears it after the timeout', async () => {
    vi.useFakeTimers();
    const setSaveFeedback = vi.fn();
    const setErrorMessage = vi.fn();
    const ok = await saveWithFeedback({
      saveCurrentCharacter: async () => ({ id: 'char-1' }),
      setSaveFeedback,
      setErrorMessage,
      timeoutMs: 1600,
    });

    expect(ok).toBe(true);
    expect(setErrorMessage).toHaveBeenCalledWith(null);
    expect(setSaveFeedback).toHaveBeenCalledWith('Saved');

    vi.advanceTimersByTime(1600);
    expect(setSaveFeedback).toHaveBeenLastCalledWith(null);
    vi.useRealTimers();
  });

  it('clears Saved feedback and surfaces the error message when save fails', async () => {
    const setSaveFeedback = vi.fn();
    const setErrorMessage = vi.fn();
    const ok = await saveWithFeedback({
      saveCurrentCharacter: async () => {
        throw new Error('Quota exceeded');
      },
      setSaveFeedback,
      setErrorMessage,
    });

    expect(ok).toBe(false);
    expect(setSaveFeedback).toHaveBeenCalledWith(null);
    expect(setErrorMessage).toHaveBeenCalledWith('Quota exceeded');
  });

  it('uses a fallback message for non-Error rejections', async () => {
    const setSaveFeedback = vi.fn();
    const setErrorMessage = vi.fn();
    const ok = await saveWithFeedback({
      saveCurrentCharacter: async () => {
        throw 'disk full';
      },
      setSaveFeedback,
      setErrorMessage,
    });

    expect(ok).toBe(false);
    expect(setErrorMessage).toHaveBeenCalledWith('Failed to save character.');
  });
});
