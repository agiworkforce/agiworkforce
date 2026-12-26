import { toast } from 'sonner';

/** One notice per wording, so quick repeat presses refresh it instead of stacking copies. */
export function toastCopied(message = 'Copied to clipboard'): void {
  toast.success(message, { id: `copied:${message}` });
}
