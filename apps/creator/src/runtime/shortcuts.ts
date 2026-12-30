export function isApplePlatform(platform?: string): boolean {
  const value =
    platform ?? (typeof navigator !== 'undefined' ? navigator.platform || navigator.userAgent : '');
  return /mac|iphone|ipad|ipod/i.test(value);
}

/**
 * Formats a primary shortcut chord for the active OS.
 * Mac uses ⌘ / ⇧ symbols; Windows and Linux use Ctrl+ / Shift+.
 */
export function formatShortcut(
  key: string,
  options: { shift?: boolean; apple?: boolean } = {},
): string {
  const apple = options.apple ?? isApplePlatform();
  if (apple) {
    return `${options.shift ? '⇧' : ''}⌘${key}`;
  }
  return `Ctrl+${options.shift ? 'Shift+' : ''}${key}`;
}

export function formatShiftChord(key: string, apple = isApplePlatform()): string {
  return apple ? `⇧${key}` : `Shift+${key}`;
}

export function formatRedoShortcut(apple = isApplePlatform()): string {
  if (apple) {
    return formatShortcut('Z', { shift: true, apple: true });
  }
  return `${formatShortcut('Z', { shift: true, apple: false })} / Ctrl+Y`;
}

export function isRedoShortcut(event: {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}): boolean {
  if (event.altKey) return false;
  const lower = event.key.toLowerCase();
  if ((event.metaKey || event.ctrlKey) && event.shiftKey && lower === 'z') return true;
  if (event.ctrlKey && !event.metaKey && !event.shiftKey && lower === 'y') return true;
  return false;
}
