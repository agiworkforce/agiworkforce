import * as path from 'node:path';
import * as vscode from 'vscode';
import { t } from '../../l10n';
import { PROPOSED_FILE_SCHEME, standInUri } from '../../platform/lastTextEditor';

const SCHEME = PROPOSED_FILE_SCHEME;

interface StoredFile {
  data: Uint8Array;
  mtime: number;
}

class ProposedChangeFileSystem implements vscode.FileSystemProvider {
  private readonly files = new Map<string, StoredFile>();
  private readonly changed = new vscode.EventEmitter<vscode.FileChangeEvent[]>();
  readonly onDidChangeFile = this.changed.event;

  watch(): vscode.Disposable {
    return new vscode.Disposable(() => undefined);
  }

  stat(uri: vscode.Uri): vscode.FileStat {
    const file = this.files.get(uri.toString());
    if (file === undefined) throw vscode.FileSystemError.FileNotFound(uri);
    return {
      type: vscode.FileType.File,
      ctime: file.mtime,
      mtime: file.mtime,
      size: file.data.byteLength,
    };
  }

  readDirectory(): [string, vscode.FileType][] {
    return [];
  }

  createDirectory(): void {}

  readFile(uri: vscode.Uri): Uint8Array {
    const file = this.files.get(uri.toString());
    if (file === undefined) throw vscode.FileSystemError.FileNotFound(uri);
    return file.data;
  }

  writeFile(uri: vscode.Uri, content: Uint8Array): void {
    this.files.set(uri.toString(), { data: content, mtime: Date.now() });
    this.changed.fire([{ type: vscode.FileChangeType.Changed, uri }]);
  }

  delete(uri: vscode.Uri): void {
    this.files.delete(uri.toString());
  }

  rename(): void {
    throw vscode.FileSystemError.NoPermissions('Proposed changes cannot be renamed.');
  }

  text(uri: vscode.Uri): string | undefined {
    const file = this.files.get(uri.toString());
    return file === undefined ? undefined : new TextDecoder().decode(file.data);
  }
}

interface OpenReview {
  proposedUri: vscode.Uri;
  originalUri: vscode.Uri;
  proposed: string;
}

const fileSystem = new ProposedChangeFileSystem();
const reviews = new Map<string, OpenReview>();

export interface ProposedChangeAnswer {
  requestId: string;
  decision: 'once' | 'deny';
}

const answers = new vscode.EventEmitter<ProposedChangeAnswer>();

/**
 * Allow or Deny pressed on the comparison itself. The chat that asked answers the question with its
 * own checks; the comparison stays until that chat ends the review, so a press can come twice.
 */
export const onProposedChangeAnswer: vscode.Event<ProposedChangeAnswer> = answers.event;

function comparisonInFront(): vscode.Uri | undefined {
  const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
  return input instanceof vscode.TabInputTextDiff ? input.modified : undefined;
}

/** Answers for the comparison at `target`, or the one in front. False when none waits there. */
export function answerProposedChange(
  target: unknown,
  decision: ProposedChangeAnswer['decision'],
): boolean {
  const uri = (target instanceof vscode.Uri ? target : comparisonInFront())?.toString();
  for (const [requestId, review] of reviews) {
    if (review.proposedUri.toString() !== uri) continue;
    answers.fire({ requestId, decision });
    return true;
  }
  return false;
}

export function registerProposedChangeReview(): vscode.Disposable {
  void closeDeadComparisons().catch(() => undefined);
  return vscode.workspace.registerFileSystemProvider(SCHEME, fileSystem, { isCaseSensitive: true });
}

/**
 * VS Code opens the tabs of the last window again, but the reviews behind them ended with it. A
 * comparison the person typed in stays open, because closing it would ask to save into nothing.
 */
async function closeDeadComparisons(): Promise<void> {
  const waiting = new Set([...reviews.values()].map(({ proposedUri }) => proposedUri.toString()));
  await closeComparisons(
    ({ modified }, tab) =>
      modified.scheme === SCHEME && !waiting.has(modified.toString()) && !tab.isDirty,
  );
}

async function closeComparisons(
  matches: (input: vscode.TabInputTextDiff, tab: vscode.Tab) => boolean,
): Promise<void> {
  const tabs = vscode.window.tabGroups.all
    .flatMap((group) => group.tabs)
    .filter((tab) => tab.input instanceof vscode.TabInputTextDiff && matches(tab.input, tab));
  if (tabs.length > 0) await vscode.window.tabGroups.close(tabs);
}

function reviewUri(requestId: string, side: 'proposed' | 'original', filePath: string): vscode.Uri {
  return standInUri(vscode.Uri.file(filePath), SCHEME, `${side}-${encodeURIComponent(requestId)}`);
}

async function existingFile(uri: vscode.Uri): Promise<boolean> {
  try {
    return (await vscode.workspace.fs.stat(uri)).type === vscode.FileType.File;
  } catch {
    return false;
  }
}

export async function openProposedChange(
  requestId: string,
  filePath: string,
  proposed: string,
): Promise<void> {
  const name = path.basename(filePath);
  const existing = reviews.get(requestId);
  const proposedUri = existing?.proposedUri ?? reviewUri(requestId, 'proposed', filePath);
  let originalUri = existing?.originalUri ?? vscode.Uri.file(filePath);
  if (existing === undefined) {
    fileSystem.writeFile(proposedUri, new TextEncoder().encode(proposed));
    if (!(await existingFile(originalUri))) {
      originalUri = reviewUri(requestId, 'original', filePath);
      fileSystem.writeFile(originalUri, new Uint8Array());
    }
    reviews.set(requestId, { proposedUri, originalUri, proposed });
  }
  await vscode.commands.executeCommand(
    'vscode.diff',
    originalUri,
    proposedUri,
    t('editorChange.proposedTitle', { file: name }),
    { preview: false },
  );
}

async function endReview(requestId: string): Promise<string | undefined> {
  const review = reviews.get(requestId);
  if (review === undefined) return undefined;
  reviews.delete(requestId);
  const document = vscode.workspace.textDocuments.find(
    (candidate) => candidate.uri.toString() === review.proposedUri.toString(),
  );
  const text = document?.getText() ?? fileSystem.text(review.proposedUri) ?? review.proposed;
  if (document?.isDirty === true) await document.save();
  const target = review.proposedUri.toString();
  await closeComparisons(({ modified }) => modified.toString() === target);
  fileSystem.delete(review.proposedUri);
  if (review.originalUri.scheme === SCHEME) fileSystem.delete(review.originalUri);
  return text;
}

export async function finishProposedChange(requestId: string): Promise<string | undefined> {
  const proposed = reviews.get(requestId)?.proposed;
  const text = await endReview(requestId);
  return text === undefined || text === proposed ? undefined : text;
}

export async function discardProposedChange(requestId: string): Promise<void> {
  await endReview(requestId);
}
