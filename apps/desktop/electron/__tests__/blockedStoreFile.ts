import { mkdirSync, renameSync, rmSync } from 'node:fs';

/**
 * Makes every save to `file` fail on the real disk: a folder stands in its
 * place, which neither a write nor a rename can replace. The answer puts back
 * what was there, as it is when the app starts again.
 */
export function blockStoreFile(file: string, existing = true): () => void {
  const kept = `${file}.kept`;
  if (existing) renameSync(file, kept);
  mkdirSync(file);
  return () => {
    rmSync(file, { recursive: true });
    if (existing) renameSync(kept, file);
  };
}
