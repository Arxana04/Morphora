import { describe, expect, it } from 'vitest';
import {
  formatRedoShortcut,
  formatShiftChord,
  formatShortcut,
  isApplePlatform,
  isRedoShortcut,
} from '../../apps/creator/src/runtime/shortcuts';

describe('platform shortcut labels', () => {
  it('detects Apple platforms accurately', () => {
    expect(isApplePlatform('MacIntel')).toBe(true);
    expect(isApplePlatform('macOS')).toBe(true);
    expect(isApplePlatform('iPad')).toBe(true);
    expect(isApplePlatform('Win32')).toBe(false);
    expect(isApplePlatform('Linux x86_64')).toBe(false);
  });

  it('uses Mac symbols on Apple platforms and Ctrl/Shift on Windows and Linux', () => {
    expect(formatShortcut('K', { apple: true })).toBe('⌘K');
    expect(formatShortcut('S', { apple: true })).toBe('⌘S');
    expect(formatShortcut('Z', { apple: true })).toBe('⌘Z');
    expect(formatShortcut('Z', { shift: true, apple: true })).toBe('⇧⌘Z');
    expect(formatShiftChord('←', true)).toBe('⇧←');
    expect(formatRedoShortcut(true)).toBe('⇧⌘Z');

    expect(formatShortcut('K', { apple: false })).toBe('Ctrl+K');
    expect(formatShortcut('S', { apple: false })).toBe('Ctrl+S');
    expect(formatShortcut('Z', { apple: false })).toBe('Ctrl+Z');
    expect(formatShortcut('Z', { shift: true, apple: false })).toBe('Ctrl+Shift+Z');
    expect(formatShiftChord('←', false)).toBe('Shift+←');
    expect(formatRedoShortcut(false)).toBe('Ctrl+Shift+Z / Ctrl+Y');
  });

  it('recognizes Cmd/Ctrl+Shift+Z and Ctrl+Y as redo without false positives', () => {
    expect(isRedoShortcut({ key: 'y', ctrlKey: true, metaKey: false, shiftKey: false, altKey: false })).toBe(true);
    expect(isRedoShortcut({ key: 'Y', ctrlKey: true, metaKey: false, shiftKey: false, altKey: false })).toBe(true);
    expect(isRedoShortcut({ key: 'z', ctrlKey: true, metaKey: false, shiftKey: true, altKey: false })).toBe(true);
    expect(isRedoShortcut({ key: 'Z', ctrlKey: false, metaKey: true, shiftKey: true, altKey: false })).toBe(true);

    expect(isRedoShortcut({ key: 'y', ctrlKey: false, metaKey: true, shiftKey: false, altKey: false })).toBe(false);
    expect(isRedoShortcut({ key: 'y', ctrlKey: true, metaKey: false, shiftKey: true, altKey: false })).toBe(false);
    expect(isRedoShortcut({ key: 'y', ctrlKey: true, metaKey: false, shiftKey: false, altKey: true })).toBe(false);
    expect(isRedoShortcut({ key: 'z', ctrlKey: true, metaKey: false, shiftKey: false, altKey: false })).toBe(false);
  });
});
