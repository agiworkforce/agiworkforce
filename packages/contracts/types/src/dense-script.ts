/** Scripts whose text takes about one token for each character: Chinese, Japanese, Korean. */
export function isDenseScriptCodeUnit(code: number): boolean {
  return (
    (code >= 0x1100 && code <= 0x11ff) ||
    (code >= 0x2e80 && code <= 0x9fff) ||
    (code >= 0xa960 && code <= 0xa97f) ||
    (code >= 0xac00 && code <= 0xd7ff) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xff00 && code <= 0xffef)
  );
}

export function denseScriptCharacters(text: string): number {
  let dense = 0;
  for (let index = 0; index < text.length; index += 1) {
    if (isDenseScriptCodeUnit(text.charCodeAt(index))) dense += 1;
  }
  return dense;
}
