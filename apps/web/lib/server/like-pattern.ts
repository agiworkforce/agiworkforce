/**
 * The pattern for "contains q" in an ILIKE. `%` and `_` in what the person typed
 * are literal characters, not wildcards, so they and the escape character itself
 * are escaped with Postgres's default LIKE escape, the backslash.
 */
export function likeContaining(q: string): string {
  return `%${q.replace(/[\\%_]/g, '\\$&')}%`;
}
