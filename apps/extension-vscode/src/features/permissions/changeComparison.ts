import { randomUUID } from 'node:crypto';
import * as path from 'node:path';
import * as vscode from 'vscode';
import type { FileTextChange } from '../../core/changePreview';
import { CHANGE_COMPARISON_SCHEME, standInUri } from '../../platform/lastTextEditor';

const SCHEME = CHANGE_COMPARISON_SCHEME;
const MAX_KEPT_TEXTS = 80;

const texts = new Map<string, string>();
let registered = false;

function keep(filePath: string, text: string): vscode.Uri {
  const uri = standInUri(vscode.Uri.file(filePath), SCHEME, randomUUID());
  texts.set(uri.toString(), text);
  for (const key of texts.keys()) {
    if (texts.size <= MAX_KEPT_TEXTS) break;
    texts.delete(key);
  }
  return uri;
}

/**
 * Read-only comparison of texts the runtime described but that are on disk nowhere, such as a patch
 * over several files that waits for an answer. Every open chat shares the one registration.
 */
export async function openChangeComparison(
  context: Pick<vscode.ExtensionContext, 'subscriptions'>,
  change: FileTextChange,
): Promise<void> {
  if (!registered) {
    registered = true;
    context.subscriptions.push(
      vscode.workspace.registerTextDocumentContentProvider(SCHEME, {
        provideTextDocumentContent: (uri) => texts.get(uri.toString()) ?? '',
      }),
    );
  }
  await vscode.commands.executeCommand(
    'vscode.diff',
    keep(change.path, change.oldText ?? ''),
    keep(change.path, change.newText),
    `${path.basename(change.path)}, proposed change`,
    { preview: true },
  );
}
