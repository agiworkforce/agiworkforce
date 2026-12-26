/**
 * Where each script's digits start; the ten that follow are its 0 to 9. Written
 * out because the phone's JavaScript engine has no Unicode property escapes.
 */
const DIGIT_ZEROS = [
  0x0660, 0x06f0, 0x07c0, 0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0b66, 0x0be6, 0x0c66, 0x0ce6, 0x0d66,
  0x0e50, 0x0ed0, 0x0f20, 0x1040, 0x17e0, 0x1810, 0xff10,
] as const;

/** Text with every digit as 0 to 9, whichever keyboard it was typed on. */
export function toAsciiDigits(text: string): string {
  return Array.from(text, (character) => {
    const code = character.charCodeAt(0);
    const zero = DIGIT_ZEROS.find((start) => code >= start && code < start + 10);
    return zero === undefined ? character : String(code - zero);
  }).join('');
}
