export const COPY_ERROR_MESSAGE = 'Could not copy to clipboard.';

function fallbackCopy(text: string): boolean {
  if (typeof document === 'undefined' || typeof document.execCommand !== 'function') return false;
  // Append inside an open modal dialog when one is present, because elements outside a showModal() dialog are inert.
  const openDialogs = document.querySelectorAll('dialog[open]');
  const host = openDialogs[openDialogs.length - 1] ?? document.body;
  const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  host.appendChild(area);
  area.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    area.remove();
    if (previousFocus?.isConnected && previousFocus !== document.activeElement) {
      previousFocus.focus({ preventScroll: true });
    }
  }
}

/**
 * Copy text using the Clipboard API, falling back to execCommand('copy') when unavailable or denied.
 * Rejects with a user-facing message if neither method succeeds.
 */
export async function copyText(text: string): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Fall back to execCommand below.
    }
  }
  if (!fallbackCopy(text)) {
    throw new Error(COPY_ERROR_MESSAGE);
  }
}
