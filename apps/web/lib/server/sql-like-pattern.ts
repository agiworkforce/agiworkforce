/**
 * Pair every pattern built here with `LIKE_ESCAPE_CLAUSE` after the `like` or
 * `ilike` it feeds, so `%`, `_` and `\` typed by a person match themselves.
 */
export const LIKE_ESCAPE_CLAUSE = "escape '\\'";

export function escapeLikeText(text: string): string {
  return text.replace(/[\\%_]/g, '\\$&');
}

export function containsLikePattern(text: string): string {
  return `%${escapeLikeText(text)}%`;
}
