import { afterEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import {
  PROPOSAL_SCHEME,
  standInUri,
  trackLastTextEditor,
  workingTextEditor,
} from '../platform/lastTextEditor';

const editorOf = (uri: vscode.Uri) =>
  ({ document: { uri, isClosed: false } }) as unknown as vscode.TextEditor;

describe('the editor a person is working in while a proposed change is in front', () => {
  const file = editorOf(vscode.Uri.file('/repo/src/app.ts'));
  const proposal = editorOf(standInUri(file.document.uri, PROPOSAL_SCHEME, 'diff-1'));

  afterEach(() => {
    vi.mocked(vscode.workspace.getWorkspaceFolder).mockReset().mockReturnValue(undefined);
    vi.mocked(vscode.workspace.asRelativePath).mockReset();
    vscode.window.activeTextEditor = undefined;
    vscode.window.visibleTextEditors = [];
  });

  function show(editor: vscode.TextEditor): void {
    vscode.window.activeTextEditor = editor;
    vscode.window.visibleTextEditors = [editor];
    vi.mocked(vscode.window.onDidChangeActiveTextEditor).mock.calls.at(-1)![0](editor);
  }

  it('is the file under it, so a second code block goes to the file too', () => {
    trackLastTextEditor();
    show(file);
    show(proposal);

    expect(workingTextEditor()).toBe(file);
  });

  it('is none when the last file only has the same place in a folder of the same name', () => {
    vi.mocked(vscode.workspace.getWorkspaceFolder).mockReturnValue({} as vscode.WorkspaceFolder);
    vi.mocked(vscode.workspace.asRelativePath).mockReturnValue('app/src/x.ts');
    const first = editorOf(vscode.Uri.file('/a/app/src/x.ts'));
    const second = editorOf(vscode.Uri.file('/b/app/src/x.ts'));
    const change = standInUri(first.document.uri, PROPOSAL_SCHEME, 'diff-2');
    expect(change.path).toBe('/app/src/x.ts');

    trackLastTextEditor();
    show(second);
    show(editorOf(change));
    expect(workingTextEditor()).toBeUndefined();

    show(first);
    show(editorOf(change));
    expect(workingTextEditor()).toBe(first);
  });

  it('is none when the last file was another one', () => {
    trackLastTextEditor();
    show(editorOf(vscode.Uri.file('/repo/src/other.ts')));
    show(proposal);

    expect(workingTextEditor()).toBeUndefined();
  });
});
