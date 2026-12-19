/**
 * Link safety for citations the messenger renders. The server validates every
 * stored citation; this is the client's own check before an href is drawn.
 */
function hasUnsafeCitationCharacter(value: string): boolean {
  for (const character of value) {
    const codePoint = character.codePointAt(0);
    if (codePoint === undefined) continue;
    if (
      codePoint <= 0x1f ||
      (codePoint >= 0x7f && codePoint <= 0x9f) ||
      codePoint === 0xad ||
      codePoint === 0x180e ||
      (codePoint >= 0x200b && codePoint <= 0x200f) ||
      (codePoint >= 0x202a && codePoint <= 0x202e) ||
      codePoint === 0x2028 ||
      codePoint === 0x2029 ||
      (codePoint >= 0x2060 && codePoint <= 0x2064) ||
      (codePoint >= 0x2066 && codePoint <= 0x206f) ||
      codePoint === 0xfeff ||
      (codePoint >= 0xfff9 && codePoint <= 0xfffb)
    ) {
      return true;
    }
  }
  return false;
}

export function isSafeCitationUrl(url: string): boolean {
  const trimmed = url.trim();
  if (trimmed.length === 0) return false;
  if (hasUnsafeCitationCharacter(trimmed)) {
    return false;
  }
  const cleaned = trimmed;
  if (cleaned.startsWith('//')) return false;
  if (cleaned.startsWith('/')) return true;
  return /^https?:\/\/[^\s/$.?#][^\s]*$/i.test(cleaned);
}

export function isInternalCitationUrl(url: string): boolean {
  return url.startsWith('/');
}
