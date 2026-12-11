import { toast } from 'sonner';
import { translateUi } from '@agiworkforce/ui';

export const COPY_FAILED_NOTICE = "Couldn't copy. Select the text and copy it.";

function copyFailedNotice(): string {
  return translateUi('chat', 'markdown.copyFailedNotice', COPY_FAILED_NOTICE);
}

function legacyCopy(text: string): boolean {
  if (typeof document === 'undefined' || typeof document.execCommand !== 'function') return false;
  const field = document.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.style.position = 'fixed';
  field.style.top = '0';
  field.style.left = '0';
  field.style.opacity = '0';
  document.body.appendChild(field);
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  field.focus();
  field.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    document.body.removeChild(field);
    active?.focus();
  }
}

/**
 * The one clipboard write for chat copy actions. A browser that refuses the
 * write (permission denied, insecure context) falls back to a selection copy;
 * if that fails too the result is false and, unless the caller shows its own
 * failed state, a one-line notice tells the user. It never throws.
 */
export async function copyTextToClipboard(
  text: string,
  options: { notify?: boolean } = {},
): Promise<boolean> {
  const notify = options.notify ?? true;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the selection copy.
  }
  if (legacyCopy(text)) return true;
  if (notify) toast.error(copyFailedNotice());
  return false;
}
