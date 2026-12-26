/**
 * The ads tables arrive with migration 0469. Code that must keep working when it ships first (account
 * erasure, the data export, the ads controls gate) reads "this relation does not exist" as "this
 * person has no ads data there". The export of council data (migration 0491) reads it the same way.
 * That is the one database error this module recognises, and only for a relation the caller names:
 * the caller marks its own entries, so every other table, and every other error, is still an error.
 *
 * It names no table and imports nothing, so erasure and export can use it without pulling in the
 * ads module.
 */

/** PostgreSQL's `undefined_table`. */
const UNDEFINED_TABLE = '42P01';

function errorCode(error: unknown): unknown {
  if (typeof error !== 'object' || error === null) return undefined;
  const code = (error as { code?: unknown }).code;
  if (code !== undefined) return code;
  const cause = (error as { cause?: unknown }).cause;
  return typeof cause === 'object' && cause !== null
    ? (cause as { code?: unknown }).code
    : undefined;
}

function errorMessage(error: unknown): string {
  if (typeof error !== 'object' || error === null) return '';
  const message = (error as { message?: unknown }).message;
  return typeof message === 'string' ? message : '';
}

/**
 * Whether `error` is the undefined-table error for `table`, the table the statement was about.
 * When the error's own text names a relation, that relation must be `table`, so a missing different
 * relation in the same statement is not mistaken for it.
 */
export function isMissingRelation(error: unknown, table: string): boolean {
  if (table === '' || errorCode(error) !== UNDEFINED_TABLE) return false;
  const named = /relation "([^"]+)" does not exist/.exec(errorMessage(error))?.[1];
  if (named === undefined) return true;
  return named.replace(/^public\./, '') === table;
}
