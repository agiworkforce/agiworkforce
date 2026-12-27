import type { CheckpointDiffResponse } from '@agiworkforce/types/protocol';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { plainText } from '../../core/changePreview';

const MAX_LISTED_FILES = 100;

/** A file a reply rewrote, with its text from before the reply. */
export interface WrittenFile {
  uri: vscode.Uri;
  before: string;
}

const written = new vscode.EventEmitter<readonly WrittenFile[]>();

/** Fires once a reply ended and its saved changes were read, for the marks in the editor. */
export const onTurnWritten: vscode.Event<readonly WrittenFile[]> = written.event;

export function announceTurnWritten(files: readonly WrittenFile[]): void {
  if (files.length > 0) written.fire(files);
}

/** One file a reply changed, as the panel lists it under the answer. */
export interface TurnFile {
  path: string;
  name: string;
  folder: string;
  status: 'added' | 'modified' | 'deleted';
  added: number;
  removed: number;
  binary: boolean;
}

function hunkLines(text: string, mark: '+' | '-'): number {
  return text.split('\n').filter((line) => line.startsWith(mark)).length;
}

export function turnFileList(checkpoint: Pick<CheckpointDiffResponse, 'files'>): {
  files: TurnFile[];
  more: number;
} {
  return {
    files: checkpoint.files.slice(0, MAX_LISTED_FILES).map((file) => {
      const shown = file.path.replace(/\\/gu, '/');
      const folder = path.posix.dirname(shown);
      return {
        path: file.path,
        name: plainText(path.posix.basename(shown)),
        folder: folder === '.' ? '' : plainText(folder),
        status: file.status,
        added: file.hunks.reduce((sum, hunk) => sum + hunkLines(hunk.text, '+'), 0),
        removed: file.hunks.reduce((sum, hunk) => sum + hunkLines(hunk.text, '-'), 0),
        binary: file.binary,
      };
    }),
    more: Math.max(0, checkpoint.files.length - MAX_LISTED_FILES),
  };
}
