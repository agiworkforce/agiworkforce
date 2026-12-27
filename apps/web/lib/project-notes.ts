import { MAX_FILE_TEXT_CHARS } from '@agiworkforce/types';

export const PROJECT_NOTES_FILE_NAME = 'Notes.md';

/**
 * The notes editor reads this file back to open it, so that read is not a
 * download. A larger file under the same name still counts as one.
 */
export function isProjectNotesFile(file: { fileName: string; byteCount: number }): boolean {
  return file.fileName === PROJECT_NOTES_FILE_NAME && file.byteCount <= MAX_FILE_TEXT_CHARS;
}
