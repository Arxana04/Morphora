import { describe, expect, it } from 'vitest';
import { nextTabId } from '../../apps/creator/src/components/tabControls';

describe('tabControls nextTabId', () => {
  const tabs = ['body', 'hands', 'face'] as const;

  it('moves right and wraps around to the first tab', () => {
    expect(nextTabId(tabs, 'body', 'ArrowRight')).toBe('hands');
    expect(nextTabId(tabs, 'face', 'ArrowRight')).toBe('body');
  });

  it('moves left and wraps around to the last tab', () => {
    expect(nextTabId(tabs, 'hands', 'ArrowLeft')).toBe('body');
    expect(nextTabId(tabs, 'body', 'ArrowLeft')).toBe('face');
  });

  it('jumps to first and last tabs on Home and End', () => {
    expect(nextTabId(tabs, 'face', 'Home')).toBe('body');
    expect(nextTabId(tabs, 'body', 'End')).toBe('face');
  });

  it('ignores non-navigation keys and empty tab lists', () => {
    expect(nextTabId(tabs, 'body', 'Tab')).toBeNull();
    expect(nextTabId(tabs, 'body', 'Enter')).toBeNull();
    expect(nextTabId([], 'body' as never, 'ArrowRight')).toBeNull();
  });
});
