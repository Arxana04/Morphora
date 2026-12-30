import { describe, expect, it, vi } from 'vitest';
import { saveWithFeedback } from '../../apps/creator/src/runtime/saveFeedback';

describe('shared save feedback', () => {
  it('sets Saved feedback on success and clears it after the timeout without touching unrelated errors', async () => {
    vi.useFakeTimers();
    let errorMessage: string | null = 'Unrelated load error';
    const setSaveFeedback = vi.fn();
    const setErrorMessage = vi.fn((msg: string | null) => {
      errorMessage = msg;
    });
    const ok = await saveWithFeedback({
      saveCurrentCharacter: async () => ({ id: 'char-1' }),
      setSaveFeedback,
      setErrorMessage,
      getErrorMessage: () => errorMessage,
      hasUnsavedChanges: () => false,
      timeoutMs: 1600,
    });

    expect(ok).toBe(true);
    expect(errorMessage).toBe('Unrelated load error');
    expect(setErrorMessage).not.toHaveBeenCalled();
    expect(setSaveFeedback).toHaveBeenCalledWith('Saved');

    vi.advanceTimersByTime(1600);
    expect(setSaveFeedback).toHaveBeenLastCalledWith(null);
    vi.useRealTimers();
  });

  it('clears a previous save error on the next successful save', async () => {
    let errorMessage: string | null = null;
    const setSaveFeedback = vi.fn();
    const setErrorMessage = vi.fn((msg: string | null) => {
      errorMessage = msg;
    });

    const fail = await saveWithFeedback({
      saveCurrentCharacter: async () => {
        throw new Error('Quota exceeded');
      },
      setSaveFeedback,
      setErrorMessage,
      getErrorMessage: () => errorMessage,
    });
    expect(fail).toBe(false);
    expect(errorMessage).toBe('Quota exceeded');
    expect(setSaveFeedback).toHaveBeenCalledWith(null);

    const ok = await saveWithFeedback({
      saveCurrentCharacter: async () => ({ id: 'char-1' }),
      setSaveFeedback,
      setErrorMessage,
      getErrorMessage: () => errorMessage,
      hasUnsavedChanges: () => false,
    });
    expect(ok).toBe(true);
    expect(errorMessage).toBeNull();
    expect(setSaveFeedback).toHaveBeenLastCalledWith('Saved');
  });

  it('raises the alert again when a retry fails with the same message', async () => {
    let errorMessage: string | null = null;
    const seen: Array<string | null> = [];
    const targets = {
      saveCurrentCharacter: async () => {
        throw new Error('Quota exceeded');
      },
      setSaveFeedback: vi.fn(),
      setErrorMessage: (msg: string | null) => {
        errorMessage = msg;
        seen.push(msg);
      },
      getErrorMessage: () => errorMessage,
    };

    await saveWithFeedback(targets);
    await saveWithFeedback(targets);
    expect(seen).toEqual(['Quota exceeded', null, 'Quota exceeded']);
  });

  it('does not show Saved when new unsaved edits arrived while saving', async () => {
    const setSaveFeedback = vi.fn();
    const ok = await saveWithFeedback({
      saveCurrentCharacter: async () => ({ id: 'char-1' }),
      setSaveFeedback,
      setErrorMessage: vi.fn(),
      hasUnsavedChanges: () => true,
    });

    expect(ok).toBe(true);
    expect(setSaveFeedback).toHaveBeenCalledWith(null);
    expect(setSaveFeedback).not.toHaveBeenCalledWith('Saved');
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
