import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COPY_ERROR_MESSAGE, copyText } from '../../apps/creator/src/runtime/clipboard';
import { ExportModal } from '../../apps/creator/src/components/Modals';
import { StudioSearch } from '../../apps/creator/src/components/StudioSearch';
import { clearFeedbackTimer } from '../../apps/creator/src/runtime/saveFeedback';
import { useCreatorStore } from '../../apps/creator/src/store/useCreatorStore';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const originalShowModal = HTMLDialogElement.prototype.showModal;
const originalClose = HTMLDialogElement.prototype.close;
const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
const originalExecCommand = Object.getOwnPropertyDescriptor(document, 'execCommand');

let container: HTMLDivElement;
let root: Root;

function setClipboard(writeText?: (text: string) => Promise<void>) {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: writeText ? { writeText } : undefined,
  });
}

function setExecCommand(impl?: (commandId: string) => boolean) {
  Object.defineProperty(document, 'execCommand', {
    configurable: true,
    value: impl,
  });
}

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

async function runSearchCommand(name: string) {
  await act(async () => {
    root.render(
      createElement(StudioSearch, {
        mode: 'search',
        onClose: () => root.render(null),
        save: () => undefined,
        openExport: () => undefined,
        openLibrary: () => undefined,
        openImport: () => undefined,
      }),
    );
  });
  const input = container.querySelector<HTMLInputElement>('[data-testid="studio-search-input"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, name);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const option = [...container.querySelectorAll<HTMLLIElement>('#studio-search-list [role="option"]')]
    .find((el) => el.textContent?.includes(name));
  expect(option).toBeTruthy();
  await act(async () => {
    option!.click();
  });
  await flush();
}

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  Element.prototype.scrollIntoView = vi.fn();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  clearFeedbackTimer();
  useCreatorStore.setState({ saveFeedback: null, errorMessage: null });
});

afterEach(async () => {
  clearFeedbackTimer();
  await act(async () => root.unmount());
  container.remove();
  HTMLDialogElement.prototype.showModal = originalShowModal;
  HTMLDialogElement.prototype.close = originalClose;
  if (originalClipboard) Object.defineProperty(navigator, 'clipboard', originalClipboard);
  else delete (navigator as { clipboard?: Clipboard }).clipboard;
  if (originalExecCommand) Object.defineProperty(document, 'execCommand', originalExecCommand);
  else delete (document as { execCommand?: Document['execCommand'] }).execCommand;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('copyText clipboard helper', () => {
  it('uses navigator.clipboard.writeText when available', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const execCommand = vi.fn().mockReturnValue(true);
    setClipboard(writeText);
    setExecCommand(execCommand);

    await copyText('hello');

    expect(writeText).toHaveBeenCalledWith('hello');
    expect(execCommand).not.toHaveBeenCalled();
  });

  it('falls back to execCommand when clipboard.writeText rejects and cleans up the textarea', async () => {
    const writeText = vi.fn().mockRejectedValue(new DOMException('Denied', 'NotAllowedError'));
    let parentTag: string | undefined;
    const execCommand = vi.fn(() => {
      const area = document.querySelector('textarea');
      parentTag = area?.parentElement?.tagName;
      return true;
    });
    setClipboard(writeText);
    setExecCommand(execCommand);

    await copyText('fallback');

    expect(writeText).toHaveBeenCalledWith('fallback');
    expect(execCommand).toHaveBeenCalledWith('copy');
    expect(parentTag).toBe('BODY');
    expect(document.querySelector('textarea')).toBeNull();
  });

  it('falls back to execCommand inside an open modal dialog and restores focus', async () => {
    setClipboard(undefined);
    const dialog = document.createElement('dialog');
    dialog.open = true;
    const button = document.createElement('button');
    dialog.appendChild(button);
    document.body.appendChild(dialog);
    button.focus();

    let appendedInsideDialog = false;
    setExecCommand(() => {
      const area = dialog.querySelector('textarea');
      appendedInsideDialog = Boolean(area && area.value === 'in-dialog');
      return true;
    });

    try {
      await copyText('in-dialog');
      expect(appendedInsideDialog).toBe(true);
      expect(dialog.querySelector('textarea')).toBeNull();
      expect(document.activeElement).toBe(button);
    } finally {
      dialog.remove();
    }
  });

  it('rejects with COPY_ERROR_MESSAGE when both clipboard API and execCommand fail', async () => {
    setClipboard(vi.fn().mockRejectedValue(new Error('denied')));
    setExecCommand(vi.fn().mockReturnValue(false));

    await expect(copyText('nope')).rejects.toThrow(COPY_ERROR_MESSAGE);
    expect(document.querySelector('textarea')).toBeNull();
  });
});

describe('StudioSearch copy feedback', () => {
  it.each([
    'Copy three.js game code',
    'Copy Morphora runtime code',
  ])('shows Copied in top bar feedback and clears it for "%s"', async (commandName) => {
    vi.useFakeTimers();
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard(writeText);
    setExecCommand(vi.fn().mockReturnValue(false));

    await runSearchCommand(commandName);

    expect(writeText).toHaveBeenCalledTimes(1);
    expect(useCreatorStore.getState().saveFeedback).toBe('Copied');
    expect(useCreatorStore.getState().errorMessage).toBeNull();

    vi.advanceTimersByTime(1600);
    expect(useCreatorStore.getState().saveFeedback).toBeNull();
  });

  it('uses the execCommand fallback when clipboard access is denied from search', async () => {
    setClipboard(vi.fn().mockRejectedValue(new DOMException('Denied', 'NotAllowedError')));
    const execCommand = vi.fn().mockReturnValue(true);
    setExecCommand(execCommand);

    await runSearchCommand('Copy three.js game code');

    expect(execCommand).toHaveBeenCalledWith('copy');
    expect(useCreatorStore.getState().saveFeedback).toBe('Copied');
    expect(useCreatorStore.getState().errorMessage).toBeNull();
  });

  it.each([
    'Copy three.js game code',
    'Copy Morphora runtime code',
  ])('shows an error message and clears stale Copied feedback when "%s" is refused', async (commandName) => {
    setClipboard(vi.fn().mockRejectedValue(new DOMException('Denied', 'NotAllowedError')));
    setExecCommand(vi.fn().mockReturnValue(false));
    useCreatorStore.setState({ saveFeedback: 'Copied' });

    await runSearchCommand(commandName);

    expect(useCreatorStore.getState().saveFeedback).toBeNull();
    expect(useCreatorStore.getState().errorMessage).toBe(COPY_ERROR_MESSAGE);
  });

  it('clears a previous copy error on success without touching unrelated errors', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard(writeText);

    useCreatorStore.setState({ errorMessage: COPY_ERROR_MESSAGE });
    await runSearchCommand('Copy three.js game code');
    expect(useCreatorStore.getState().errorMessage).toBeNull();
    expect(useCreatorStore.getState().saveFeedback).toBe('Copied');

    useCreatorStore.setState({ errorMessage: 'Unrelated load error' });
    await runSearchCommand('Copy Morphora runtime code');
    expect(useCreatorStore.getState().errorMessage).toBe('Unrelated load error');
    expect(useCreatorStore.getState().saveFeedback).toBe('Copied');
  });

  it('raises the error alert again when a retry fails with the same message', async () => {
    setClipboard(vi.fn().mockRejectedValue(new DOMException('Denied', 'NotAllowedError')));
    setExecCommand(vi.fn().mockReturnValue(false));

    const seen: Array<string | null> = [];
    const unsubscribe = useCreatorStore.subscribe((state, prev) => {
      if (state.errorMessage !== prev.errorMessage) seen.push(state.errorMessage);
    });
    try {
      await runSearchCommand('Copy three.js game code');
      await runSearchCommand('Copy three.js game code');
      expect(seen).toEqual([COPY_ERROR_MESSAGE, null, COPY_ERROR_MESSAGE]);
    } finally {
      unsubscribe();
    }
  });
});

