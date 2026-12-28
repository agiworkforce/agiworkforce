/** Two 32-bit mixes over the text, to tell texts apart without keeping them. */
export function textFingerprint(text: string): string {
  let high = 0xdeadbeef;
  let low = 0x41c6ce57;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    high = Math.imul(high ^ code, 2654435761);
    low = Math.imul(low ^ code, 1597334677);
  }
  return `${text.length}:${(high >>> 0).toString(36)}:${(low >>> 0).toString(36)}`;
}
