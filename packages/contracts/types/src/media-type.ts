/**
 * The one reading of a declared media type. A value is accepted only when the
 * whole string is a single `type/subtype` with optional `token=token`
 * parameters; anything else, a comma list included, is not a media type here.
 * Browsers split a Content-Type on commas and keep the last member, so a check
 * on the text before the first `;` would vouch for a type the browser never
 * uses.
 */
const MEDIA_TYPE_PATTERN =
  /^([a-z0-9][a-z0-9!#$&^_.+-]*)\/([a-z0-9][a-z0-9!#$&^_.+-]*)((?:[ \t]*;[ \t]*[a-z0-9!#$&^_.+-]+=[a-z0-9!#$&^_.+-]+)*)$/i;

export interface ParsedMediaType {
  /** Lowercase `type/subtype`, the only part a type check may read. */
  essence: string;
  /** The value as given, trimmed, safe to send as a header. */
  value: string;
}

export function parseMediaType(value: string | null | undefined): ParsedMediaType | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  const match = MEDIA_TYPE_PATTERN.exec(trimmed);
  if (!match) return null;
  return { essence: `${match[1]}/${match[2]}`.toLowerCase(), value: trimmed };
}

export function mediaTypeEssence(value: string | null | undefined): string | null {
  return parseMediaType(value)?.essence ?? null;
}
