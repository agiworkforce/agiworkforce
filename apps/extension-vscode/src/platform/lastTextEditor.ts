import * as vscode from 'vscode';

let lastTextEditor: vscode.TextEditor | undefined;

/** The scheme of a proposed change's read-only side. `DiffDecorationProvider` serves it. */
export const PROPOSAL_SCHEME = 'agi-diff-proposal';
/** The scheme of a write that waits for the permission question. */
export const PROPOSED_FILE_SCHEME = 'agi-proposed';
/** The scheme of both sides of a change that can only be read, such as a patch. */
export const CHANGE_COMPARISON_SCHEME = 'agi-change-comparison';

/** Texts of ours that stand in for a file, under that file's own path. */
const STAND_IN_SCHEMES: ReadonlySet<string> = new Set([
  PROPOSAL_SCHEME,
  PROPOSED_FILE_SCHEME,
  CHANGE_COMPARISON_SCHEME,
]);

/**
 * A text of ours that stands in for `file`. VS Code shows the path above it, so that is the file's
 * place in the workspace. Two folders of one name give two files the same path there, so the file
 * itself travels in the fragment.
 */
export function standInUri(file: vscode.Uri, scheme: string, query: string): vscode.Uri {
  return file.with({
    scheme,
    path:
      vscode.workspace.getWorkspaceFolder(file) === undefined
        ? file.path
        : `/${vscode.workspace.asRelativePath(file)}`,
    query,
    fragment: file.toString(),
  });
}

/**
 * An editor-area chat panel becomes the active editor while it has focus, so
 * `activeTextEditor` is undefined exactly when the user clicks inside it. The
 * text editor they were working in is remembered for that case.
 */
export function trackLastTextEditor(): vscode.Disposable {
  lastTextEditor = vscode.window.activeTextEditor;
  return vscode.window.onDidChangeActiveTextEditor((editor) => {
    if (editor === undefined || STAND_IN_SCHEMES.has(editor.document.uri.scheme)) return;
    lastTextEditor = editor;
  });
}

/**
 * While a proposed change is in front its read-only text is the active editor, but the person is
 * still working in the file under it. That editor is hidden then, so being visible cannot be asked
 * of it; its document and selection stay readable.
 */
function editorUnderProposal(proposal: vscode.Uri): vscode.TextEditor | undefined {
  const { document } = lastTextEditor ?? {};
  return document !== undefined &&
    !document.isClosed &&
    document.uri.toString() === proposal.fragment
    ? lastTextEditor
    : undefined;
}

export function workingTextEditor(): vscode.TextEditor | undefined {
  const active = vscode.window.activeTextEditor;
  if (active !== undefined && STAND_IN_SCHEMES.has(active.document.uri.scheme)) {
    return editorUnderProposal(active.document.uri);
  }
  if (active !== undefined) return active;
  const remembered = lastTextEditor;
  if (remembered === undefined) return undefined;
  return vscode.window.visibleTextEditors.includes(remembered) ? remembered : undefined;
}
