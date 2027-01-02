import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ImportModal } from '../../apps/creator/src/components/Modals';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const originalShowModal = HTMLDialogElement.prototype.showModal;
const originalClose = HTMLDialogElement.prototype.close;

const dialogBox = { left: 300, top: 100, right: 900, bottom: 600 };

let container: HTMLDivElement;
let root: Root;

const dialog = () => container.querySelector<HTMLDialogElement>('[data-testid="import-modal"]')!;
const textarea = () => container.querySelector<HTMLTextAreaElement>('[data-testid="import-json-textarea"]')!;
const alertText = () => container.querySelector('[role="alert"]')?.textContent ?? null;

function makeDataTransfer(files: File[]) {
  return {
    types: files.length ? ['Files'] : [],
    files,
    dropEffect: 'none',
  } as unknown as DataTransfer;
}

function dragEvent(type: string, files: File[], coords = { clientX: 350, clientY: 150 }) {
  const event = new Event(type, { bubbles: true, cancelable: true }) as Event & { dataTransfer: DataTransfer };
  event.dataTransfer = makeDataTransfer(files);
  Object.defineProperty(event, 'clientX', { value: coords.clientX });
  Object.defineProperty(event, 'clientY', { value: coords.clientY });
  return event;
}

const dispatch = async (target: Element, event: Event) => {
  await act(async () => {
    target.dispatchEvent(event);
  });
  return event;
};

async function typeText(value: string) {
  const input = textarea();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

const open = () =>
  act(async () => root.render(createElement(ImportModal, { onClose: () => undefined, onWorkshop: () => undefined })));

beforeEach(() => {
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  HTMLDialogElement.prototype.showModal = originalShowModal;
  HTMLDialogElement.prototype.close = originalClose;
});

describe('Import JSON drag and drop', () => {
  beforeEach(async () => {
    await open();
    dialog().getBoundingClientRect = () => ({
      ...dialogBox,
      width: dialogBox.right - dialogBox.left,
      height: dialogBox.bottom - dialogBox.top,
      x: dialogBox.left,
      y: dialogBox.top,
      toJSON: () => ({}),
    });
  });

  it('fills the text from a dropped .json file, like Choose File', async () => {
    await dispatch(textarea(), dragEvent('dragover', [new File(['{"name":"Kai"}'], 'kai.json', { type: 'application/json' })]));
    await dispatch(textarea(), dragEvent('drop', [new File(['{"name":"Kai"}'], 'kai.json', { type: 'application/json' })]));
    expect(textarea().value).toBe('{"name":"Kai"}');
    expect(alertText()).toBeNull();
  });

  it('shows the existing error for another kind of file and changes nothing else', async () => {
    await typeText('{"keep":true}');
    await dispatch(dialog(), dragEvent('drop', [new File(['not json'], 'notes.txt', { type: 'text/plain' })]));
    expect(alertText()).toContain('Only .json character configuration files are supported for import.');
    expect(textarea().value).toBe('{"keep":true}');
  });

  it('highlights the dialog border while a file is held over it', async () => {
    const json = [new File(['{}'], 'kai.json', { type: 'application/json' })];
    await dispatch(textarea(), dragEvent('dragenter', json));
    expect(dialog().getAttribute('data-drag-over')).toBe('true');
    expect(dialog().className).toContain('border-[#7C5CFF]');

    await dispatch(dialog(), dragEvent('dragleave', json));
    expect(dialog().getAttribute('data-drag-over')).toBeNull();
    expect(dialog().className).toContain('border-white/[0.08]');

    // Leaving the dialog box clears the highlight even after nested drag enters.
    await dispatch(textarea(), dragEvent('dragenter', json));
    expect(dialog().getAttribute('data-drag-over')).toBe('true');
    await dispatch(textarea(), dragEvent('dragleave', json, { clientX: 10, clientY: 10 }));
    expect(dialog().getAttribute('data-drag-over')).toBeNull();
  });

  it('ignores drops beside the dialog but stops the browser from opening the file', async () => {
    await typeText('{"keep":true}');
    const json = [new File(['{"other":1}'], 'other.json', { type: 'application/json' })];
    const outside = { clientX: 10, clientY: 10 };

    const pageOver = await dispatch(document.body, dragEvent('dragover', json, outside));
    const pageDrop = await dispatch(document.body, dragEvent('drop', json, outside));
    expect(pageOver.defaultPrevented).toBe(true);
    expect(pageDrop.defaultPrevented).toBe(true);

    // A modal backdrop dispatches drag events on the dialog itself, outside its box.
    const backdropDrop = await dispatch(dialog(), dragEvent('drop', json, outside));
    expect(backdropDrop.defaultPrevented).toBe(true);
    expect(textarea().value).toBe('{"keep":true}');
    expect(alertText()).toBeNull();
  });

  it('keeps Choose File and pasting working', async () => {
    const file = new File(['{"fromPicker":1}'], 'picked.json', { type: 'application/json' });
    const input = container.querySelector<HTMLInputElement>('[data-testid="import-file-input"]')!;
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })));
    expect(textarea().value).toBe('{"fromPicker":1}');

    await typeText('{"pasted":2}');
    expect(textarea().value).toBe('{"pasted":2}');
    expect(alertText()).toBeNull();
  });
});
