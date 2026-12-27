const MAX_FILE_NAME_CHARS = 255;

/** The name itself when nothing holds it, otherwise "report (2).pdf" and so on. */
export function freeFileName(fileName: string, taken: readonly string[]): string {
  const held = new Set(taken);
  if (!held.has(fileName)) return fileName;
  const dot = fileName.lastIndexOf('.');
  const stem = dot > 0 ? fileName.slice(0, dot) : fileName;
  const extension = dot > 0 ? fileName.slice(dot) : '';
  for (let copy = 2; ; copy += 1) {
    const suffix = ` (${copy})${extension}`;
    const candidate = `${stem.slice(0, MAX_FILE_NAME_CHARS - suffix.length)}${suffix}`;
    if (!held.has(candidate)) return candidate;
  }
}
