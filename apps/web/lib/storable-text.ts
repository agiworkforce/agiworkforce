/**
 * Text Postgres can hold in a text or jsonb column: a NUL or an unpaired
 * surrogate is rejected there, so a write holding one would fail on every retry.
 *
 * Pure logic (no `server-only`): the execution tools, which use it, are also
 * read by client previews.
 */
export function storableText(text: string): string {
  return text.replaceAll('\u0000', '').toWellFormed();
}

/** `value` as JSON a jsonb column accepts: every string in it passed through {@link storableText}. */
export function storableJson(value: object): string {
  return JSON.stringify(value, (_key, held: unknown) =>
    typeof held === 'string' ? storableText(held) : held,
  );
}