describe('ExportModal Copy JSON feedback', () => {
  async function openExport() {
    await act(async () => {
      root.render(createElement(ExportModal, { onClose: () => undefined }));
    });
  }

  const copyBtn = () => container.querySelector<HTMLButtonElement>('[data-testid="copy-json-btn"]')!;
  const statusEl = () => container.querySelector<HTMLElement>('[data-testid="copy-json-status"]')!;
  const errorEl = () => container.querySelector<HTMLElement>('[data-testid="copy-json-error"]');

  it('shows Copied JSON and announces it when copy works', async () => {
    vi.useFakeTimers();
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard(writeText);

    await openExport();
    await act(async () => {
      copyBtn().click();
    });
    await flush();

    expect(writeText).toHaveBeenCalledTimes(1);
    expect(copyBtn().textContent).toContain('Copied JSON');
    expect(statusEl().getAttribute('role')).toBe('status');
    expect(statusEl().textContent).toBe('Copied JSON');
    expect(errorEl()).toBeNull();

    await act(async () => {
      vi.advanceTimersByTime(1800);
    });
    expect(copyBtn().textContent).toContain('Copy JSON');
    expect(statusEl().textContent).toBe('');
  });

  it('falls back to execCommand when clipboard.writeText is refused', async () => {
    setClipboard(vi.fn().mockRejectedValue(new DOMException('Denied', 'NotAllowedError')));
    const execCommand = vi.fn().mockReturnValue(true);
    setExecCommand(execCommand);

    await openExport();
    await act(async () => {
      copyBtn().click();
    });
    await flush();

    expect(execCommand).toHaveBeenCalledWith('copy');
    expect(copyBtn().textContent).toContain('Copied JSON');
    expect(errorEl()).toBeNull();
  });

  it('shows an error alert and clears it after a subsequent successful copy', async () => {
    const writeText = vi.fn().mockRejectedValueOnce(new DOMException('Denied', 'NotAllowedError')).mockResolvedValueOnce(undefined);
    setClipboard(writeText);
    setExecCommand(vi.fn().mockReturnValue(false));

    await openExport();
    await act(async () => {
      copyBtn().click();
    });
    await flush();

    expect(copyBtn().textContent).toContain('Copy JSON');
    expect(errorEl()?.getAttribute('role')).toBe('alert');
    expect(errorEl()?.textContent).toBe(COPY_ERROR_MESSAGE);

    await act(async () => {
      copyBtn().click();
    });
    await flush();

    expect(errorEl()).toBeNull();
    expect(copyBtn().textContent).toContain('Copied JSON');
  });
});
