import { redactSecrets } from '@/lib/redaction';

// PostgreSQL text and jsonb hold no NUL, and a terminal's colour codes are noise in a record.
// eslint-disable-next-line no-control-regex -- the control characters are what is removed
const CONTROL = /\u001b\[[0-9;?]*[A-Za-z]|[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/gu;

/** Redaction runs before any cut, so a secret the cut would split is already gone. */
function clean(value: string): string {
  return redactSecrets(value.toWellFormed().replace(CONTROL, '')).trim();
}

/** Text a runner or a model wrote, made fit to store: no secrets, no control characters, at most `max` characters. */
export function safeText(value: string, max: number): string {
  const text = clean(value);
  // Whole characters, as the database counts them: a cut inside a pair is not valid text.
  return text.length <= max ? text : [...text].slice(0, max).join('').trim();
}

export function safeTextOrNull(value: string | null | undefined, max: number): string | null {
  const text = value ? safeText(value, max) : '';
  return text === '' ? null : text;
}

/** The end of a long output, which is where a failing command says why. */
export function safeTail(value: string | null | undefined, max: number): string | null {
  if (!value) return null;
  const text = clean(value);
  if (text.length <= max) return text === '' ? null : text;
  const characters = [...text];
  return characters.slice(Math.max(0, characters.length - max)).join('');
}
