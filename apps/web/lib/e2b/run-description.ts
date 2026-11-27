import 'server-only';

import { containsSecrets } from '@/lib/security/secrets-audit';

const RUN_DESCRIPTION_MAX_CHARS = 80;
const PATH_LIKE_WORD = /[\\/]|^~|^\.[\w-]/u;

/**
 * The step label a run asked for, made safe to show: one line, no paths, no
 * secrets, capped. It is display text only; nothing in the loop reads it as an
 * instruction.
 */
export function executionRunDescription(args: Record<string, unknown> | undefined): string | null {
  const raw = args?.['description'];
  if (typeof raw !== 'string' || containsSecrets(raw)) return null;
  const words = raw
    .split(/[\s\p{Cc}]+/u)
    .filter((word) => word.length > 0 && !PATH_LIKE_WORD.test(word));
  let text = '';
  for (const word of words) {
    const next = text ? `${text} ${word}` : word;
    if (next.length > RUN_DESCRIPTION_MAX_CHARS) break;
    text = next;
  }
  text = text.replace(/[.,;:]+$/u, '');
  return text ? `${text.charAt(0).toUpperCase()}${text.slice(1)}` : null;
}
