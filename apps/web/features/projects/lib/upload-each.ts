import { toUserMessage } from '@/lib/user-error-message';

/**
 * Uploads the files one after another and says which were not added. Null when
 * every one was. The panels show one upload at a time, so they never run together.
 */
export async function uploadEach(
  files: readonly File[],
  upload: (file: File) => Promise<unknown>,
  fallback: (file: File) => string,
): Promise<string | null> {
  const failures: { name: string; reason: string }[] = [];
  for (const file of files) {
    try {
      await upload(file);
    } catch (error) {
      failures.push({ name: file.name, reason: toUserMessage(error, fallback(file)) });
    }
  }
  if (failures.length === 0) return null;
  if (files.length === 1) return failures[0]!.reason;
  const listed = failures.map(({ name, reason }) => `${name}: ${reason}`).join(' ');
  return `${failures.length} of ${files.length} files were not added. ${listed}`;
}
